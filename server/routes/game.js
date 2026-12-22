'use strict';
const express = require('express');
const { pool } = require('../db');
const { requireAuth } = require('../lib/auth');
const { aiDelta, nextStreak } = require('../lib/rating');
const { publicUser } = require('./auth');

const router = express.Router();

/**
 * 上报一局人机或同屏对局，并结算积分
 * body: { mode:'ai'|'local', result:'red'|'black'|'draw', myColor:'r'|'b', aiLevel, moves:[], durationSec }
 * 说明：联机对局的结算由 WebSocket 服务端在终局时自动完成，不走这个接口，
 *       避免客户端伪造胜负刷分。
 */
router.post('/', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const mode = body.mode;
    // 兼容两种写法：'red'/'black' 与 'r'/'b'（老版本客户端认输时上报的是后者）
    const norm = (v) => (v === 'r' ? 'red' : v === 'b' ? 'black' : v);
    const result = norm(body.result);
    const myColor = norm(body.myColor);
    const aiLevel = body.aiLevel;
    const moves = body.moves;
    const durationSec = body.durationSec;

    if (!['ai', 'local'].includes(mode)) return res.json({ code: 400, msg: '模式不正确' });
    if (!['red', 'black', 'draw'].includes(result)) return res.json({ code: 400, msg: '结果不正确' });
    if (mode === 'ai' && !['red', 'black'].includes(myColor)) return res.json({ code: 400, msg: '缺少我方执子颜色' });

    const uid = req.user.uid;
    const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [uid]);
    if (!u) return res.json({ code: 401, msg: '账号不存在' });

    const moveCount = Array.isArray(moves) ? moves.length : 0;
    const duration = Math.max(0, Math.min(Number(durationSec) || 0, 86400));

    let delta = 0;
    let score = u.score;
    let wins = u.wins, losses = u.losses, draws = u.draws;
    let streak = u.streak, best = u.best_streak;

    if (mode === 'ai') {
      const myResult = result === 'draw' ? 'draw' : (result === myColor ? 'win' : 'loss');
      delta = aiDelta(myResult, aiLevel || 2);
      score = Math.max(800, score + delta);
      if (myResult === 'win') wins++;
      else if (myResult === 'loss') losses++;
      else draws++;
      const st = nextStreak(streak, best, myResult);
      streak = st.streak; best = st.best_streak;
    } else if (mode === 'local') {
      // 同屏双人不计分，只留记录
      if (result === 'draw') draws++;
      else if (result === 'red') { /* 红方胜，属于设备主人，不计分 */ }
    }

    await pool.query(
      `UPDATE users SET score = ?, wins = ?, losses = ?, draws = ?, streak = ?, best_streak = ?
        WHERE id = ?`,
      [score, wins, losses, draws, streak, best, uid]
    );

    await pool.query(
      `INSERT INTO games (mode, red_user_id, black_user_id, ai_level, result, end_reason, move_count, duration_sec, moves)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mode,
        mode === 'ai' ? (myColor === 'red' ? uid : null) : (myColor === 'black' ? null : uid),
        mode === 'ai' ? (myColor === 'black' ? uid : null) : null,
        mode === 'ai' ? Number(aiLevel) || 2 : null,
        result,
        'client-report',
        moveCount,
        duration,
        JSON.stringify(moves || []),
      ]
    );

    const [[nu]] = await pool.query('SELECT * FROM users WHERE id = ?', [uid]);
    res.json({ code: 200, data: { user: publicUser(nu), delta } });
  } catch (e) {
    console.error('[games]', e);
    res.json({ code: 500, msg: '保存对局失败' });
  }
});

module.exports = router;
