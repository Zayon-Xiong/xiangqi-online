/**
 * 中国象棋规则引擎（前后端共用）
 *
 * 为什么放在 public/js 下：浏览器要直接 <script> 引入做本地判定和 AI 搜索，
 * 服务端要 require 同一份文件做联机对局的合法性复核。
 * 只维护一份，避免两边规则不一致（这是联机作弊/误判最常见的来源）。
 *
 * 坐标：board[y][x]，y = 0 是黑方底线、y = 9 是红方底线；x = 0..8 从左到右。
 * 棋子：两位字符串，第一位 r/b 表示红黑，第二位 K/A/B/N/R/C/P
 *       K 将帅  A 士仕  B 象相  N 马  R 车  C 炮  P 兵卒
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Xiangqi = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RED = 'r';
  const BLACK = 'b';
  const MATE = 100000;

  const VALUE = { K: 10000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };

  const NAME = {
    r: { K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵' },
    b: { K: '将', A: '士', B: '象', N: '马', R: '车', C: '炮', P: '卒' },
  };

  const KING_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  // [位移dy, 位移dx, 马腿dy, 马腿dx]
  const KNIGHT_MOVES = [
    [-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1],
  ];

  function inBoard(y, x) {
    return y >= 0 && y < 10 && x >= 0 && x < 9;
  }

  function inPalace(side, y, x) {
    if (x < 3 || x > 5) return false;
    return side === RED ? (y >= 7 && y <= 9) : (y >= 0 && y <= 2);
  }

  function createBoard() {
    const b = Array.from({ length: 10 }, () => new Array(9).fill(null));
    const back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
    for (let x = 0; x < 9; x++) {
      b[0][x] = BLACK + back[x];
      b[9][x] = RED + back[x];
    }
    b[2][1] = 'bC'; b[2][7] = 'bC';
    b[7][1] = 'rC'; b[7][7] = 'rC';
    [0, 2, 4, 6, 8].forEach((x) => { b[3][x] = 'bP'; b[6][x] = 'rP'; });
    return b;
  }

  function cloneBoard(b) {
    return b.map((row) => row.slice());
  }

  function sideOf(p) { return p ? p[0] : null; }
  function typeOf(p) { return p ? p[1] : null; }
  function opposite(side) { return side === RED ? BLACK : RED; }

  function pieceName(p) {
    if (!p) return '';
    return NAME[p[0]][p[1]];
  }

  /** 生成伪合法着法（不检查走后是否自将） */
  function genMoves(board, side, out) {
    const list = out || [];
    for (let y = 0; y < 10; y++) {
      const row = board[y];
      for (let x = 0; x < 9; x++) {
        const p = row[x];
        if (!p || p[0] !== side) continue;
        const t = p[1];

        if (t === 'K') {
          for (let i = 0; i < 4; i++) {
            const ny = y + KING_DIRS[i][0], nx = x + KING_DIRS[i][1];
            if (!inPalace(side, ny, nx)) continue;
            const q = board[ny][nx];
            if (q && q[0] === side) continue;
            list.push({ fy: y, fx: x, ty: ny, tx: nx });
          }
        } else if (t === 'A') {
          for (let i = 0; i < 4; i++) {
            const ny = y + DIAG_DIRS[i][0], nx = x + DIAG_DIRS[i][1];
            if (!inPalace(side, ny, nx)) continue;
            const q = board[ny][nx];
            if (q && q[0] === side) continue;
            list.push({ fy: y, fx: x, ty: ny, tx: nx });
          }
        } else if (t === 'B') {
          for (let i = 0; i < 4; i++) {
            const dy = DIAG_DIRS[i][0] * 2, dx = DIAG_DIRS[i][1] * 2;
            const ny = y + dy, nx = x + dx;
            if (!inBoard(ny, nx)) continue;
            // 象不过河
            if (side === RED ? ny < 5 : ny > 4) continue;
            // 塞象眼
            if (board[y + dy / 2][x + dx / 2]) continue;
            const q = board[ny][nx];
            if (q && q[0] === side) continue;
            list.push({ fy: y, fx: x, ty: ny, tx: nx });
          }
        } else if (t === 'N') {
          for (let i = 0; i < 8; i++) {
            const m = KNIGHT_MOVES[i];
            const ny = y + m[0], nx = x + m[1];
            if (!inBoard(ny, nx)) continue;
            // 蹩马腿
            if (board[y + m[2]][x + m[3]]) continue;
            const q = board[ny][nx];
            if (q && q[0] === side) continue;
            list.push({ fy: y, fx: x, ty: ny, tx: nx });
          }
        } else if (t === 'R' || t === 'C') {
          for (let i = 0; i < 4; i++) {
            const dy = KING_DIRS[i][0], dx = KING_DIRS[i][1];
            let ny = y + dy, nx = x + dx;
            // 走空位
            while (inBoard(ny, nx) && !board[ny][nx]) {
              list.push({ fy: y, fx: x, ty: ny, tx: nx });
              ny += dy; nx += dx;
            }
            if (!inBoard(ny, nx)) continue;
            const first = board[ny][nx];
            if (t === 'R') {
              if (first[0] !== side) list.push({ fy: y, fx: x, ty: ny, tx: nx });
            } else {
              // 炮：越过第一个子后找第一个可吃目标
              ny += dy; nx += dx;
              while (inBoard(ny, nx) && !board[ny][nx]) { ny += dy; nx += dx; }
              if (!inBoard(ny, nx)) continue;
              const target = board[ny][nx];
              if (target && target[0] !== side) {
                list.push({ fy: y, fx: x, ty: ny, tx: nx });
              }
            }
          }
        } else if (t === 'P') {
          const fwd = side === RED ? -1 : 1;
          let ny = y + fwd;
          if (inBoard(ny, x)) {
            const q = board[ny][x];
            if (!q || q[0] !== side) list.push({ fy: y, fx: x, ty: ny, tx: x });
          }
          // 过河后可横走
          const crossed = side === RED ? y <= 4 : y >= 5;
          if (crossed) {
            for (const dx of [-1, 1]) {
              const nx = x + dx;
              if (!inBoard(y, nx)) continue;
              const q = board[y][nx];
              if (!q || q[0] !== side) list.push({ fy: y, fx: x, ty: y, tx: nx });
            }
          }
        }
      }
    }
    return list;
  }

  function findKing(board, side) {
    const target = side + 'K';
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) if (board[y][x] === target) return { y, x };
    }
    return null;
  }

  /** 判断 (y,x) 是否被 by 方攻击 */
  function isAttacked(board, y, x, by) {
    // 车 / 炮 / 将帅（同列无遮挡即为"将帅照面"）
    for (let i = 0; i < 4; i++) {
      const dy = KING_DIRS[i][0], dx = KING_DIRS[i][1];
      let ny = y + dy, nx = x + dx;
      while (inBoard(ny, nx) && !board[ny][nx]) { ny += dy; nx += dx; }
      if (!inBoard(ny, nx)) continue;
      const p1 = board[ny][nx];
      if (p1[0] === by) {
        if (p1[1] === 'R') return true;
        if (p1[1] === 'K' && dx === 0) return true; // 将帅照面
      }
      // 炮：隔一个子
      ny += dy; nx += dx;
      while (inBoard(ny, nx) && !board[ny][nx]) { ny += dy; nx += dx; }
      if (!inBoard(ny, nx)) continue;
      const p2 = board[ny][nx];
      if (p2[0] === by && p2[1] === 'C') return true;
    }
    // 马
    for (let i = 0; i < 8; i++) {
      const m = KNIGHT_MOVES[i];
      const ky = y - m[0], kx = x - m[1];      // 马所在位置
      if (!inBoard(ky, kx)) continue;
      const p = board[ky][kx];
      if (!p || p[0] !== by || p[1] !== 'N') continue;
      const legY = ky + m[2], legX = kx + m[3];
      if (!board[legY][legX]) return true;      // 马腿不被蹩
    }
    // 兵/卒
    if (by === RED) {
      if (inBoard(y + 1, x) && board[y + 1][x] === 'rP') return true;
      if (y <= 4) {                              // 已过河的红兵可横吃
        if (inBoard(y, x - 1) && board[y][x - 1] === 'rP') return true;
        if (inBoard(y, x + 1) && board[y][x + 1] === 'rP') return true;
      }
    } else {
      if (inBoard(y - 1, x) && board[y - 1][x] === 'bP') return true;
      if (y >= 5) {
        if (inBoard(y, x - 1) && board[y][x - 1] === 'bP') return true;
        if (inBoard(y, x + 1) && board[y][x + 1] === 'bP') return true;
      }
    }
    return false;
  }

  function inCheck(board, side) {
    const k = findKing(board, side);
    if (!k) return true;
    return isAttacked(board, k.y, k.x, opposite(side));
  }

  /** 将帅照面：同一列且中间无子 */
  function kingsFacing(board) {
    const rk = findKing(board, RED), bk = findKing(board, BLACK);
    if (!rk || !bk || rk.x !== bk.x) return false;
    for (let y = bk.y + 1; y < rk.y; y++) if (board[y][rk.x]) return false;
    return true;
  }

  function applyMove(board, m) {
    const captured = board[m.ty][m.tx];
    board[m.ty][m.tx] = board[m.fy][m.fx];
    board[m.fy][m.fx] = null;
    return captured;
  }

  function undoMove(board, m, captured) {
    board[m.fy][m.fx] = board[m.ty][m.tx];
    board[m.ty][m.tx] = captured || null;
  }

  /** 只返回走后不会自将、且不会造成将帅照面的着法 */
  function legalMoves(board, side) {
    const all = genMoves(board, side);
    const res = [];
    for (let i = 0; i < all.length; i++) {
      const m = all[i];
      const cap = applyMove(board, m);
      const ok = !inCheck(board, side) && !kingsFacing(board);
      undoMove(board, m, cap);
      if (ok) res.push(m);
    }
    return res;
  }

  /** 局面状态：playing / checkmate（被将死）/ stalemate（困毙，同样判负） */
  function gameStatus(board, side) {
    const moves = legalMoves(board, side);
    if (moves.length > 0) return 'playing';
    return inCheck(board, side) ? 'checkmate' : 'stalemate';
  }

  function boardKey(board, side) {
    let s = side;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) s += board[y][x] || '.';
    }
    return s;
  }

  function findMove(board, side, fy, fx, ty, tx) {
    const all = legalMoves(board, side);
    for (const m of all) {
      if (m.fy === fy && m.fx === fx && m.ty === ty && m.tx === tx) return m;
    }
    return null;
  }

  // ---------------- 评估 ----------------

  /** 位置价值：把黑方坐标翻成红方视角，鼓励前压与占中 */
  function positionValue(type, side, y, x) {
    const ry = side === RED ? y : 9 - y;   // 红方视角行号，越小越靠近敌方
    const centerDist = Math.abs(4 - x);
    switch (type) {
      case 'P': {
        let v = Math.max(0, 6 - ry) * 6;
        if (ry <= 4) v += 8;
        if (centerDist <= 2) v += 4;
        return v;
      }
      case 'N':
        return (4 - centerDist) * 4 + (ry <= 4 ? 6 : 0);
      case 'C':
        return (4 - centerDist) * 3 + (ry <= 4 ? 4 : 0);
      case 'R':
        return (4 - centerDist) * 2 + (ry <= 4 ? 6 : 0);
      default:
        return 0;
    }
  }

  /** 从 side 的视角给局面打分（正数=对 side 有利） */
  function evaluate(board, side) {
    let score = 0;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        const p = board[y][x];
        if (!p) continue;
        const v = VALUE[p[1]] + positionValue(p[1], p[0], y, x);
        score += p[0] === RED ? v : -v;
      }
    }
    return side === RED ? score : -score;
  }

  // ---------------- 搜索 ----------------

  function orderMoves(board, moves) {
    for (const m of moves) {
      const victim = board[m.ty][m.tx];
      const attacker = board[m.fy][m.fx];
      m._score = victim ? VALUE[victim[1]] * 10 - VALUE[attacker[1]] : 0;
    }
    moves.sort((a, b) => b._score - a._score);
    return moves;
  }

  function search(board, side, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 511) === 0 && Date.now() > ctx.deadline) {
      ctx.timeout = true;
      return 0;
    }
    const moves = orderMoves(board, genMoves(board, side));
    if (depth <= 0) return evaluate(board, side);

    let best = -MATE * 2;
    let legal = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const cap = applyMove(board, m);
      if (inCheck(board, side) || kingsFacing(board)) { undoMove(board, m, cap); continue; }
      legal++;
      const score = -search(board, opposite(side), depth - 1, -beta, -alpha, ply + 1, ctx);
      undoMove(board, m, cap);
      if (ctx.timeout) return 0;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    // 无着可走：被将死或困毙，都判负，越早发生分越低
    if (legal === 0) return -MATE + ply;
    return best;
  }

  /**
   * 思考并返回最佳着法
   * @param {Array} board 局面
   * @param {string} side 轮到谁走
   * @param {number} level 1 简单 / 2 普通 / 3 困难
   */
  function think(board, side, level) {
    const conf = {
      1: { depth: 2, time: 350, noise: 60 },
      2: { depth: 4, time: 1200, noise: 0 },
      3: { depth: 5, time: 1800, noise: 0 },
    }[level] || { depth: 4, time: 1200, noise: 0 };

    const rootMoves = legalMoves(board, side);
    if (!rootMoves.length) return null;
    // 简单档：20% 概率随手走一步，让新手也有赢面
    if (level === 1 && Math.random() < 0.2) {
      return rootMoves[Math.floor(Math.random() * rootMoves.length)];
    }

    const ctx = { nodes: 0, deadline: Date.now() + conf.time, timeout: false };
    orderMoves(board, rootMoves);
    let best = rootMoves[0];
    let bestScore = -Infinity;

    for (let depth = 1; depth <= conf.depth; depth++) {
      let alpha = -Infinity, beta = Infinity;
      let localBest = null, localScore = -Infinity;
      for (const m of rootMoves) {
        const cap = applyMove(board, m);
        let score = -search(board, opposite(side), depth - 1, -beta, -alpha, 1, ctx);
        undoMove(board, m, cap);
        if (ctx.timeout) break;
        if (conf.noise) score += Math.random() * conf.noise * 2 - conf.noise;
        if (score > localScore) { localScore = score; localBest = m; }
        if (score > alpha) alpha = score;
      }
      if (ctx.timeout && !localBest) break;
      if (localBest) { best = localBest; bestScore = localScore; }
      if (ctx.timeout) break;
      // 已经算到杀棋，不必再深
      if (Math.abs(bestScore) > MATE - 1000) break;
    }
    return best;
  }

  // ---------------- 中文记谱 ----------------

  const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function fileLabel(side, x) {
    return side === RED ? CN_NUM[8 - x] : String(x + 1);
  }

  /**
   * 生成中文着法，如"炮二平五""马8进7"
   * 说明：只处理基础记法，同一列有两个同种棋子时不加"前/后"，界面上会同时显示坐标兜底。
   */
  function moveToChinese(board, m) {
    const p = board[m.fy][m.fx];
    if (!p) return '';
    const side = p[0];
    const name = NAME[side][p[1]];
    const fromFile = fileLabel(side, m.fx);
    const toFile = fileLabel(side, m.tx);
    const forward = side === RED ? m.ty < m.fy : m.ty > m.fy;
    const backward = side === RED ? m.ty > m.fy : m.ty < m.fy;
    const isLinear = p[1] === 'R' || p[1] === 'C' || p[1] === 'P' || p[1] === 'K';
    if (m.ty === m.fy) return `${name}${fromFile}平${toFile}`;
    const action = forward ? '进' : (backward ? '退' : '平');
    if (isLinear) {
      const steps = Math.abs(m.ty - m.fy);
      return `${name}${fromFile}${action}${side === RED ? CN_NUM[steps - 1] : steps}`;
    }
    return `${name}${fromFile}${action}${toFile}`;
  }

  return {
    RED, BLACK, MATE, VALUE, NAME,
    createBoard, cloneBoard, genMoves, legalMoves, findMove,
    applyMove, undoMove, inCheck, kingsFacing, findKing, isAttacked,
    gameStatus, boardKey, evaluate, think, pieceName, moveToChinese,
    sideOf, typeOf, opposite, inBoard, inPalace,
  };
});
