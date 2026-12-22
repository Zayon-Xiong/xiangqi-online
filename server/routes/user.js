'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { requireAuth } = require('../lib/auth');
const { publicUser } = require('./auth');

const router = express.Router();

/** 当前登录用户信息 */
router.get('/me', requireAuth, async (req, res) => {
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.uid]);
  if (!u) return res.json({ code: 401, msg: '账号不存在' });
  res.json({ code: 200, data: publicUser(u) });
});

/** 修改昵称 */
router.patch('/me', requireAuth, async (req, res) => {
  const nickname = String((req.body && req.body.nickname) || '').trim();
  if (!nickname || nickname.length > 12) return res.json({ code: 400, msg: '昵称需为 1-12 个字' });
  await pool.query('UPDATE users SET nickname = ? WHERE id = ?', [nickname, req.user.uid]);
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.uid]);
  res.json({ code: 200, msg: '已保存', data: publicUser(u) });
});

/** 修改密码 */
router.post('/me/password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 6) return res.json({ code: 400, msg: '新密码至少 6 位' });
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.uid]);
  if (!u) return res.json({ code: 401, msg: '账号不存在' });
  const ok = await bcrypt.compare(String(oldPassword || ''), u.password_hash);
  if (!ok) return res.json({ code: 400, msg: '原密码不正确' });
  const hash = await bcrypt.hash(String(newPassword), 10);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.uid]);
  res.json({ code: 200, msg: '密码已修改' });
});

/** 我的对局记录 */
router.get('/me/games', requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const [rows] = await pool.query(
    `SELECT g.id, g.mode, g.result, g.end_reason, g.move_count, g.duration_sec, g.created_at,
            g.red_user_id, g.black_user_id, g.ai_level,
            r.nickname AS red_name, b.nickname AS black_name
       FROM games g
       LEFT JOIN users r ON r.id = g.red_user_id
       LEFT JOIN users b ON b.id = g.black_user_id
      WHERE g.red_user_id = ? OR g.black_user_id = ?
      ORDER BY g.id DESC LIMIT ?`,
    [req.user.uid, req.user.uid, limit]
  );
  res.json({ code: 200, data: rows });
});

/** 排行榜：按积分降序，积分相同看胜场 */
router.get('/leaderboard', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const [rows] = await pool.query(
    `SELECT id, nickname, phone, score, wins, losses, draws, best_streak
       FROM users
      ORDER BY score DESC, wins DESC, id ASC
      LIMIT ?`,
    [limit]
  );
  const data = rows.map((u, i) => ({
    rank: i + 1,
    id: u.id,
    // 手机号脱敏后展示，避免排行榜泄露完整号码
    nickname: u.nickname,
    phone: u.phone.slice(0, 3) + '****' + u.phone.slice(7),
    score: u.score,
    wins: u.wins,
    losses: u.losses,
    draws: u.draws,
    bestStreak: u.best_streak,
    winRate: u.wins + u.losses + u.draws === 0
      ? 0
      : Math.round((u.wins / (u.wins + u.losses + u.draws)) * 100),
  }));
  res.json({ code: 200, data });
});

module.exports = router;
