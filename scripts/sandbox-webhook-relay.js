const http = require('node:http');

const WEBHOOK_PATH = '/api/v1/webhooks/midtrans';
const MAX_BYTES = 64 * 1024;

function createWebhookRelay({ gatewayOrigin }) {
  const origin = new URL(gatewayOrigin);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || origin.username || origin.password
    || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Relay target must be a fixed HTTP loopback origin');
  }
  return http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== WEBHOOK_PATH) {
      res.writeHead(404).end();
      req.resume();
      return;
    }
    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BYTES) {
        res.writeHead(413).end();
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) {
        return;
      }
      const body = Buffer.concat(chunks);
      const upstream = http.request(new URL(WEBHOOK_PATH, origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
        timeout: 30000
      }, (response) => {
        res.writeHead(response.statusCode, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        response.pipe(res);
        response.on('error', () => res.destroy());
      });
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(503).end();
        } else {
          res.destroy();
        }
      });
      req.on('aborted', () => upstream.destroy());
      upstream.end(body);
    });
  });
}

if (require.main === module) {
  const server = createWebhookRelay({ gatewayOrigin: process.env.GATEWAY_ORIGIN || 'http://127.0.0.1:3000' });
  server.listen(3999, '127.0.0.1', () => process.stdout.write('Webhook-only relay listening on 127.0.0.1:3999\n'));
}

module.exports = { createWebhookRelay };
