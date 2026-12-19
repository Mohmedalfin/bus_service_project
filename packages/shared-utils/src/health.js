const express = require('express');

function createHealthRouter({ isReady = () => false } = {}) {
  const router = express.Router();

  router.get('/live', (_req, res) => {
    res.status(200).json({ status: 'UP' });
  });

  router.get('/ready', async (_req, res) => {
    try {
      const ready = await Promise.resolve(isReady());
      if (ready) {
        res.status(200).json({ status: 'UP' });
        return;
      }
      res.status(503).json({ status: 'NOT_READY' });
    } catch (_err) {
      res.status(503).json({ status: 'NOT_READY' });
    }
  });

  return router;
}

module.exports = { createHealthRouter };
