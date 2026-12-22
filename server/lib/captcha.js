'use strict';

/**
 * 图形验证码：防止脚本批量调用"发送短信"接口刷费用
 * 生成 4 位字符，存内存 3 分钟，校验一次即作废。
 * SVG 直出，不依赖任何图形库。
 */

const CAPTCHA_TTL = 3 * 60 * 1000;
const store = new Map();

const CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 去掉易混淆的 0/O/1/I

function randomChar() {
  return CHARS[Math.floor(Math.random() * CHARS.length)];
}

function newCaptcha() {
  const code = Array.from({ length: 4 }, randomChar).join('');
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  store.set(id, { code, expiresAt: Date.now() + CAPTCHA_TTL });

  // 清理过期项，避免内存无限增长
  for (const [k, v] of store) if (Date.now() > v.expiresAt) store.delete(k);

  const svg = renderSvg(code);
  return { id, svg };
}

function renderSvg(code) {
  const W = 120, H = 44;
  const colors = ['#1c3faa', '#0f7a5a', '#8a3ffc', '#c0392b', '#0b6ea8'];
  let chars = '';
  for (let i = 0; i < code.length; i++) {
    const x = 16 + i * 26;
    const y = 30 + (Math.random() * 6 - 3);
    const rot = Math.random() * 30 - 15;
    const color = colors[i % colors.length];
    chars += `<text x="${x}" y="${y}" font-family="Georgia,serif" font-size="26" font-weight="700" fill="${color}" transform="rotate(${rot.toFixed(1)} ${x} ${y})">${code[i]}</text>`;
  }
  let noise = '';
  for (let i = 0; i < 4; i++) {
    const x1 = Math.random() * W, y1 = Math.random() * H;
    const x2 = Math.random() * W, y2 = Math.random() * H;
    noise += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#c9d3e6" stroke-width="1"/>`;
  }
  for (let i = 0; i < 18; i++) {
    const cx = Math.random() * W, cy = Math.random() * H;
    noise += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="1" fill="#dbe3f2"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#f4f7ff"/>${noise}${chars}</svg>`;
}

function verifyCaptcha(id, code) {
  const rec = store.get(id);
  if (!rec) return { ok: false, reason: '验证码已失效，请刷新' };
  if (Date.now() > rec.expiresAt) {
    store.delete(id);
    return { ok: false, reason: '验证码已过期，请刷新' };
  }
  const ok = String(code || '').trim().toUpperCase() === rec.code;
  if (ok) store.delete(id);
  return ok ? { ok: true } : { ok: false, reason: '图形验证码不正确' };
}

module.exports = { newCaptcha, verifyCaptcha };
