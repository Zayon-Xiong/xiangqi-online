'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { checkPhone } = require('../lib/phone');
const { newCaptcha, verifyCaptcha } = require('../lib/captcha');
const { sendCode, verifyCode, MODE } = require('../lib/sms');
const { sign } = require('../lib/auth');
const { INIT_SCORE } = require('../lib/rating');

const router = express.Router();

function publicUser(u) {
  return {
    id: u.id,
    phone: u.phone,
    nickname: u.nickname,
    score: u.score,
    wins: u.wins,
    losses: u.losses,
    draws: u.draws,
    streak: u.streak,
    bestStreak: u.best_streak,
    createdAt: u.created_at,
  };
}

/** 图形验证码 */
router.get('/captcha', (_req, res) => {
  const c = newCaptcha();
  res.json({ code: 200, data: c });
});

/** 发送短信验证码 */
router.post('/send-code', async (req, res) => {
  try {
    const { phone, captchaId, captchaCode } = req.body || {};
    const chk = checkPhone(phone);
    if (!chk.ok) return res.json({ code: 400, msg: chk.reason });
    const cap = verifyCaptcha(captchaId, captchaCode);
    if (!cap.ok) return res.json({ code: 400, msg: cap.reason });

    // 已注册的手机号直接提示，避免用户白等短信
    const [rows] = await pool.query('SELECT id FROM users WHERE phone = ? LIMIT 1', [phone]);
    if (rows.length) return res.json({ code: 400, msg: '该手机号已注册，请直接登录' });

    const r = await sendCode(phone);
    if (!r.ok) return res.json({ code: 429, msg: r.reason });
    // demo 模式下把验证码带回去，页面上会显示"演示验证码：123456"
    res.json({ code: 200, msg: '验证码已发送', data: { mode: MODE, demoCode: r.demoCode || null } });
  } catch (e) {
    console.error('[send-code]', e);
    res.json({ code: 500, msg: e.code === 'SMS_NOT_CONFIGURED' ? e.message : '发送失败，请稍后再试' });
  }
});

/** 注册：手机号 + 图形验证码 + 密码（不使用短信验证码） */
router.post('/register', async (req, res) => {
  try {
    const { phone, password, nickname, captchaId, captchaCode } = req.body || {};
    const chk = checkPhone(phone);
    if (!chk.ok) return res.json({ code: 400, msg: chk.reason });
    if (!password || String(password).length < 6) return res.json({ code: 400, msg: '密码至少 6 位' });

    // 用图形验证码挡住脚本批量注册（短信验证码已按需求去掉）
    const cap = verifyCaptcha(captchaId, captchaCode);
    if (!cap.ok) return res.json({ code: 400, msg: cap.reason });

    const [[exists]] = await pool.query('SELECT id FROM users WHERE phone = ? LIMIT 1', [phone]);
    if (exists) return res.json({ code: 400, msg: '该手机号已注册' });

    const name = (nickname || '').trim() || `棋友${phone.slice(-4)}`;
    if (name.length > 12) return res.json({ code: 400, msg: '昵称最多 12 个字' });

    const hash = await bcrypt.hash(String(password), 10);
    const [r] = await pool.query(
      'INSERT INTO users (phone, password_hash, nickname, score, last_login_at) VALUES (?, ?, ?, ?, NOW())',
      [phone, hash, name, INIT_SCORE]
    );
    const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [r.insertId]);
    res.json({
      code: 200,
      msg: '注册成功',
      data: { token: sign(u), user: publicUser(u) },
    });
  } catch (e) {
    console.error('[register]', e);
    if (e.code === 'ER_DUP_ENTRY') return res.json({ code: 400, msg: '该手机号已注册' });
    res.json({ code: 500, msg: '注册失败' });
  }
});

/** 登录 */
router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body || {};
    if (!phone || !password) return res.json({ code: 400, msg: '请输入手机号和密码' });
    const [[u]] = await pool.query('SELECT * FROM users WHERE phone = ? LIMIT 1', [phone]);
    if (!u) return res.json({ code: 400, msg: '手机号未注册' });
    const ok = await bcrypt.compare(String(password), u.password_hash);
    if (!ok) return res.json({ code: 400, msg: '密码不正确' });
    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [u.id]);
    res.json({ code: 200, msg: '登录成功', data: { token: sign(u), user: publicUser(u) } });
  } catch (e) {
    console.error('[login]', e);
    res.json({ code: 500, msg: '登录失败' });
  }
});

module.exports = { router, publicUser };
