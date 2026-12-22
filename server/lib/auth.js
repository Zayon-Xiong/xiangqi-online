'use strict';
const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'xiangqi-dev-secret';
const TTL = '7d';

function sign(user) {
  return jwt.sign(
    { uid: user.id, phone: user.phone, nickname: user.nickname },
    SECRET,
    { expiresIn: TTL }
  );
}

function verify(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch (e) {
    return null;
  }
}

/** 从请求头解析登录态，失败返回 401 */
function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = token ? verify(token) : null;
  if (!payload) return res.status(401).json({ code: 401, msg: '登录已过期，请重新登录' });
  req.user = payload;
  next();
}

/** 可选登录：有 token 就解析，没有也放行 */
function optionalAuth(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  req.user = token ? verify(token) : null;
  next();
}

module.exports = { sign, verify, requireAuth, optionalAuth };
