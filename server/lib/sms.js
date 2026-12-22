'use strict';

/**
 * 短信验证码服务
 *
 * 两种模式（.env 里 SMS_MODE 控制）：
 *   demo —— 不真的发短信，验证码由接口直接返回给前端并显示在页面上，用于本地演示/答辩。
 *           仍然走"生成 → 存 5 分钟 → 校验 → 一次性作废"的完整流程，逻辑与真实短信一致。
 *   real —— 调用真实服务商（阿里云/腾讯云短信）。接入时只需实现 send() 里的一个 HTTP 请求。
 *
 * 为什么不能"零成本保证手机号真实"：短信下行是按条计费且需要企业资质签名，
 * 个人开发者无法免费获取。所以本项目把通道抽象出来，逻辑先跑通，凭证到位即可切换。
 */

const MODE = (process.env.SMS_MODE || 'demo').toLowerCase();
const TTL_MS = 5 * 60 * 1000;      // 验证码 5 分钟有效
const RESEND_MS = 60 * 1000;       // 同一号码 60 秒内不可重复发送
const MAX_TRIES = 5;               // 最多试错 5 次

const store = new Map(); // phone -> { code, expiresAt, sentAt, tries }

function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * 真实短信通道（占位实现）。
 * 需要填写服务商参数后启用，示例为阿里云短信的请求形态。
 */
async function sendViaProvider(phone, code) {
  const { SMS_ACCESS_KEY, SMS_ACCESS_SECRET, SMS_SIGN, SMS_TEMPLATE } = process.env;
  if (!SMS_ACCESS_KEY || !SMS_ACCESS_SECRET || !SMS_SIGN || !SMS_TEMPLATE) {
    const err = new Error('短信通道未配置：请在 .env 填写 SMS_ACCESS_KEY / SMS_ACCESS_SECRET / SMS_SIGN / SMS_TEMPLATE');
    err.code = 'SMS_NOT_CONFIGURED';
    throw err;
  }
  // 真实接入时在此处签名并 POST 到服务商网关，例如：
  //   await fetch('https://dysmsapi.aliyuncs.com/', { ... })
  // 为避免把密钥写死在仓库里，这里只保留接入点。
  throw new Error('真实短信通道尚未接入实现，请参考 README 第 6 节');
}

/** 发送验证码，返回 { ok, demoCode?, waitSec? } */
async function sendCode(phone) {
  const now = Date.now();
  const old = store.get(phone);
  if (old && now - old.sentAt < RESEND_MS) {
    return { ok: false, reason: `请 ${Math.ceil((RESEND_MS - (now - old.sentAt)) / 1000)} 秒后再试`, waitSec: true };
  }
  const code = genCode();
  store.set(phone, { code, expiresAt: now + TTL_MS, sentAt: now, tries: 0 });

  if (MODE === 'real') {
    await sendViaProvider(phone, code);
    return { ok: true };
  }
  // demo 模式：把验证码回给前端，方便演示时直接填入
  console.log(`[SMS][demo] ${phone} -> ${code}`);
  return { ok: true, demoCode: code };
}

/** 校验验证码，成功即作废（一次性） */
function verifyCode(phone, code) {
  const rec = store.get(phone);
  if (!rec) return { ok: false, reason: '请先获取验证码' };
  if (Date.now() > rec.expiresAt) {
    store.delete(phone);
    return { ok: false, reason: '验证码已过期，请重新获取' };
  }
  if (rec.tries >= MAX_TRIES) {
    store.delete(phone);
    return { ok: false, reason: '错误次数过多，请重新获取' };
  }
  rec.tries += 1;
  if (String(code).trim() !== rec.code) {
    return { ok: false, reason: `验证码不正确，还可尝试 ${MAX_TRIES - rec.tries} 次` };
  }
  store.delete(phone);
  return { ok: true };
}

module.exports = { sendCode, verifyCode, MODE };
