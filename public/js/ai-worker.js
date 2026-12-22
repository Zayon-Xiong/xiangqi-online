/* AI 放在 Worker 里算，避免搜索时卡住界面 */
importScripts('/js/engine.js');

self.onmessage = function (e) {
  const data = e.data || {};
  try {
    const move = Xiangqi.think(data.board, data.side, data.level);
    self.postMessage({ id: data.id, move });
  } catch (err) {
    self.postMessage({ id: data.id, move: null, error: String(err && err.message) });
  }
};
