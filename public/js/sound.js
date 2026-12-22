/**
 * 落子音效：不依赖任何音频文件，用 Web Audio 实时合成「木头棋子拍在木棋盘上」的声音。
 * 原理：一段极短的噪声（模拟撞击的"啪"） + 一个快速衰减的低频正弦（模拟木头的共振体）。
 * 对外只暴露 Sound.move() / Sound.capture() / Sound.check() / Sound.isOn() / Sound.toggle()
 */
(function (root) {
  'use strict';

  var ctx = null;
  var off = false;
  try { off = localStorage.getItem('xq_sound') === 'off'; } catch (e) { off = false; }

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    return ctx;
  }

  /** 合成一次敲击：freq 噪声中心频率，tone 木质基频，dur 时长，gain 音量 */
  function knock(o) {
    if (off) return;
    var ac = ensureCtx();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();

    var t0 = ac.currentTime + 0.001;
    var dur = o.dur || 0.14;
    var gain = o.gain == null ? 0.5 : o.gain;

    // 1) 撞击噪声：白噪声 + 快速衰减包络
    var len = Math.max(1, Math.floor(ac.sampleRate * dur));
    var buf = ac.createBuffer(1, len, ac.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      var p = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - p, 3.4);
    }
    var noise = ac.createBufferSource();
    noise.buffer = buf;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = o.freq || 1900;
    bp.Q.value = 1.2;
    var gN = ac.createGain();
    gN.gain.value = gain;
    noise.connect(bp);
    bp.connect(gN);
    gN.connect(ac.destination);
    noise.start(t0);

    // 2) 木料共振：快速下滑的正弦，制造"闷"的尾音
    var osc = ac.createOscillator();
    osc.type = 'triangle';
    var f0 = o.tone || 330;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.5, t0 + dur);
    var gO = ac.createGain();
    gO.gain.setValueAtTime(0.0001, t0);
    gO.gain.exponentialRampToValueAtTime(gain * 0.55, t0 + 0.005);
    gO.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gO);
    gO.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  var Sound = {
    /** 普通落子：清脆的"啪" */
    move: function () {
      knock({ freq: 2100, tone: 350, dur: 0.12, gain: 0.40 });
    },
    /** 吃子：更沉、更长，带一点木头撞击感 */
    capture: function () {
      knock({ freq: 1150, tone: 235, dur: 0.24, gain: 0.52 });
    },
    /** 将军：两声急促的高音提示 */
    check: function () {
      knock({ freq: 2600, tone: 640, dur: 0.09, gain: 0.34 });
      setTimeout(function () { knock({ freq: 2600, tone: 860, dur: 0.09, gain: 0.30 }); }, 130);
    },
    /** 胜负终局：一记重击 + 一声余音 */
    over: function () {
      knock({ freq: 900, tone: 200, dur: 0.34, gain: 0.55 });
      setTimeout(function () { knock({ freq: 1300, tone: 300, dur: 0.22, gain: 0.35 }); }, 200);
    },
    isOn: function () { return !off; },
    /** 切换开关，返回切换后的状态（true = 开） */
    toggle: function () {
      off = !off;
      try { localStorage.setItem('xq_sound', off ? 'off' : 'on'); } catch (e) {}
      return !off;
    },
  };

  root.Sound = Sound;
})(window);
