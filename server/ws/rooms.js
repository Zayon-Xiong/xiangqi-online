'use strict';

/**
 * 联机对弈（WebSocket 房间）
 *
 * 设计要点：
 * 1. 每步棋都由**服务端**用同一份引擎重新校验合法性，客户端发来的坐标不作数，
 *    这样即使有人改前端 JS 也走不出非法着法。
 * 2. 服务端是唯一的状态源：棋盘、轮次、终局判定都在这里，客户端只做渲染。
 * 3. 终局时由服务端直接写库并结算 Elo，客户端无法伪造战绩。
 */

const { WebSocketServer } = require('ws');
const X = require('../../public/js/engine');
const { verify } = require('../lib/auth');
const { pool } = require('../db');
const { eloPair, nextStreak } = require('../lib/rating');

const rooms = new Map(); // code -> room
const clients = new Map(); // ws -> { user, code, color }

function makeCode() {
  let code;
  do {
    code = String(Math.floor(100000 + Math.random() * 900000));
  } while (rooms.has(code));
  return code;
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function sendAll(room, obj) {
  send(room.red && room.red.ws, obj);
  send(room.black && room.black.ws, obj);
}

function publicPlayer(p) {
  return p ? { nickname: p.user.nickname, score: p.user.score, phone: p.user.phone.slice(-4) } : null;
}

function newRoom(user, ws) {
  const code = makeCode();
  const room = {
    code,
    red: { ws, user },
    black: null,
    board: X.createBoard(),
    turn: 'r',
    moves: [],
    status: 'waiting',
    startedAt: 0,
    lastCaptureAt: 0,
    positionCount: new Map(),
    lastMove: null,
  };
  rooms.set(code, room);
  return room;
}

async function loadUser(uid) {
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [uid]);
  return u || null;
}

/** 终局结算：写 games、更新双方 Elo 与战绩，并广播结果 */
async function finishRoom(room, result, reason) {
  if (room.status === 'over') return;
  room.status = 'over';

  const entries = [];
  if (room.red) entries.push({ color: 'red', uid: room.red.user.id, user: room.red.user });
  if (room.black) entries.push({ color: 'black', uid: room.black.user.id, user: room.black.user });

  let redScore = room.red ? room.red.user.score : 1200;
  let blackScore = room.black ? room.black.user.score : 1200;
  let newScores = null;

  try {
    if (room.red && room.black && ['red', 'black', 'draw'].includes(result)) {
      newScores = eloPair(redScore, blackScore, result);
      for (const e of entries) {
        const isWin = (result === 'red' && e.color === 'red') || (result === 'black' && e.color === 'black');
        const isDraw = result === 'draw';
        const outcome = isDraw ? 'draw' : (isWin ? 'win' : 'loss');
        const newScore = e.color === 'red' ? newScores.red : newScores.black;
        const st = nextStreak(e.user.streak, e.user.best_streak, outcome);
        await pool.query(
          `UPDATE users SET score = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?,
                  streak = ?, best_streak = ? WHERE id = ?`,
          [
            newScore,
            outcome === 'win' ? 1 : 0,
            outcome === 'loss' ? 1 : 0,
            outcome === 'draw' ? 1 : 0,
            st.streak, st.best_streak, e.uid,
          ]
        );
      }
      await pool.query(
        `INSERT INTO games (mode, red_user_id, black_user_id, result, end_reason, move_count, duration_sec, moves)
         VALUES ('online', ?, ?, ?, ?, ?, ?, ?)`,
        [
          room.red.user.id,
          room.black.user.id,
          result,
          reason,
          room.moves.length,
          room.startedAt ? Math.round((Date.now() - room.startedAt) / 1000) : 0,
          JSON.stringify(room.moves),
        ]
      );
    }
  } catch (e) {
    console.error('[finishRoom]', e);
  }

  sendAll(room, {
    t: 'over',
    result,
    reason,
    scores: newScores,
    moves: room.moves,
  });

  // 房间保留 60 秒便于双方看结果，之后回收
  setTimeout(() => rooms.delete(room.code), 60000);
}

function startIfReady(room) {
  if (room.red && room.black && room.status === 'waiting') {
    room.status = 'playing';
    room.startedAt = Date.now();
    room.positionCount.set(X.boardKey(room.board, 'r'), 1);
    sendAll(room, {
      t: 'start',
      code: room.code,
      red: publicPlayer(room.red),
      black: publicPlayer(room.black),
    });
  }
}

function handleCreate(ws, ctx) {
  if (ctx.code && rooms.has(ctx.code)) {
    const old = rooms.get(ctx.code);
    if (old.status === 'waiting') rooms.delete(ctx.code);
  }
  const room = newRoom(ctx.user, ws);
  ctx.code = room.code;
  ctx.color = 'r';
  send(ws, { t: 'room', code: room.code, color: 'r', waiting: true });
}

function handleJoin(ws, ctx, code) {
  const room = rooms.get(String(code || '').trim());
  if (!room) return send(ws, { t: 'error', msg: '房间不存在或已结束' });
  if (room.status === 'over') return send(ws, { t: 'error', msg: '该房间的对局已结束' });
  if (room.black) {
    if (room.black.user.id === ctx.user.id) {
      // 同一账号重复进入，当作重连处理
      room.black.ws = ws;
      ctx.code = room.code; ctx.color = 'b';
      return send(ws, { t: 'room', code: room.code, color: 'b', waiting: false });
    }
    return send(ws, { t: 'error', msg: '房间已满' });
  }
  if (room.red && room.red.user.id === ctx.user.id) {
    return send(ws, { t: 'error', msg: '不能和自己对弈' });
  }
  room.black = { ws, user: ctx.user };
  ctx.code = room.code;
  ctx.color = 'b';
  send(ws, { t: 'room', code: room.code, color: 'b', waiting: false });
  startIfReady(room);
}

function handleMove(ws, ctx, msg) {
  const room = rooms.get(ctx.code);
  if (!room) return send(ws, { t: 'error', msg: '房间不存在' });
  if (room.status !== 'playing') return send(ws, { t: 'error', msg: '对局尚未开始' });
  const me = ctx.color === 'r' ? room.red : room.black;
  if (!me || me.ws !== ws) return send(ws, { t: 'error', msg: '你不是本局玩家' });
  if (room.turn !== ctx.color) return send(ws, { t: 'error', msg: '还没轮到你走棋' });

  const { fy, fx, ty, tx } = msg;
  const mv = X.findMove(room.board, room.turn, Number(fy), Number(fx), Number(ty), Number(tx));
  if (!mv) return send(ws, { t: 'error', msg: '这步棋不合法' });

  const notation = X.moveToChinese(room.board, mv);
  const captured = X.applyMove(room.board, mv);
  if (captured) room.lastCaptureAt = room.moves.length;

  room.moves.push({ ...mv, notation, side: ctx.color, at: Date.now() });
  room.turn = X.opposite(room.turn);
  room.lastMove = { fy: mv.fy, fx: mv.fx, ty: mv.ty, tx: mv.tx };

  // 三次重复局面判和
  const key = X.boardKey(room.board, room.turn);
  const cnt = (room.positionCount.get(key) || 0) + 1;
  room.positionCount.set(key, cnt);

  const status = X.gameStatus(room.board, room.turn);
  let result = null, reason = null;
  if (status === 'checkmate') { result = ctx.color === 'r' ? 'red' : 'black'; reason = 'checkmate'; }
  else if (status === 'stalemate') { result = ctx.color === 'r' ? 'red' : 'black'; reason = 'stalemate'; }
  else if (cnt >= 3) { result = 'draw'; reason = 'repetition'; }
  else if (room.moves.length - room.lastCaptureAt >= 120) { result = 'draw'; reason = 'no-capture'; }

  sendAll(room, {
    t: 'move',
    board: room.board,
    move: room.moves[room.moves.length - 1],
    turn: room.turn,
    check: X.inCheck(room.board, room.turn),
    notation,
  });

  if (result) finishRoom(room, result, reason);
}

function handleResign(ws, ctx) {
  const room = rooms.get(ctx.code);
  if (!room || room.status !== 'playing') return;
  const me = ctx.color === 'r' ? room.red : room.black;
  if (!me || me.ws !== ws) return;
  finishRoom(room, ctx.color === 'r' ? 'black' : 'red', 'resign');
}

function handleDrawOffer(ws, ctx, msg) {
  const room = rooms.get(ctx.code);
  if (!room || room.status !== 'playing') return;
  if (msg.action === 'offer') {
    const target = ctx.color === 'r' ? room.black : room.red;
    send(target && target.ws, { t: 'draw-offer', from: ctx.user.nickname });
  } else if (msg.action === 'accept') {
    finishRoom(room, 'draw', 'agree');
  } else {
    const target = ctx.color === 'r' ? room.black : room.red;
    send(target && target.ws, { t: 'draw-declined' });
  }
}

function cleanup(ws) {
  const ctx = clients.get(ws);
  clients.delete(ws);
  if (!ctx || !ctx.code) return;
  const room = rooms.get(ctx.code);
  if (!room) return;
  const me = ctx.color === 'r' ? room.red : room.black;
  if (!me || me.ws !== ws) return;

  if (room.status === 'playing') {
    // 中途掉线：判掉线方负（避免"快输了就断网"），并给出提示
    finishRoom(room, ctx.color === 'r' ? 'black' : 'red', 'disconnect');
  } else {
    const other = ctx.color === 'r' ? room.black : room.red;
    send(other && other.ws, { t: 'opponent-left' });
    if (room.status !== 'over') rooms.delete(room.code);
  }
}

function attach(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token') || '';
    const payload = verify(token);
    if (!payload) {
      send(ws, { t: 'error', msg: '登录已过期，请重新登录' });
      return ws.close();
    }
    const user = await loadUser(payload.uid);
    if (!user) {
      send(ws, { t: 'error', msg: '账号不存在' });
      return ws.close();
    }
    const ctx = { user, code: null, color: null };
    clients.set(ws, ctx);
    send(ws, { t: 'hello', user: { id: user.id, nickname: user.nickname, score: user.score } });

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
      try {
        switch (msg.t) {
          case 'create': handleCreate(ws, ctx); break;
          case 'join': handleJoin(ws, ctx, msg.code); break;
          case 'move': handleMove(ws, ctx, msg); break;
          case 'resign': handleResign(ws, ctx); break;
          case 'draw': handleDrawOffer(ws, ctx, msg); break;
          case 'leave':
            cleanup(ws);
            send(ws, { t: 'left' });
            break;
          case 'ping': send(ws, { t: 'pong' }); break;
          default: break;
        }
      } catch (e) {
        console.error('[ws]', e);
        send(ws, { t: 'error', msg: '服务器处理出错' });
      }
    });

    ws.on('close', () => cleanup(ws));
    ws.on('error', () => cleanup(ws));
  });

  // 每 10 分钟清理超时空房间
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.status === 'waiting' && now - (room.createdAt || now) > 30 * 60 * 1000) rooms.delete(code);
    }
  }, 10 * 60 * 1000).unref();

  return wss;
}

module.exports = { attach, rooms };
