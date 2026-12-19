import { createLogger } from './logger.js';
import { startServer } from './lifecycle.js';

// Starts an app on an ephemeral loopback port, always closes it.
export async function withTestServer(serviceId, createApp, fn) {
  const logger = createLogger({ service: serviceId, level: 'error', stream: { write() {} } });
  const config = { host: '127.0.0.1', port: 0 };
  const running = await startServer({ app: createApp({ config, logger }), config });
  try {
    await fn(`http://127.0.0.1:${running.server.address().port}`);
  } finally {
    await running.close();
  }
}
