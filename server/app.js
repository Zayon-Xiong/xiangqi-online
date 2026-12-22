'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const http = require('http');
const os = require('os');
const express = require('express');

const { initSchema, ping, pool } = require('./db');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const gameRoutes = require('./routes/game');
const rooms = require('./ws/rooms');

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.get('/api/health', async (_req, res) => {
  try {
    await ping();
    res.json({ code: 200, data: { ok: true, time: new Date().toISOString() } });
  } catch (e) {
    res.json({ code: 500, msg: '数据库连接失败' });
  }
});

app.use('/api/auth', authRoutes.router);
app.use('/api', userRoutes);
app.use('/api/games', gameRoutes);

// 未匹配的 /api 一律 404，避免前端把 HTML 当 JSON 解析
app.use('/api', (_req, res) => res.status(404).json({ code: 404, msg: '接口不存在' }));

app.use((err, _req, res, _next) => {
  console.error('[express]', err);
  res.status(500).json({ code: 500, msg: '服务器内部错误' });
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

async function main() {
  const n = await initSchema();
  console.log(`[db] 数据库就绪，已检查 ${n} 条建表语句`);

  const server = http.createServer(app);
  rooms.attach(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log('============================================');
    console.log('  中国象棋在线对战平台 已启动');
    console.log(`  本机访问：http://localhost:${PORT}`);
    for (const ip of lanAddresses()) {
      console.log(`  手机访问：http://${ip}:${PORT}   （需与电脑同一 WiFi）`);
    }
    console.log('============================================');
  });

  const shutdown = async () => {
    console.log('\n[server] 正在关闭…');
    server.close();
    try { await pool.end(); } catch (e) { /* ignore */ }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[startup] 启动失败：', e.message);
  if (e.code === 'ER_ACCESS_DENIED_ERROR') {
    console.error('  请检查 .env 中的 DB_USER / DB_PASSWORD');
  } else if (e.code === 'ECONNREFUSED') {
    console.error('  数据库未启动：请先运行 start-db.bat（或确认 3307 端口已有 MySQL 在监听）');
  } else if (e.code === 'ER_BAD_DB_ERROR') {
    console.error('  数据库不存在：请先执行 README 中的建库 SQL');
  }
  process.exit(1);
});
