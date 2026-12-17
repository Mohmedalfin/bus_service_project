const http = require('node:http');

function startServiceServer({ app, config, logger, onClose, installSignalHandlers = true }) {
  const server = http.createServer(app);
  let shuttingDown = false;

  async function shutdown(signal = 'SIGTERM') {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    logger.info({
      event: 'server_shutdown_started',
      signal
    });

    const forceTimer = setTimeout(() => {
      logger.error({
        event: 'server_shutdown_timeout',
        reason: 'bounded_deadline_exceeded'
      });
      process.exitCode = 1;
      server.closeAllConnections?.();
    }, config.shutdownTimeoutMs);
    forceTimer.unref();

    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      if (typeof onClose === 'function') {
        await Promise.resolve(onClose());
      }
      clearTimeout(forceTimer);
      logger.info({
        event: 'server_shutdown_completed',
        signal
      });
    } catch (_err) {
      clearTimeout(forceTimer);
      logger.error({
        event: 'server_shutdown_failed',
        error_code: 'SHUTDOWN_ERROR'
      });
      process.exitCode = 1;
    }
  }

  const onSigint = () => {
    shutdown('SIGINT');
  };
  const onSigterm = () => {
    shutdown('SIGTERM');
  };

  if (installSignalHandlers) {
    process.once('SIGINT', onSigint);
    process.once('SIGTERM', onSigterm);
  }

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (installSignalHandlers) {
        process.removeListener('SIGINT', onSigint);
        process.removeListener('SIGTERM', onSigterm);
      }
      logger.error({
        event: 'server_start_failed',
        host: config.host,
        port: config.port,
        error_code: err.code || 'LISTEN_ERROR'
      });
      reject(err);
    });

    server.listen(config.port, config.host, () => {
      const address = server.address();
      logger.info({
        event: 'server_started',
        host: config.host,
        port: typeof address === 'object' && address ? address.port : config.port
      });
      resolve({ server, shutdown });
    });
  });
}

module.exports = { startServiceServer };
