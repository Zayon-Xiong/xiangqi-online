/**
 * 接口层：所有网络请求集中在这里
 * 好处：token 只在这一个文件里读写，401 只处理一次，页面里不再出现 URL 字符串
 */
window.API = (function () {
  const TOKEN_KEY = 'xq_token';
  const USER_KEY = 'xq_user';

  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; }
  }
  function setSession(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
  function saveUser(user) { if (user) localStorage.setItem(USER_KEY, JSON.stringify(user)); }
  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  async function request(path, options) {
    const opt = options || {};
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    let res;
    try {
      res = await fetch('/api' + path, {
        method: opt.method || 'GET',
        headers,
        body: opt.body ? JSON.stringify(opt.body) : undefined,
      });
    } catch (e) {
      throw new Error('网络异常，请检查是否已连接服务器');
    }

    let json;
    try { json = await res.json(); } catch (e) { throw new Error('服务器返回格式异常'); }

    if (json.code === 401) {
      clearSession();
      if (window.onUnauthorized) window.onUnauthorized();
      throw new Error(json.msg || '登录已过期');
    }
    if (json.code !== 200) throw new Error(json.msg || '请求失败');
    return json.data;
  }

  return {
    // 登录注册
    captcha: () => request('/auth/captcha'),
    sendCode: (phone, captchaId, captchaCode) =>
      request('/auth/send-code', { method: 'POST', body: { phone, captchaId, captchaCode } }),
    register: (payload) => request('/auth/register', { method: 'POST', body: payload }),
    login: (phone, password) => request('/auth/login', { method: 'POST', body: { phone, password } }),

    // 用户
    me: () => request('/me'),
    updateNickname: (nickname) => request('/me', { method: 'PATCH', body: { nickname } }),
    changePassword: (oldPassword, newPassword) =>
      request('/me/password', { method: 'POST', body: { oldPassword, newPassword } }),
    myGames: () => request('/me/games?limit=20'),

    // 排行榜
    leaderboard: () => request('/leaderboard?limit=50'),

    // 对局上报
    reportGame: (payload) => request('/games', { method: 'POST', body: payload }),

    // 会话
    getToken, getUser, setSession, saveUser, clearSession,
  };
})();
