/* 应用主逻辑：界面切换 / 对局流程 / 联机通信 */
(function () {
  'use strict';

  const X = window.Xiangqi;
  const $ = (id) => document.getElementById(id);

  const state = {
    user: API.getUser(),
    mode: null,             // ai | local | online
    level: 2,
    myColor: 'r',
    board: null,
    turn: 'r',
    selected: null,
    legal: [],
    moves: [],
    history: [],            // 悔棋用的快照
    status: 'idle',         // idle | playing | over
    flipped: false,
    startAt: 0,
    lastMove: null,
    aiThinking: false,
    room: null,
    myRoomColor: 'r',
    ws: null,
    wsReady: null,
    aiWorker: null,
    aiSeq: 0,
    pendingResult: false,
  };

  // ---------------- 通用 ----------------
  function toast(msg, type) {
    const wrap = $('toast-wrap');
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; }, 2200);
    setTimeout(() => el.remove(), 2550);
  }

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $(id);
    if (el) el.classList.add('active');
    window.scrollTo(0, 0);
  }

  function fmtDate(s) {
    if (!s) return '-';
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return String(s).slice(0, 10);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  // ---------------- 登录 / 注册 ----------------
  let captchaId = '';

  async function loadCaptcha() {
    try {
      const d = await API.captcha();
      captchaId = d.id;
      $('captcha-box').innerHTML = d.svg;
    } catch (e) { /* 忽略，用户可点刷新 */ }
  }

  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    $('tab-login').classList.toggle('on', isLogin);
    $('tab-register').classList.toggle('on', !isLogin);
    $('form-login').classList.toggle('hidden', !isLogin);
    $('form-register').classList.toggle('hidden', isLogin);
    if (!isLogin && !captchaId) loadCaptcha();
  }

  async function doLogin(e) {
    e.preventDefault();
    const phone = $('login-phone').value.trim();
    const password = $('login-password').value;
    if (!phone || !password) return toast('请输入手机号和密码', 'err');
    const btn = $('btn-login');
    btn.disabled = true;
    btn.textContent = '登录中…';
    try {
      const d = await API.login(phone, password);
      API.setSession(d.token, d.user);
      state.user = d.user;
      toast('欢迎回来，' + d.user.nickname, 'ok');
      enterLobby();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '登 录';
    }
  }

  async function doRegister(e) {
    e.preventDefault();
    const phone = $('reg-phone').value.trim();
    const password = $('reg-password').value;
    const nickname = $('reg-nickname').value.trim();
    const captchaCode = $('reg-captcha').value.trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) return toast('请输入 11 位手机号', 'err');
    if (captchaCode.length !== 4) return toast('请输入图形验证码', 'err');
    if (password.length < 6) return toast('密码至少 6 位', 'err');
    const btn = $('btn-register');
    btn.disabled = true;
    btn.textContent = '注册中…';
    try {
      const d = await API.register({ phone, password, nickname, captchaId, captchaCode });
      API.setSession(d.token, d.user);
      state.user = d.user;
      toast('注册成功', 'ok');
      enterLobby();
    } catch (err) {
      toast(err.message, 'err');
      loadCaptcha();
    } finally {
      btn.disabled = false;
      btn.textContent = '注 册';
    }
  }

  // ---------------- 大厅 ----------------
  function renderUser() {
    const u = state.user || {};
    const name = u.nickname || '棋友';
    $('lobby-name').textContent = name;
    $('lobby-sub').textContent = `积分 ${u.score || 1200}`;
    $('lobby-avatar').textContent = name.slice(0, 1);
    $('stat-score').textContent = u.score || 1200;
    $('stat-wins').textContent = u.wins || 0;
    $('stat-losses').textContent = u.losses || 0;
    $('stat-streak').textContent = u.streak || 0;
  }

  async function refreshMe() {
    try {
      state.user = await API.me();
      API.saveUser(state.user);
      renderUser();
    } catch (e) { /* 401 会被统一处理 */ }
  }

  function enterLobby() {
    renderUser();
    show('screen-lobby');
  }

  // ---------------- 棋盘渲染 ----------------
  function cellStyle(y, x) {
    const dy = state.flipped ? 9 - y : y;
    const dx = state.flipped ? 8 - x : x;
    const left = ((dx + 0.55) / 9.1) * 100;
    const top = ((dy + 0.55) / 10.1) * 100;
    return `left:${left.toFixed(3)}%;top:${top.toFixed(3)}%`;
  }

  function renderBoard() {
    const pieces = $('pieces');
    const dots = $('dots');
    pieces.innerHTML = '';
    dots.innerHTML = '';
    if (!state.board) return;

    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        const p = state.board[y][x];
        if (!p) continue;
        const el = document.createElement('div');
        el.className = 'piece ' + (p[0] === 'r' ? 'red' : 'black') + ' piece-in';
        el.style.cssText = cellStyle(y, x);
        el.textContent = X.pieceName(p);
        el.dataset.y = y;
        el.dataset.x = x;
        if (state.selected && state.selected.y === y && state.selected.x === x) el.classList.add('sel');
        if (state.lastMove) {
          const lm = state.lastMove;
          if ((lm.fy === y && lm.fx === x) || (lm.ty === y && lm.tx === x)) el.classList.add('last');
        }
        pieces.appendChild(el);
      }
    }

    // 被将军的将/帅闪红
    if (state.status === 'playing' && state.board && X.inCheck(state.board, state.turn)) {
      const k = X.findKing(state.board, state.turn);
      if (k) {
        const sel = pieces.querySelector(`.piece[data-y="${k.y}"][data-x="${k.x}"]`);
        if (sel) sel.classList.add('checked');
      }
    }

    // 可走点
    for (const m of state.legal) {
      const d = document.createElement('div');
      const isCap = !!state.board[m.ty][m.tx];
      d.className = 'dot' + (isCap ? ' cap' : '');
      d.style.cssText = cellStyle(m.ty, m.tx);
      dots.appendChild(d);
    }

    // 上一步的起点：虚线圈（配合终点棋子上的金圈，明确"从哪走到哪"）
    if (state.lastMove) {
      const o = document.createElement('div');
      o.className = 'from-mark';
      o.style.cssText = cellStyle(state.lastMove.fy, state.lastMove.fx);
      dots.appendChild(o);
    }
  }

  function renderStatus() {
    const isRedTurn = state.turn === 'r';
    const badge = $('turn-badge');
    $('board-title').textContent = state.mode === 'ai'
      ? (state.myColor === 'r' ? '你执红方' : '你执黑方')
      : (state.mode === 'local' ? '双人同屏 · 红先黑后' : `联机对局 · 你执${state.myColor === 'r' ? '红' : '黑'}`);

    let text = '';
    if (state.status === 'waiting') text = '等待对手加入…';
    else if (state.status === 'over') text = '对局结束';
    else if (state.aiThinking) text = 'AI 正在思考…';
    else if (state.mode === 'online') text = isRedTurn ? '红方走棋' : '黑方走棋';
    else if (state.mode === 'local') text = isRedTurn ? '轮到红方' : '轮到黑方';
    else text = state.turn === state.myColor ? '轮到你走棋' : 'AI 走棋';

    $('turn-text').textContent = text;
    badge.textContent = state.status === 'over' ? '已结束' : (isRedTurn ? '红方' : '黑方');
    badge.className = 'badge ' + (isRedTurn ? 'red' : 'gray');
    $('turn-dot').className = 'dot-live' + (isRedTurn ? ' red' : '');
  }

  function renderMoves() {
    const box = $('move-list');
    if (!state.moves.length) {
      box.innerHTML = '<div class="empty">还没有走棋</div>';
      return;
    }
    box.innerHTML = state.moves
      .map((m, i) => {
        const no = i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : '';
        const latest = i === state.moves.length - 1 ? ' latest' : '';
        return `<div class="mv${latest}"><i>${no}</i><span>${m.notation || ''}</span></div>`;
      })
      .join('');
    box.scrollTop = box.scrollHeight;
  }

  /** 状态卡里那行"刚刚谁走了哪一步"，让最后一步始终看得见 */
  function renderLastTip() {
    const tip = $('last-move-tip');
    if (!tip) return;
    const last = state.moves[state.moves.length - 1];
    if (!last || !last.notation || state.status === 'idle') { tip.textContent = ''; return; }
    const idx = state.moves.length - 1;
    const isRed = idx % 2 === 0;
    let who;
    if (state.mode === 'ai') who = isRed === (state.myColor === 'r') ? '你' : 'AI';
    else who = isRed ? '红方' : '黑方';
    const sideName = isRed ? '红' : '黑';
    tip.textContent = `${who === 'AI' ? 'AI ' : who}刚走（${sideName}）：${last.notation}`;
  }

  // ---------------- 对局流程 ----------------
  function newBoard() {
    state.board = X.createBoard();
    state.turn = 'r';
    state.moves = [];
    state.history = [];
    state.selected = null;
    state.legal = [];
    state.status = 'playing';
    state.lastMove = null;
    state.startAt = Date.now();
    state.moveCountAtStart = 0;
  }

  function startGame(mode, opts) {
    const o = opts || {};
    state.mode = mode;
    state.level = o.level || 2;
    state.myColor = o.color || 'r';
    state.flipped = mode === 'online' ? state.myColor === 'b' : false;
    state.aiThinking = false;
    newBoard();
    clearResultBanner();
    $('btn-undo').classList.toggle('hidden', mode === 'online');
    $('btn-draw').classList.toggle('hidden', mode === 'online');
    $('btn-rematch').classList.add('hidden');
    $('game-badge').textContent = mode === 'ai'
      ? `人机对弈 · ${['', '简单', '普通', '困难'][state.level]}`
      : (mode === 'local' ? '双人同屏' : '联机对局');
    $('game-room-info').textContent = '';
    $('panel-room').classList.add('hidden');
    show('screen-game');
    renderAll();

    // 联机执黑：等红方先走
    if (mode === 'ai' && state.myColor === 'b') aiMove();
  }

  function renderAll() {
    renderBoard();
    renderStatus();
    renderMoves();
    renderLastTip();
  }

  function clearResultBanner() {
    const old = document.querySelector('.result-banner');
    if (old) old.remove();
  }

  function showResult(text, cls) {
    clearResultBanner();
    const div = document.createElement('div');
    div.className = 'result-banner' + (cls ? ' ' + cls : '');
    div.textContent = text;
    const panel = $('panel-status');
    panel.insertBefore(div, panel.firstChild);
  }

  function snapshot() {
    state.history.push({
      board: X.cloneBoard(state.board),
      turn: state.turn,
      moves: state.moves.slice(),
      lastMove: state.lastMove,
    });
    if (state.history.length > 80) state.history.shift();
  }

  function makeMove(mv, notation) {
    const cap = X.applyMove(state.board, mv);
    state.lastMove = mv;
    state.moves.push({ ...mv, notation: notation || '' });
    state.turn = X.opposite(state.turn);
    state.selected = null;
    state.legal = [];

    // 落子音效：吃子和普通落子声音不同
    if (window.Sound) {
      if (cap) Sound.capture(); else Sound.move();
    }

    // 终局判定
    const st = X.gameStatus(state.board, state.turn);
    if (st !== 'playing') {
      if (window.Sound) Sound.over();
      finish(st === 'checkmate' ? '将死' : '困毙', state.turn === 'r' ? 'black' : 'red');
      return;
    }
    // 将军提示音
    if (window.Sound && X.inCheck(state.board, state.turn)) Sound.check();
    renderAll();
    if (state.mode === 'ai' && state.turn !== state.myColor && state.status === 'playing') aiMove();
  }

  function notationFor(mv) {
    // 需要在落子前用旧局面生成记谱
    return X.moveToChinese(state.board, mv);
  }

  function clickCell(y, x) {
    if (state.status !== 'playing') return;
    if (state.mode === 'online' && state.turn !== state.myColor) return;
    if (state.mode === 'ai' && state.turn !== state.myColor) return;
    if (state.aiThinking) return;

    const p = state.board[y][x];

    // 已选中：尝试走子
    if (state.selected) {
      const mv = state.legal.find((m) => m.ty === y && m.tx === x);
      if (mv) {
        const note = notationFor(mv);
        snapshot();
        if (state.mode === 'online') {
          // 联机：先发给服务端，等广播回来再改棋盘
          sendWS({ t: 'move', fy: mv.fy, fx: mv.fx, ty: mv.ty, tx: mv.tx });
          state.selected = null;
          state.legal = [];
          renderAll();
          return;
        }
        makeMove(mv, note);
        renderAll();
        return;
      }
      if (p && p[0] === state.turn) {
        select(y, x);
        return;
      }
      // 点空处取消选择
      state.selected = null;
      state.legal = [];
      renderAll();
      return;
    }

    if (p && p[0] === state.turn) select(y, x);
  }

  function select(y, x) {
    state.selected = { y, x };
    state.legal = X.legalMoves(state.board, state.turn).filter((m) => m.fy === y && m.fx === x);
    renderAll();
  }

  // AI 出手节奏：即使算得再快，也要让「AI 正在思考…」至少显示这么久，
  // 再加一小段停顿，避免玩家的子刚落稳、AI 的子就砸下来，看不清它走了哪一步。
  const AI_MIN_THINK = 1100;   // AI 从开始思考到落子的最短间隔（毫秒）
  const AI_SETTLE = 350;       // 计算完之后额外停顿，给玩家反应时间

  function aiMove() {
    if (state.status !== 'playing' || state.aiThinking) return;
    const side = state.turn;
    state.aiThinking = true;
    state.aiThinkStart = Date.now();
    renderStatus();

    const seq = ++state.aiSeq;
    const payload = { board: state.board, side, level: state.level, id: seq };

    if (!state.aiWorker) {
      // 兜底：没有 Worker 时在主线程算（会让界面卡一下）
      setTimeout(() => {
        const mv = X.think(state.board, side, state.level);
        onAIMove(seq, mv);
      }, 30);
      return;
    }
    state.aiWorker.postMessage(payload);
  }

  function onAIMove(seq, mv) {
    if (seq !== state.aiSeq) return;
    if (!mv || state.status !== 'playing') { state.aiThinking = false; renderStatus(); return; }

    const elapsed = Date.now() - (state.aiThinkStart || 0);
    const wait = Math.max(0, AI_MIN_THINK - elapsed) + AI_SETTLE;

    setTimeout(() => {
      // 等待期间玩家可能已经离开、开局或悔棋，这里再校验一次
      if (seq !== state.aiSeq || state.status !== 'playing') { state.aiThinking = false; renderStatus(); return; }
      state.aiThinking = false;
      const note = notationFor(mv);
      makeMove(mv, note);
      renderAll();
    }, wait);
  }

  function undo() {
    if (state.mode === 'online') return;
    if (state.status !== 'playing' && state.status !== 'over') return;
    const steps = state.mode === 'ai' ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      const h = state.history.pop();
      if (!h) break;
      state.board = h.board;
      state.turn = h.turn;
      state.moves = h.moves;
      state.lastMove = h.lastMove;
    }
    state.status = 'playing';
    state.selected = null;
    state.legal = [];
    clearResultBanner();
    $('btn-rematch').classList.add('hidden');
    renderAll();
    toast('已悔棋');
  }

  function resign() {
    if (state.status !== 'playing') return;
    if (state.mode === 'online') {
      sendWS({ t: 'resign' });
      return;
    }
    // 人机模式认输的永远是自己；同屏模式认输的是当前走棋方
    const loser = state.mode === 'ai' ? state.myColor : state.turn;
    const winner = X.opposite(loser);
    finish('认输', winner);
  }

  function draw() {
    if (state.status !== 'playing') return;
    if (state.mode === 'online') {
      sendWS({ t: 'draw', action: 'offer' });
      toast('已向对手发起和棋请求');
      return;
    }
    finish('和棋', 'draw');
  }

  /**
   * 结束对局
   * @param {string} reason 中文原因
   * @param {string} winner 'red' | 'black' | 'draw'
   */
  function finish(reason, winner) {
    if (state.status === 'over') return;
    // 胜方统一成 'red' | 'black' | 'draw'：认输走的是 opposite()，返回的是 'r'/'b'，
    // 之前直接把 'r'/'b' 报给服务端，被判定为"结果不正确"，导致认输不计负场。
    const wx = winner === 'r' ? 'red' : (winner === 'b' ? 'black' : winner);
    state.status = 'over';
    state.selected = null;
    state.legal = [];
    renderAll();

    let text;
    let cls = '';
    if (wx === 'draw') { text = `和棋 · ${reason}`; cls = 'draw'; }
    else {
      const mine = state.mode === 'ai' ? (wx === (state.myColor === 'r' ? 'red' : 'black')) : null;
      const winnerText = wx === 'red' ? '红方胜' : '黑方胜';
      if (state.mode === 'ai') {
        text = `${winnerText} · ${reason} · ${mine ? '你赢了！' : '你输了'}`;
        cls = mine ? '' : 'lose';
      } else {
        text = `${winnerText} · ${reason}`;
      }
    }
    showResult(text, cls);
    $('btn-rematch').classList.remove('hidden');

    // 上报战绩（联机由服务端结算，不在这里报）
    if (state.mode === 'ai' || state.mode === 'local') {
      const durationSec = Math.round((Date.now() - state.startAt) / 1000);
      const payload = {
        mode: state.mode,
        result: wx,
        myColor: state.myColor,
        aiLevel: state.mode === 'ai' ? state.level : null,
        moves: state.moves,
        durationSec,
      };
      API.reportGame(payload)
        .then((d) => {
          if (d && d.user) {
            state.user = d.user;
            API.saveUser(d.user);
            renderUser();
            if (d.delta) toast(`积分 ${d.delta > 0 ? '+' : ''}${d.delta}`, d.delta > 0 ? 'ok' : '');
          }
        })
        .catch((err) => {
          // 上报失败不要静默吞掉：先重试一次，仍失败就在控制台留痕，方便排查
          console.warn('[reportGame] 首次上报失败：', err && err.message);
          setTimeout(() => {
            API.reportGame(payload)
              .then((d) => {
                if (d && d.user) { state.user = d.user; API.saveUser(d.user); renderUser(); }
              })
              .catch((e2) => console.error('[reportGame] 重试仍失败：', e2 && e2.message, payload));
          }, 1200);
        });
    }
  }

  // ---------------- 联机 ----------------
  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws?token=${encodeURIComponent(API.getToken())}`;
  }

  function connectWS() {
    if (state.ws && state.ws.readyState === 1) return Promise.resolve(state.ws);
    if (state.wsReady) return state.wsReady;
    state.wsReady = new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(wsUrl()); } catch (e) { return reject(e); }
      state.ws = ws;
      ws.onopen = () => resolve(ws);
      ws.onerror = () => reject(new Error('联机服务连接失败'));
      ws.onclose = () => { state.wsReady = null; };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        handleWS(msg);
      };
    });
    return state.wsReady;
  }

  function sendWS(obj) {
    if (!state.ws || state.ws.readyState !== 1) {
      toast('联机连接已断开', 'err');
      return;
    }
    state.ws.send(JSON.stringify(obj));
  }

  function handleWS(msg) {
    switch (msg.t) {
      case 'hello':
        break;
      case 'room':
        state.room = msg.code;
        state.myRoomColor = msg.color;
        $('room-code').textContent = msg.code;
        $('room-hint').textContent = msg.waiting ? '把房间号告诉对手，等待加入…' : '对手已就位';
        $('panel-room').classList.remove('hidden');
        state.mode = 'online';
        state.myColor = msg.color;
        if (msg.waiting) {
          // 等待时先展示空棋盘
          newBoard();
          state.status = 'waiting';
          state.flipped = msg.color === 'b';
          $('game-badge').textContent = '联机对局 · 等待对手';
          $('game-room-info').textContent = '房间 ' + msg.code;
          $('btn-undo').classList.add('hidden');
          $('btn-draw').classList.add('hidden');
          show('screen-game');
          renderAll();
        }
        break;
      case 'start':
        state.mode = 'online';
        state.myColor = state.myRoomColor;
        state.flipped = state.myColor === 'b';
        newBoard();
        clearResultBanner();
        $('game-badge').textContent = `联机对局 · 你执${state.myColor === 'r' ? '红' : '黑'}`;
        $('game-room-info').textContent = '房间 ' + msg.code;
        $('panel-room').classList.add('hidden');
        $('btn-undo').classList.add('hidden');
        $('btn-draw').classList.remove('hidden');
        $('btn-rematch').classList.add('hidden');
        show('screen-game');
        renderAll();
        toast('对局开始，' + (state.myColor === 'r' ? '你执红先行' : '对方执红先行'), 'ok');
        break;
      case 'move':
        {
          // 落子音效：先看目标格有没有子（此时棋盘还是旧的）
          const captured = !!(state.board && state.board[msg.move.ty] && state.board[msg.move.ty][msg.move.tx]);
          if (window.Sound) { if (captured) Sound.capture(); else Sound.move(); }
        }
        state.board = msg.board;
        state.turn = msg.turn;
        state.lastMove = msg.move;
        state.moves.push(msg.move);
        state.selected = null;
        state.legal = [];
        {
          const st = X.gameStatus(state.board, state.turn);
          if (st !== 'playing' && state.status === 'playing') {
            state.status = 'over';
            const winner = st === 'checkmate' || st === 'stalemate'
              ? (state.turn === 'r' ? 'black' : 'red') : 'draw';
            showResult(`${winner === 'red' ? '红方胜' : (winner === 'black' ? '黑方胜' : '和棋')} · ${st === 'checkmate' ? '将死' : (st === 'stalemate' ? '困毙' : '终局')}`,
              winner === 'draw' ? 'draw' : (winner === state.myColor ? '' : 'lose'));
            $('btn-rematch').classList.remove('hidden');
          }
        }
        renderAll();
        break;
      case 'over':
        state.status = 'over';
        state.moves = (msg.moves || []).slice();
        {
          const winner = msg.result;
          const mine = winner === state.myColor;
          const reasonMap = {
            checkmate: '将死', stalemate: '困毙', resign: '认输',
            agree: '双方同意', repetition: '三次重复', 'no-capture': '长时间无吃子', disconnect: '对手掉线',
          };
          const reason = reasonMap[msg.reason] || msg.reason || '';
          if (winner === 'draw') showResult(`和棋 · ${reason}`, 'draw');
          else showResult(`${winner === 'red' ? '红方胜' : '黑方胜'} · ${reason} · ${mine ? '你赢了！' : '你输了'}`, mine ? '' : 'lose');
        }
        $('btn-rematch').classList.remove('hidden');
        if (msg.scores) {
          toast(`积分已结算：红 ${msg.scores.red} / 黑 ${msg.scores.black}`, 'ok');
        }
        renderAll();
        refreshMe();
        break;
      case 'draw-offer':
        if (confirm(`${msg.from} 提议和棋，是否同意？`)) sendWS({ t: 'draw', action: 'accept' });
        else sendWS({ t: 'draw', action: 'decline' });
        break;
      case 'draw-declined':
        toast('对方拒绝了和棋请求');
        break;
      case 'opponent-left':
        toast('对手已离开房间', 'err');
        state.status = 'over';
        showResult('对手已离开，对局结束', 'draw');
        renderAll();
        break;
      case 'error':
        toast(msg.msg || '操作失败', 'err');
        break;
      case 'left':
        break;
      default:
        break;
    }
  }

  function openRoomEntry() {
    $('screen-room-entry').classList.add('show');
  }

  async function createRoom() {
    try {
      await connectWS();
      sendWS({ t: 'create' });
      $('screen-room-entry').classList.remove('show');
    } catch (e) { toast(e.message, 'err'); }
  }

  async function joinRoom(code) {
    const c = String(code || '').trim();
    if (!/^\d{6}$/.test(c)) return toast('请输入 6 位房间号', 'err');
    try {
      await connectWS();
      sendWS({ t: 'join', code: c });
      $('screen-room-entry').classList.remove('show');
    } catch (e) { toast(e.message, 'err'); }
  }

  // ---------------- 排行榜 ----------------
  async function loadRank() {
    const body = $('rank-body');
    body.innerHTML = '<tr><td colspan="5"><div class="empty-state">加载中…</div></td></tr>';
    try {
      const rows = await API.leaderboard();
      if (!rows.length) {
        body.innerHTML = '<tr><td colspan="5"><div class="empty-state">还没有人上榜，快去下第一盘</div></td></tr>';
        return;
      }
      body.innerHTML = rows.map((r) => {
        const me = state.user && r.id === state.user.id ? ' class="me"' : '';
        const cls = r.rank === 1 ? 't1' : r.rank === 2 ? 't2' : r.rank === 3 ? 't3' : '';
        return `<tr${me}>
          <td><span class="rank-no ${cls}">${r.rank}</span></td>
          <td><div style="font-weight:600">${escapeHtml(r.nickname)}</div><div class="tiny">${r.phone}</div></td>
          <td style="text-align:right;font-weight:700;color:#14614f">${r.score}</td>
          <td style="text-align:right" class="muted">${r.wins}/${r.losses}/${r.draws}</td>
          <td style="text-align:right" class="muted">${r.winRate}%</td>
        </tr>`;
      }).join('');
    } catch (e) {
      body.innerHTML = `<tr><td colspan="5"><div class="empty-state">${escapeHtml(e.message)}</div></td></tr>`;
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // ---------------- 个人中心 ----------------
  async function openProfile() {
    show('screen-profile');
    const u = state.user || {};
    $('profile-name').textContent = u.nickname || '棋友';
    $('profile-avatar').textContent = (u.nickname || '棋').slice(0, 1);
    $('profile-phone').textContent = u.phone ? u.phone.slice(0, 3) + '****' + u.phone.slice(7) : '';
    $('profile-score').textContent = u.score || 1200;
    $('profile-record').textContent = `${u.wins || 0} 胜 ${u.losses || 0} 负 ${u.draws || 0} 和`;
    $('profile-best').textContent = u.bestStreak || 0;
    $('profile-created').textContent = fmtDate(u.createdAt);
    $('nickname-input').value = u.nickname || '';

    const list = $('history-list');
    list.innerHTML = '<div class="empty-state">加载中…</div>';
    try {
      const games = await API.myGames();
      if (!games.length) { list.innerHTML = '<div class="empty-state">暂无对局</div>'; return; }
      const modeText = { ai: '人机', local: '同屏', online: '联机' };
      list.innerHTML = games.map((g) => {
        const winner = g.result === 'draw' ? '和棋' : (g.result === 'red' ? '红胜' : '黑胜');
        const when = fmtDate(g.created_at);
        return `<div class="list-item">
          <span class="k">${modeText[g.mode] || g.mode} · ${when}</span>
          <span class="v">${winner} · ${g.move_count} 手</span>
        </div>`;
      }).join('');
    } catch (e) {
      list.innerHTML = `<div class="empty-state">${escapeHtml(e.message)}</div>`;
    }
  }

  // ---------------- 人机对局设置 ----------------
  function pickAISetup() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal show';
      overlay.innerHTML = `
        <div class="card" style="width:100%;max-width:360px">
          <h3 style="margin:0 0 4px;font-size:17px">人机对弈</h3>
          <p class="tiny" style="margin:0 0 14px">难度越高，AI 搜索层数越深，思考约 1~2 秒</p>
          <div class="muted" style="margin-bottom:6px">选择难度</div>
          <div class="opt-row">
            <button class="opt" data-level="1">简单</button>
            <button class="opt on" data-level="2">普通</button>
            <button class="opt" data-level="3">困难</button>
          </div>
          <div class="muted" style="margin:14px 0 6px">选择执子</div>
          <div class="opt-row">
            <button class="opt on" data-color="r">执红先行</button>
            <button class="opt" data-color="b">执黑后行</button>
          </div>
          <div class="row" style="margin-top:18px">
            <button class="btn ghost grow" data-act="cancel">取消</button>
            <button class="btn grow" data-act="ok">开始对局</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);

      let level = 2;
      let color = 'r';
      overlay.querySelectorAll('[data-level]').forEach((b) => {
        b.addEventListener('click', () => {
          level = Number(b.dataset.level);
          overlay.querySelectorAll('[data-level]').forEach((x) => x.classList.toggle('on', x === b));
        });
      });
      overlay.querySelectorAll('[data-color]').forEach((b) => {
        b.addEventListener('click', () => {
          color = b.dataset.color;
          overlay.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('on', x === b));
        });
      });
      const close = (val) => { overlay.remove(); resolve(val); };
      overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => close(null));
      overlay.querySelector('[data-act="ok"]').addEventListener('click', () => close({ level, color }));
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
    });
  }

  // ---------------- 事件绑定 ----------------
  function bind() {
    // 登录注册
    document.querySelectorAll('.tabs button').forEach((b) => {
      b.addEventListener('click', () => switchAuthTab(b.dataset.tab));
    });
    $('form-login').addEventListener('submit', doLogin);
    $('form-register').addEventListener('submit', doRegister);
    $('captcha-box').addEventListener('click', loadCaptcha);

    // 大厅
    $('mode-ai').addEventListener('click', async () => {
      const setup = await pickAISetup();
      if (!setup) return;
      startGame('ai', { level: setup.level, color: setup.color });
    });
    $('mode-local').addEventListener('click', () => startGame('local', { color: 'r' }));
    $('mode-online').addEventListener('click', openRoomEntry);
    $('btn-go-rank').addEventListener('click', () => { show('screen-rank'); loadRank(); });
    $('btn-go-profile').addEventListener('click', openProfile);

    // 对局
    $('btn-back-lobby').addEventListener('click', () => {
      if (state.status === 'playing' && !confirm('对局还没结束，确定离开？')) return;
      if (state.ws && state.ws.readyState === 1) sendWS({ t: 'leave' });
      state.status = 'idle';
      show('screen-lobby');
      refreshMe();
    });
    $('btn-undo').addEventListener('click', undo);
    $('btn-draw').addEventListener('click', draw);
    // 落子音效开关
    if ($('btn-sound') && window.Sound) {
      const btn = $('btn-sound');
      const sync = () => { btn.textContent = Sound.isOn() ? '🔊 音效' : '🔇 静音'; };
      sync();
      btn.addEventListener('click', () => {
        const on = Sound.toggle();
        sync();
        if (on) Sound.move();  // 打开时响一声，确认已生效
      });
    }
    $('btn-resign').addEventListener('click', () => {
      if (confirm('确定认输？')) resign();
    });
    $('btn-rematch').addEventListener('click', () => {
      if (state.mode === 'online') { toast('联机再来一局请重新创建房间'); show('screen-lobby'); return; }
      startGame(state.mode, { level: state.level, color: 'r' });
    });

    // 棋盘点击：换算成格点坐标
    $('board').addEventListener('click', (e) => {
      const r = $('board').getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * 9.1 - 0.55;
      const py = ((e.clientY - r.top) / r.height) * 10.1 - 0.55;
      let x = Math.round(px);
      let y = Math.round(py);
      if (x < 0 || x > 8 || y < 0 || y > 9) return;
      if (Math.abs(px - x) > 0.48 || Math.abs(py - y) > 0.48) return;
      if (state.flipped) { x = 8 - x; y = 9 - y; }
      clickCell(y, x);
    });

    // 房间入口
    $('btn-room-cancel').addEventListener('click', () => $('screen-room-entry').classList.remove('show'));
    $('btn-create-room').addEventListener('click', createRoom);
    $('btn-join-room-2').addEventListener('click', () => joinRoom($('join-code-2').value));
    $('join-code-2').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinRoom($('join-code-2').value);
    });
    $('btn-copy-code').addEventListener('click', async () => {
      const code = $('room-code').textContent;
      try {
        await navigator.clipboard.writeText(code);
        toast('房间号已复制', 'ok');
      } catch (e) { toast('房间号：' + code); }
    });
    $('btn-cancel-room').addEventListener('click', () => {
      if (state.ws && state.ws.readyState === 1) sendWS({ t: 'leave' });
      $('panel-room').classList.add('hidden');
      show('screen-lobby');
    });

    // 排行榜
    $('btn-rank-back').addEventListener('click', () => show('screen-lobby'));
    $('btn-rank-refresh').addEventListener('click', loadRank);

    // 个人中心
    $('btn-profile-back').addEventListener('click', () => show('screen-lobby'));
    $('btn-logout').addEventListener('click', () => {
      if (!confirm('确定退出登录？')) return;
      API.clearSession();
      state.user = null;
      if (state.ws) { try { state.ws.close(); } catch (e) {} state.ws = null; state.wsReady = null; }
      show('screen-auth');
      toast('已退出登录');
    });
    $('btn-save-nickname').addEventListener('click', async () => {
      const v = $('nickname-input').value.trim();
      if (!v) return toast('昵称不能为空', 'err');
      try {
        const u = await API.updateNickname(v);
        state.user = u;
        API.saveUser(u);
        renderUser();
        $('profile-name').textContent = u.nickname;
        $('profile-avatar').textContent = u.nickname.slice(0, 1);
        toast('昵称已修改', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });
    $('btn-save-password').addEventListener('click', async () => {
      const oldP = $('old-password').value;
      const newP = $('new-password').value;
      if (!oldP || !newP) return toast('请填写原密码和新密码', 'err');
      try {
        await API.changePassword(oldP, newP);
        $('old-password').value = '';
        $('new-password').value = '';
        toast('密码已修改', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });

    // 登录态失效统一处理
    window.onUnauthorized = () => {
      state.user = null;
      show('screen-auth');
      toast('登录已过期，请重新登录', 'err');
    };
  }

  function initAI() {
    try {
      state.aiWorker = new Worker('/js/ai-worker.js');
      state.aiWorker.onmessage = (e) => {
        const d = e.data || {};
        if (d.move) onAIMove(d.id, d.move);
        else { state.aiThinking = false; renderStatus(); }
      };
      state.aiWorker.onerror = () => { state.aiWorker = null; };
    } catch (e) {
      state.aiWorker = null;
    }
  }

  // ---------------- 启动 ----------------
  async function init() {
    bind();
    initAI();
    loadCaptcha();

    const token = API.getToken();
    if (!token) { show('screen-auth'); return; }
    try {
      state.user = await API.me();
      API.saveUser(state.user);
      enterLobby();
    } catch (e) {
      show('screen-auth');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
