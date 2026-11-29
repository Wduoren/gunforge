/* ============================================================
 * GUNFORGE · 音效（WebAudio 合成，无外部资源）
 * ============================================================ */
var Sound = (function () {
  var ctx = null, master = null, noiseBuf = null, enabled = true;
  var lastAt = {};

  function init() {
    if (ctx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { enabled = false; return; }
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.42;
    master.connect(ctx.destination);
    // 预生成 1 秒白噪声
    var len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  function resume() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function ready() { return enabled && ctx; }

  function throttle(key, ms) {
    var now = performance.now();
    if (lastAt[key] && now - lastAt[key] < ms) return false;
    lastAt[key] = now;
    return true;
  }

  function noise(dur, gain, freq, type, q) {
    if (!ready()) return;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1;
    var f = ctx.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.value = freq || 2000;
    f.Q.value = q || 0.7;
    var g = ctx.createGain();
    var t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function tone(freq, to, dur, gain, type, delay) {
    if (!ready()) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    var t = ctx.currentTime + (delay || 0);
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function shoot(style) {
    if (!ready()) return;
    if (!throttle('shoot', 28)) return;
    switch (style) {
      case 'shotgun':
        noise(0.26, 0.9, 900, 'lowpass', 0.6);
        tone(92, 40, 0.18, 0.5, 'triangle');
        noise(0.1, 0.4, 3200, 'highpass', 1);
        break;
      case 'pistol':
        noise(0.09, 0.55, 1600, 'bandpass', 0.9);
        tone(180, 70, 0.08, 0.32, 'square');
        break;
      case 'smg':
        noise(0.06, 0.42, 2100, 'bandpass', 1.1);
        tone(200, 90, 0.055, 0.18, 'square');
        break;
      case 'dmr':
        noise(0.2, 0.75, 1400, 'lowpass', 0.7);
        tone(120, 48, 0.16, 0.45, 'triangle');
        break;
      case 'rail':
        noise(0.13, 0.5, 2600, 'highpass', 2);
        tone(760, 180, 0.13, 0.3, 'sawtooth');
        tone(150, 55, 0.3, 0.5, 'triangle', 0.02);
        break;
      default:
        noise(0.1, 0.6, 1500, 'lowpass', 0.8);
        tone(140, 60, 0.1, 0.35, 'square');
    }
  }

  function dry() { if (ready()) { tone(2400, 1600, 0.03, 0.1, 'square'); } }
  function spit() {
    if (!ready() || !throttle('spit', 90)) return;
    noise(0.16, 0.3, 620, 'bandpass', 2.4);
    tone(520, 180, 0.14, 0.14, 'sawtooth');
  }
  function hit() { if (ready() && throttle('hit', 30)) { tone(1500, 900, 0.045, 0.18, 'square'); } }
  function headshot() { if (ready()) { tone(1900, 1100, 0.06, 0.2, 'triangle'); tone(2600, 1800, 0.05, 0.12, 'sine', 0.03); } }
  function kill() {
    if (!ready() || !throttle('kill', 60)) return;
    noise(0.24, 0.28, 500, 'lowpass', 1);
    tone(160, 55, 0.22, 0.22, 'sawtooth');
  }
  function hurt() {
    if (!ready()) return;
    noise(0.18, 0.4, 220, 'lowpass', 0.9);
    tone(70, 48, 0.2, 0.3, 'sine');
  }
  function reload() {
    if (!ready()) return;
    tone(900, 700, 0.05, 0.16, 'square');
    tone(650, 480, 0.06, 0.14, 'square', 0.12);
    tone(1200, 900, 0.05, 0.12, 'square', 0.32);
  }
  function wave(high) {
    if (!ready()) return;
    var base = high ? 190 : 150;
    tone(base, base * 1.5, 0.55, 0.16, 'sawtooth');
    tone(base * 0.75, base, 0.7, 0.12, 'triangle', 0.06);
  }
  function boss() {
    if (!ready()) return;
    tone(58, 34, 1.6, 0.45, 'sawtooth');
    tone(87, 42, 1.4, 0.2, 'triangle', 0.1);
    noise(1.3, 0.25, 180, 'lowpass', 0.7);
  }
  function win() {
    if (!ready()) return;
    [0, 0.12, 0.24].forEach(function (d, i) {
      tone([520, 660, 880][i], [660, 880, 1180][i], 0.18, 0.16, 'triangle', d);
    });
  }
  function lose() {
    if (!ready()) return;
    tone(300, 90, 0.9, 0.24, 'sawtooth');
    tone(180, 60, 1.1, 0.18, 'triangle', 0.1);
  }
  function ui() { if (ready() && throttle('ui', 50)) tone(1200, 900, 0.03, 0.06, 'square'); }
  function craft() {
    if (!ready()) return;
    [0, 0.09, 0.18].forEach(function (d, i) {
      tone([700, 950, 1250][i], [900, 1200, 1600][i], 0.12, 0.12, 'triangle', d);
    });
  }
  function advanceday() {
    if (!ready()) return;
    tone(420, 640, 0.35, 0.14, 'sine');
    tone(640, 960, 0.4, 0.1, 'triangle', 0.15);
  }

  return {
    resume: resume,
    shoot: shoot, dry: dry, spit: spit, hit: hit, headshot: headshot, kill: kill, hurt: hurt,
    reload: reload, wave: wave, boss: boss, win: win, lose: lose,
    ui: ui, craft: craft, advanceday: advanceday
  };
})();
