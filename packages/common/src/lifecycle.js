import { join } from 'node:path';
import { loadEnvFileIfPresent, loadServiceConfig } from './config.js';
import { createLogger } from './logger.js';

export function startServer({ app, config }) {
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, config.host);
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      resolve({
        server,
        close: () =>
          new Promise((done, fail) => {
            server.close((err) => (err ? fail(err) : done()));
            server.closeIdleConnections();
          }),
      });
    });
  });
}

// Entry point shared by every app's server.js. Exits non-zero on invalid config or
// listen failure (no random port fallback); drains and closes on SIGINT/SIGTERM.
export async function runService({ serviceId, createApp, appDir }) {
  let config;
  try {
    loadEnvFileIfPresent(join(appDir, '.env')); // app-local file, independent of cwd
    config = loadServiceConfig(serviceId);
  } catch (err) {
    process.stderr.write(`${serviceId}: ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const logger = createLogger({ service: serviceId, level: config.logLevel });
  let running;
  try {
    running = await startServer({ app: createApp({ config, logger }), config });
  } catch (err) {
    logger.error('startup_failed', { error_code: typeof err.code === 'string' ? err.code : 'STARTUP_FAILED' });
    process.exitCode = 1;
    return;
  }
  logger.info('server_started', { host: config.host, port: config.port });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    logger.info('shutdown_started');
    const timer = setTimeout(() => {
      logger.error('shutdown_timeout');
      process.exit(1);
    }, config.shutdownTimeoutMs);
    timer.unref();
    try {
      await running.close();
      logger.info('shutdown_complete');
    } catch {
      logger.error('shutdown_failed');
      process.exitCode = 1;
    } finally {
      clearTimeout(timer);
    }
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
