import http from 'node:http';

// Connect locally even when the advertised origin is an HTTPS reverse proxy.
// Preserve the configured Host so the application's Host validation stays on.
try {
  const origin = new URL(process.env.CENTRALINO_ORIGIN || 'http://127.0.0.1:8080');
  const req = http.get({
    host: '127.0.0.1', port: Number(process.env.PORT || 8080), path: '/api/mode',
    headers: { Host: origin.host }, timeout: 3000,
  }, response => {
    let body = '';
    response.on('data', chunk => {
      body += chunk;
      if (body.length > 4096) { process.exitCode = 1; response.destroy(); }
    });
    response.on('end', () => {
      try { if (response.statusCode !== 200 || JSON.parse(body).mode !== 'local') process.exitCode = 1; }
      catch { process.exitCode = 1; }
    });
    response.on('error', () => { process.exitCode = 1; });
  });
  req.on('timeout', () => { process.exitCode = 1; req.destroy(); });
  req.on('error', () => { process.exitCode = 1; });
} catch { process.exitCode = 1; }
