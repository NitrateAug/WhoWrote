const express = require('express');
const router  = express.Router();
const { pool }  = require('../config/db');
const { redis } = require('../config/redis');

router.get('/', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    const ping = await redis.ping();
    res.json({
      status:   'ok',
      postgres: 'connected',
      redis:    ping === 'PONG' ? 'connected' : 'error',
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;
