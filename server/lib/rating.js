'use strict';

/**
 * 积分（Elo）与战绩计算
 *
 * - 联机对局：标准 Elo，K = 24，双方都有分差，赢强手加分多
 * - 人机对弈：固定分，胜 +N / 和 0 / 负 -N*0.6；难度越高奖励越多
 * - 同屏双人：不计分（同一台设备两人下，无法确认身份，避免刷分）
 */

const K = 24;
const INIT_SCORE = 1200;
const FLOOR_SCORE = 800; // 最低分，防止一直输到负数打击积极性

function expected(a, b) {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

/** 联机对局：返回 { red: 新分, black: 新分 } */
function eloPair(redScore, blackScore, result) {
  const er = expected(redScore, blackScore);
  const eb = 1 - er;
  let sr = 0.5, sb = 0.5;
  if (result === 'red') { sr = 1; sb = 0; }
  if (result === 'black') { sr = 0; sb = 1; }
  const nr = Math.round(redScore + K * (sr - er));
  const nb = Math.round(blackScore + K * (sb - eb));
  return { red: Math.max(FLOOR_SCORE, nr), black: Math.max(FLOOR_SCORE, nb) };
}

/** 人机对局：返回分数变化量 */
function aiDelta(outcome, aiLevel) {
  const bonus = [0, 6, 10, 16][Number(aiLevel) || 2];
  if (outcome === 'win') return bonus;
  if (outcome === 'draw') return 0;
  return -Math.round(bonus * 0.6);
}

/** 根据胜负计算连胜与最高连胜 */
function nextStreak(streak, best, outcome) {
  if (outcome === 'win') {
    const s = streak + 1;
    return { streak: s, best_streak: Math.max(best, s) };
  }
  if (outcome === 'loss') return { streak: 0, best_streak: best };
  return { streak, best_streak: best }; // 平局保持
}

module.exports = { K, INIT_SCORE, FLOOR_SCORE, eloPair, aiDelta, nextStreak };
