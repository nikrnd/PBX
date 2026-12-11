import { isIP } from 'node:net';

// Ports and bind addresses that the operator chooses in .env.
export const DEFAULTS = Object.freeze({ web: 8080, sip: 5060, tls: 5061, ami: 5038, rtpStart: 10000, rtpEnd: 10199 });
// 16 simultaneous calls x 2 legs x (RTP + RTCP) = 64 UDP ports.
export const MIN_RTP_PORTS = 64, MAX_RTP_PORTS = 10000;

function port(env, name, fallback, min = 1024, max = 65535) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === '') return fallback;
  const text = String(raw).trim();
  const value = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} deve essere compresa tra ${min} e ${max}.`);
  return value;
}

export function runtimeConfig(env = process.env) {
  // PORT is what containers receive; CENTRALINO_PORT is the name used in .env.
  const web = env.PORT !== undefined && String(env.PORT).trim() !== ''
    ? port(env, 'PORT', DEFAULTS.web, 1)
    : port(env, 'CENTRALINO_PORT', DEFAULTS.web, 1);
  const sip = port(env, 'CENTRALINO_SIP_PORT', DEFAULTS.sip);
  const tls = port(env, 'CENTRALINO_TLS_PORT', DEFAULTS.tls);
  const ami = port(env, 'CENTRALINO_AMI_PORT', DEFAULTS.ami);
  const rtpStart = port(env, 'CENTRALINO_RTP_START', DEFAULTS.rtpStart);
  const rtpEnd = port(env, 'CENTRALINO_RTP_END', DEFAULTS.rtpEnd);
  const https = env.CENTRALINO_HTTPS_PORT === undefined || String(env.CENTRALINO_HTTPS_PORT).trim() === '' ? null : port(env, 'CENTRALINO_HTTPS_PORT', 443, 1);
  const sipBind = String(env.CENTRALINO_SIP_BIND ?? '').trim() || '0.0.0.0';
  if (isIP(sipBind) !== 4) throw new Error('CENTRALINO_SIP_BIND deve essere un indirizzo IPv4 (esempio 0.0.0.0 oppure 192.168.1.10).');
  if (rtpStart >= rtpEnd) throw new Error('CENTRALINO_RTP_START deve essere minore di CENTRALINO_RTP_END.');
  const size = rtpEnd - rtpStart + 1;
  if (size < MIN_RTP_PORTS) throw new Error(`L’intervallo audio RTP deve contenere almeno ${MIN_RTP_PORTS} porte (16 chiamate contemporanee).`);
  if (size > MAX_RTP_PORTS) throw new Error(`L’intervallo audio RTP può contenere al massimo ${MAX_RTP_PORTS} porte.`);
  const inRtp = value => value >= rtpStart && value <= rtpEnd;
  if (inRtp(sip)) throw new Error('CENTRALINO_SIP_PORT non può cadere nell’intervallo audio RTP.');
  if (inRtp(tls)) throw new Error('CENTRALINO_TLS_PORT non può cadere nell’intervallo audio RTP.');
  if (inRtp(ami)) throw new Error('CENTRALINO_AMI_PORT non può cadere nell’intervallo audio RTP.');
  if (inRtp(web)) throw new Error('La porta web non può cadere nell’intervallo audio RTP.');
  if (new Set([web, sip, ami]).size !== 3) throw new Error('Porta web, SIP e AMI devono essere tutte diverse.');
  if ([web, sip, ami].includes(tls)) throw new Error('CENTRALINO_TLS_PORT deve essere diversa da porta web, SIP e AMI.');
  if (https !== null && [web, sip, ami, tls].includes(https)) throw new Error('CENTRALINO_HTTPS_PORT deve essere diversa da porta web, SIP, TLS e AMI.');
  return Object.freeze({ web, sip, tls, sipBind, ami, rtpStart, rtpEnd, https });
}

// Numbers the UI may show to every signed-in user; never contains secrets.
export const publicPorts = net => ({ sip: net.sip, tls: net.tls, rtpStart: net.rtpStart, rtpEnd: net.rtpEnd });
