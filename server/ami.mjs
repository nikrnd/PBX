import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

export function parseFrame(raw) {
  const frame = {};
  for (const line of raw.split('\r\n')) {
    const i = line.indexOf(':');
    if (i > 0) frame[line.slice(0,i).toLowerCase()] = line.slice(i+1).trim();
  }
  return frame;
}
// Only the classes the console uses: channels (call), contacts and registrations (system), completed
// calls (cdr) and failed logins (security). Asterisk then stops sending RTCP reports for every call.
export const EVENT_CLASSES = 'system,call,cdr,security';
export class AmiClient extends EventEmitter {
  constructor(config) { super(); this.config = config; this.connected = false; this.pending = new Map(); this.buffer = ''; this.stopped = false; }
  start() {
    if (this.stopped || this.socket) return;
    const socket = this.socket = net.createConnection({ host: this.config.host, port: this.config.port });
    socket.setTimeout(30000);
    socket.setKeepAlive(true, 15000);
    socket.on('error', () => {});
    socket.on('timeout', () => socket.destroy());
    socket.on('connect', async () => {
      try {
        await this.action({ Action: 'Login', Username: this.config.username, Secret: this.config.password, Events: EVENT_CLASSES }, true);
        this.connected = true; this.emit('connected');
        this.ping = setInterval(() => this.action({ Action: 'Ping' }).catch(() => socket.destroy()), 15000);
        this.ping.unref();
      } catch { socket.destroy(); }
    });
    socket.on('data', chunk => {
      this.buffer += chunk.toString('utf8');
      if (this.buffer.length > 1024 * 1024) { socket.destroy(); return; }
      // The AMI greeting ends with one CRLF rather than a full frame.
      if (this.buffer.startsWith('Asterisk Call Manager/') && this.buffer.includes('\r\n')) this.buffer = this.buffer.slice(this.buffer.indexOf('\r\n')+2);
      let i;
      while ((i = this.buffer.indexOf('\r\n\r\n')) >= 0) {
        const frame = parseFrame(this.buffer.slice(0,i)); this.buffer = this.buffer.slice(i+4);
        const request = this.pending.get(frame.actionid);
        if (frame.response && request) {
          if (frame.response.toLowerCase() === 'error') request.reject(new Error(frame.message || 'AMI action rejected'));
          else if (!request.completeEvent) request.resolve(frame);
        }
        if (frame.event && request?.completeEvent) {
          if (frame.event === request.completeEvent) request.resolve(request.items);
          else if (frame.event === request.itemEvent) request.items.push(frame);
        }
        if (frame.event) this.emit('event', frame);
      }
    });
    socket.on('close', () => {
      this.socket = null; this.buffer = ''; this.connected = false; clearInterval(this.ping);
      for (const p of [...this.pending.values()]) p.reject(new Error('AMI disconnected'));
      this.emit('disconnected');
      if (!this.stopped) { this.retry = setTimeout(() => this.start(), 5000); this.retry.unref(); }
    });
  }
  request(fields, allowDisconnected, itemEvent, completeEvent) {
    return new Promise((resolve, reject) => {
      if (!this.socket?.writable || (!allowDisconnected && !this.connected)) { reject(new Error('Asterisk non collegato')); return; }
      const id = randomUUID();
      for (const [k,v] of Object.entries(fields)) if (/[\r\n]/.test(k + String(v))) { reject(new Error('AMI header injection')); return; }
      const timer = setTimeout(() => finish(reject, new Error('AMI timeout')), 7000);
      const finish = (callback, value) => { clearTimeout(timer); this.pending.delete(id); callback(value); };
      this.pending.set(id, { resolve: value => finish(resolve, value), reject: err => finish(reject, err), itemEvent, completeEvent, items: [] });
      this.socket.write(`ActionID: ${id}\r\n${Object.entries(fields).map(([k,v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    });
  }
  action(fields, allowDisconnected = false) { return this.request(fields, allowDisconnected); }
  list(action, itemEvent, completeEvent) { return this.request({ Action: action }, false, itemEvent, completeEvent); }
  stop() { this.stopped = true; clearTimeout(this.retry); clearInterval(this.ping); this.socket?.destroy(); }
}
