/* ============================================================
 * engine.js 无头冒烟测试
 * 用记录型 Canvas 2D 桩把渲染代码跑一遍，抓运行时错误（未定义变量 / 拼写错误 / 空引用）。
 *   node tools/test_engine.js
 * ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
let calls = 0;

function mkGradient() {
  return { addColorStop() { } };
}

function mkCtx(canvas) {
  const store = { canvas: canvas };
  const target = {
    canvas: canvas,
    gradient: null,
    createLinearGradient() { calls++; return mkGradient(); },
    createRadialGradient() { calls++; return mkGradient(); },
    createPattern() { calls++; return {}; },
    getImageData(x, y, w, h) {
      calls++;
      const n = Math.max(1, Math.floor(w * h * 4));
      return { data: new Uint8ClampedArray(n), width: w, height: h };
    },
    createImageData(w, h) {
      const n = Math.max(1, Math.floor(w * h * 4));
      return { data: new Uint8ClampedArray(n), width: w, height: h };
    },
    putImageData() { calls++; },
    drawImage() { calls++; },
    measureText(t) { calls++; return { width: String(t || '').length * 6 }; },
    fillText() { calls++; },
    strokeText() { calls++; }
  };
  // 抓 NaN / Infinity 坐标：真实浏览器里 NaN 会静默不画 → 黑屏，这里直接报错
  function guard(name, minArgs) {
    return function () {
      calls++;
      for (let i = 0; i < arguments.length; i++) {
        const v = arguments[i];
        if (typeof v === 'number' && !isFinite(v)) {
          throw new Error(name + ' 第 ' + (i + 1) + ' 个参数不是有限数：' + v);
        }
      }
    };
  }
  ['fillRect', 'strokeRect', 'clearRect', 'rect', 'drawImage', 'moveTo', 'lineTo',
    'arc', 'ellipse', 'fillText', 'strokeText', 'translate', 'rotate', 'scale',
    'setTransform', 'transform', 'quadraticCurveTo', 'bezierCurveTo'].forEach(k => {
      target[k] = guard(k);
    });
  ['fill', 'stroke', 'beginPath', 'closePath', 'save', 'restore', 'clip',
    'setLineDash', 'putImageData'].forEach(k => {
    if (!target[k]) target[k] = function () { calls++; };
  });
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === Symbol.toPrimitive) return undefined;
      return function () { calls++; return undefined; };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

function mkCanvas() {
  const c = { width: 300, height: 150, style: {}, _ctx: null };
  c.getContext = () => (c._ctx = c._ctx || mkCtx(c));
  c.toDataURL = () => 'data:,';
  return c;
}

global.document = {
  createElement(tag) { return tag === 'canvas' ? mkCanvas() : { style: {}, appendChild() { } }; },
  getElementById() { return mkCanvas(); },
  addEventListener() { }
};
global.window = { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1, addEventListener() { } };
global.performance = { now: () => 1000 };

vm.runInThisContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), { filename: 'data.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/engine.js'), 'utf8'), { filename: 'engine.js' });

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + (extra !== undefined ? '  → ' + extra : '')); }
}
function section(t) { console.log('\n[' + t + ']'); }
function tryIt(label, fn) {
  try { fn(); ok(true, label); }
  catch (e) { ok(false, label, e && (e.stack || e.message)); }
}

section('贴图 / 精灵');
DATA.dungeons.forEach(d => {
  tryIt('墙面贴图 ' + d.name, () => { Engine.buildTheme(d.theme); Engine.buildTheme(d.theme); });
});
Object.keys(DATA.enemies).forEach(t => {
  tryIt('敌人精灵 ' + DATA.enemies[t].name, () => {
    const s = Engine.buildEnemy(t);
    if (!s || !s.frames || s.frames.length < 2) throw new Error('帧数不足');
    if (!s.flash || s.flash.length !== s.frames.length) throw new Error('闪白帧数量不一致');
    if (!(s.aspect > 0) || !(s.w > 0) || !(s.h > 0)) throw new Error('尺寸非法');
  });
});
const one = Engine.buildEnemy('trooper');
ok(one === Engine.buildEnemy('trooper'), '敌人精灵有缓存');

section('枪械模型');
DATA.guns.forEach(g => {
  tryIt('枪械模型 ' + g.name, () => {
    const art = Engine.buildGunArt(g, null, null);
    if (!art || !art.canvas || !art.muzzle) throw new Error('返回结构不对');
  });
});
const g0 = DATA.gunMap.anvil;
tryIt('换瞄具模型不报错', () => { Engine.buildGunArt(g0, 'reddot', null); Engine.buildGunArt(g0, 'prism4', 'brake'); });
ok(Engine.buildGunArt(g0, 'reddot', 'brake').canvas === Engine.buildGunArt(g0, 'reddot', 'brake').canvas, '同一配置有缓存');

section('渲染一帧');
const canvas = mkCanvas();
const rc = new Engine.Raycaster(canvas);
const map = new Uint8Array(30 * 24);
for (let x = 0; x < 30; x++) { map[x] = 1; map[(23) * 30 + x] = 1; }
for (let y = 0; y < 24; y++) { map[y * 30] = 1; map[y * 30 + 29] = 1; }
for (let i = 0; i < 20; i++) map[5 * 30 + 8 + i % 6] = 1;

function frame(over) {
  const scene = Object.assign({
    player: { x: 6.5, y: 6.5, angle: 0.35, pitch: 0 },
    map, mapW: 30, mapH: 24,
    theme: DATA.dungeonMap.d1.theme,
    fov: 78,
    ads: false, adsOptic: null,
    shake: { x: 0, y: 0 },
    particles: [{ x: 7, y: 6.4, z: .5, life: .8, maxLife: .8, color: '#f00', size: .1, vx: .1, vy: .1, vz: .1 }],
    dmgTexts: [{ x: 7.2, y: 6.6, h: 1.1, text: 26, life: .5, maxLife: .75, color: '#ffd27a', size: .42 }],
    enemies: [
      { type: 'crawler', x: 7.5, y: 6.5, height: 1, fade: 1, flash: 0, frame: 0, sprite: Engine.buildEnemy('crawler'), distToCam: 1, dead: false },
      { type: 'trooper', x: 9.2, y: 7.4, height: 1.45, fade: 1, flash: .5, frame: 1, sprite: Engine.buildEnemy('trooper'), distToCam: 3, dead: false },
      { type: 'boss', x: 12.5, y: 8.5, height: 2.8, fade: 1, flash: 0, frame: 0, sprite: Engine.buildEnemy('boss'), distToCam: 8, dead: false }
    ],
    weapon: { art: Engine.buildGunArt(g0, 'reddot', 'brake'), ads: false, recoilY: 12, reloadDip: 20, swayX: 4, bobY: 3, tilt: .02, flashT: .6 }
  }, over || {});
  rc.render(scene);
}

tryIt('基础一帧', () => frame());
tryIt('开镜一帧（红点）', () => frame({ ads: true, adsOptic: 'reddot', weapon: Object.assign({}, { art: Engine.buildGunArt(g0, 'reddot', 'brake'), ads: true, recoilY: 0, reloadDip: 0, swayX: 0, bobY: 0, tilt: 0, flashT: 0 }) }));
tryIt('开镜一帧（4 倍棱镜）', () => frame({ ads: true, adsOptic: 'prism4' }));
tryIt('空场景（无敌人无粒子）', () => frame({ enemies: [], particles: [], dmgTexts: [] }));
tryIt('贴脸敌人', () => frame({ enemies: [{ type: 'boss', x: 6.7, y: 6.5, height: 2.8, fade: 1, flash: 1, frame: 0, sprite: Engine.buildEnemy('boss'), distToCam: .5, dead: false }] }));
tryIt('酸液弹渲染', () => frame({ shots: [{ x0: 6.5, y0: 6.6, x1: 8.4, y1: 7.2, t: 0.35, dur: 0.8, h: 0.9, dmg: 15, color: '#b6ff6a' }] }));
tryIt('站在危险区里的警示光环', () => frame({ alarm: 0.9, telegraphs: [{ x: 7.6, y: 6.9, r: 3, t: 0.4, dur: 1.6, color: '#ff5d48', kind: 'ranged' }] }));
tryIt('新敌人同屏（蚀虫/蛮兵/酸囊）', () => frame({
  enemies: [
    { type: 'swarm', x: 7.2, y: 6.9, height: 0.75, fade: 1, flash: 0, frame: 2, sprite: Engine.buildEnemy('swarm'), distToCam: 2, dead: false },
    { type: 'brute', x: 8.6, y: 7.1, height: 1.7, fade: 1, flash: 0, frame: 1, sprite: Engine.buildEnemy('brute'), distToCam: 4, dead: false },
    { type: 'spitter', x: 10.2, y: 6.4, height: 1.3, fade: 1, flash: .3, frame: 3, sprite: Engine.buildEnemy('spitter'), distToCam: 6, dead: false }
  ]
}));
tryIt('精英与 BOSS 血条', () => frame({
  enemies: [
    { type: 'crawler', x: 7.6, y: 6.5, height: 1, fade: 1, flash: 0, frame: 0, sprite: Engine.buildEnemy('crawler'), distToCam: 1, dead: false, elite: true, name: '精英 · 爬行体', hp: 60, maxHp: 104, skills: [{ id: 'charge', name: '蛮冲', kind: 'control', cd: 9, t: 4 }] },
    { type: 'boss', x: 12.5, y: 8.5, height: 2.8, fade: 1, flash: 0, frame: 0, sprite: Engine.buildEnemy('boss'), distToCam: 8, dead: false, hp: 1200, maxHp: 2400, skills: [{ id: 'nova', name: '熔核喷发', kind: 'ranged', cd: 8.5, t: 2, casting: true }] }
  ]
}));
tryIt('技能预警圈', () => frame({
  enemies: [],
  telegraphs: [
    { x: 7.4, y: 7.2, r: 2.4, t: 0.4, dur: 1.2, color: '#ff7a3d' },
    { x: 9.1, y: 6.8, r: 4.6, t: 1.0, dur: 1.2, color: '#8ad6ff' }
  ]
}));
ok(calls > 500, '确实画了很多东西（draw 调用数 ' + calls + '）');

section('工具函数');
tryIt('castDistance / lineOfSight', () => {
  const d = Engine.castDistance(map, 30, 24, 6.5, 6.5, 0, 40);
  if (!(d > 0)) throw new Error('castDistance 返回 ' + d);
  Engine.lineOfSight(map, 30, 24, 6.5, 6.5, 6.5, 6.5);
  Engine.lineOfSight(map, 30, 24, 6.5, 6.5, 12.5, 12.5);
});

section('首页插图');
['combat', 'forge', 'assemble'].forEach((kind) => {
  tryIt('zoneArt(' + kind + ')', () => {
    const c = Engine.zoneArt(kind);
    if (!c || !c.width || !c.height) throw new Error('没拿到画布');
    if (c.width !== 520 || c.height !== 320) throw new Error('尺寸不对 ' + c.width + 'x' + c.height);
    if (Engine.zoneArt(kind) !== c) throw new Error('没有缓存');
  });
});
tryIt('三种板块插图内容不同', () => {
  const a = Engine.zoneArt('combat'), b = Engine.zoneArt('forge'), d = Engine.zoneArt('assemble');
  if (a === b || b === d || a === d) throw new Error('三张图是同一个对象');
});

console.log('');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail ? 1 : 0);
