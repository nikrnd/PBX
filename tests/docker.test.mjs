import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const run = (command, args, env = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => output += chunk);
  child.stderr.on('data', chunk => output += chunk);
  child.on('error', reject);
  child.on('exit', code => resolve({ code, output }));
});

test('container web health checks the local endpoint with the configured HTTPS Host', async t => {
  let observedHost;
  const server = http.createServer((req, res) => {
    observedHost = req.headers.host;
    assert.equal(req.url, '/api/mode');
    res.setHeader('Content-Type', 'application/json'); res.end('{"mode":"local"}');
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => server.close());
  const result = await run(process.execPath, ['docker/web-health.mjs'], { CENTRALINO_ORIGIN: 'https://centralino.example.test', PORT: String(server.address().port) });
  assert.equal(result.code, 0, result.output); assert.equal(observedHost, 'centralino.example.test');
});

test('container health fails on an HTML fallback or failed endpoint', async t => {
  let response = '<html>Login</html>';
  const server = http.createServer((_req, res) => { res.end(response); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  const env = { PORT: String(server.address().port) };
  assert.equal((await run(process.execPath, ['docker/web-health.mjs'], env)).code, 1);
  response = '{"mode":"demo"}';
  assert.equal((await run(process.execPath, ['docker/web-health.mjs'], env)).code, 1);
});

test('PBX container refuses first boot before setup instead of starting an unconfigured service', async () => {
  mkdirSync('.test-data', { recursive: true });
  const dir = mkdtempSync('.test-data/docker-');
  try {
    const result = await run('sh', ['docker/asterisk-entrypoint.sh'], { CENTRALINO_DATA_DIR: dir });
    assert.equal(result.code, 2); assert.match(result.output, /docker compose --profile tools run --rm setup/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('PBX runtime data check rejects the sound-only installation that crashes Stasis', async () => {
  mkdirSync('.test-data', { recursive: true });
  const dir = mkdtempSync('.test-data/asterisk-data-');
  try {
    mkdirSync(join(dir, 'sounds/en'), { recursive: true });
    writeFileSync(join(dir, 'sounds/en/vm-password.wav'), 'sound fixture');
    let result = await run('sh', ['docker/asterisk-check-data.sh', dir]);
    assert.equal(result.code, 2); assert.match(result.output, /Documentazione XML/);
    mkdirSync(join(dir, 'documentation'));
    writeFileSync(join(dir, 'documentation/core-en_US.xml'), '<docs/>');
    result = await run('sh', ['docker/asterisk-check-data.sh', dir]);
    assert.equal(result.code, 2); assert.match(result.output, /declined_message_types/);
    writeFileSync(join(dir, 'documentation/core-en_US.xml'), '<docs><configObject name="declined_message_types"/></docs>');
    result = await run('sh', ['docker/asterisk-check-data.sh', dir]);
    assert.equal(result.code, 0, result.output);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
