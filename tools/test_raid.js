/* ============================================================
 * raid.js 无头冒烟测试
 * 用假的 DOM / Canvas / Engine 跑完整副本流程，
 * 验证波次推进、射击命中、结算回调不会抛错。
 *   node tools/test_raid.js
 * ============================================================ */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

let T = 1000;
let rafCb = null;
const winListeners = {};
const docListeners = {};

function mkClassList() {
  const s = new Set();
  return {
    add() { for (const c of arguments) s.add(c); },
    remove() { for (const c of arguments) s.delete(c); },
    toggle(c, f) { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else if (f) s.add(c); else s.delete(c); },
    contains(c) { return s.has(c); }
  };
}

const gradientStub = { addColorStop() { } };
const ctxStub = new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'canvas') return {};
    return function () { return String(k).indexOf('create') === 0 ? gradientStub : undefined; };
  },
  set(t, k, v) { t[k] = v; return true; }
});

const els = {};
function mkEl(id) {
  const el = {
    id: id,
    style: {},
    classList: mkClassList(),
    children: [],
    textContent: '',
    _html: '',
    addEventListener() { },
    removeEventListener() { },
    appendChild() { },
    remove() { },
    getContext() { return ctxStub; },
    requestPointerLock() { return Promise.resolve(); },
    querySelector() { return mkEl('sub'); },
    querySelectorAll() { return [mkEl('c0'), mkEl('c1'), mkEl('c2'), mkEl('c3')]; },
    closest() { return null; }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._html; },
    set(v) { el._html = v; }
  });
  el.parentElement = { classList: mkClassList() };
  return el;
}

global.window = {
  innerWidth: 1440,
  innerHeight: 900,
  devicePixelRatio: 1,
  addEventListener(k, f) { (winListeners[k] = winListeners[k] || []).push(f); },
  removeEventListener(k, f) {
    const a = winListeners[k] || [];
    const i = a.indexOf(f); if (i >= 0) a.splice(i, 1);
  }
};

global.document = {
  pointerLockElement: null,
  getElementById(id) { return (els[id] = els[id] || mkEl(id)); },
  querySelector() { return mkEl('hud-ammo'); },
  addEventListener(k, f) { (docListeners[k] = docListeners[k] || []).push(f); },
  removeEventListener() { },
  exitPointerLock() { },
  createElement() { return mkEl('div'); },
  body: mkEl('body')
};

global.performance = { now: () => T };
global.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
global.cancelAnimationFrame = () => { rafCb = null; };
global.setTimeout = () => 0;
global.clearTimeout = () => { };

global.Sound = {
  resume() { }, shoot() { }, dry() { }, spit() { }, hit() { }, headshot() { }, kill() { },
  hurt() { }, reload() { }, wave() { }, boss() { }, win() { }, lose() { },
  ui() { }, craft() { }, advanceday() { }
};

function castDistance(map, mw, mh, x, y, ang, max) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  for (let d = 0; d < max; d += 0.04) {
    const mx = Math.floor(x + dx * d), my = Math.floor(y + dy * d);
    if (mx < 0 || my < 0 || mx >= mw || my >= mh) return d;
    if (map[my * mw + mx]) return d;
  }
  return max;
}

global.Engine = {
  Raycaster: function () { this.render = function () { }; this.resize = function () { }; },
  buildTheme: () => ({}),
  buildEnemy: () => ({ frames: [{}, {}, {}, {}], flash: [{}, {}, {}, {}], aspect: 0.75, w: 96, h: 128 }),
  buildGunArt: () => ({ canvas: {}, muzzle: { x: 0, y: 0 }, w: 640, h: 430 }),
  heightOf: { crawler: 1.0, trooper: 1.45, rusher: 1.2, boss: 2.8, swarm: 0.75, brute: 1.7, spitter: 1.3, warden: 2.2 },
  castDistance: castDistance,
  lineOfSight: () => true
};

const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js', 'data.js'), 'utf8'), { filename: 'data.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js', 'logic.js'), 'utf8'), { filename: 'logic.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js', 'raid.js'), 'utf8'), { filename: 'raid.js' });

function dispatch(name, ev) {
  (winListeners[name] || []).forEach(f => f(ev));
  (docListeners[name] || []).forEach(f => f(ev));
}

let failures = 0;
function ok(cond, label, extra) {
  if (cond) { console.log('  \u2713 ' + label); }
  else { failures++; console.log('  \u2717 ' + label + (extra ? '  \u2192 ' + extra : '')); }
}

function runRaid(dungeonId, gun, maxSec, pitch) {
  let summary = null;
  let frames = 0;
  let movingKey = false;
  function setMove(on) {
    if (on === movingKey) return;
    movingKey = on;
    dispatch(on ? 'keydown' : 'keyup', { code: 'KeyW', preventDefault() { } });
  }
  Raid.start(dungeonId, gun, (res) => { summary = res; });
  dispatch('mousedown', { button: 0, preventDefault() { } });

  const limit = Math.ceil(maxSec * 60);
  while (!summary && frames < limit) {
    const st = Raid._state();
    if (!st) break;
    // 自动瞄准最近敌人
    let best = null, bd = 1e9;
    for (const e of st.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - st.player.x, e.y - st.player.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) st.player.angle = Math.atan2(best.y - st.player.y, best.x - st.player.x);
    // 模拟玩家的走位：离得远就往前压（同时会放大散布、更容易绕开卡墙的敌人）
    setMove(!!best && bd > 7);
    if (pitch) st.player.pitch = pitch;
    st.player.hp = 99999; // 只验证流程，不验证生存
    T += 1000 / 60;
    const cb = rafCb; rafCb = null;
    if (cb) cb(T);
    frames++;
  }
  setMove(false);
  return { summary, frames };
}

console.log('[副本流程]');
{
  const save = GameLogic.newSave();
  const gun = GameLogic.resolveGun({ uid: 't1', id: 'anvil', optic: 'reddot', stab: 'brake' });
  save.materials = save.materials;
  const t0 = Date.now();
  const r = runRaid('d1', gun, 240);
  ok(!!r.summary, 'd1 能跑到结算', r.summary ? '' : '超时，frames=' + r.frames);
  if (r.summary) {
    ok(r.summary.success === true, 'd1 通关');
    ok(r.summary.dungeonId === 'd1', '副本 id 正确');
    ok(r.summary.kills >= 45, '击杀数 >= 45（波次 12+15+18）', 'kills=' + r.summary.kills);
    const dur = r.summary.time;
    ok(dur > 25 && dur < 240, '时长在 25~240 秒之间', 'time=' + dur.toFixed(1) + 's');
    console.log('    · 模拟用时 ' + dur.toFixed(1) + 's，frames=' + r.frames + '，cpu=' + (Date.now() - t0) + 'ms');
  }
  Raid.close();
}

console.log('[Boss 周本]');
{
  const gun = GameLogic.resolveGun({ uid: 't2', id: 'obsidian', optic: 'prism4', stab: 'buffer' });
  const r = runRaid('boss', gun, 420);
  ok(!!r.summary, 'boss 能跑到结算', r.summary ? '' : '超时，frames=' + r.frames);
  if (r.summary) {
    ok(r.summary.success === true, 'boss 通关');
    console.log('    · 模拟用时 ' + r.summary.time.toFixed(1) + 's，击杀 ' + r.summary.kills);
  }
  Raid.close();
}

console.log('[高难副本：新敌人]');
{
  // d5 混合了酸囊（远程）与重装蛮兵（高血高防），验证远程 AI 不会把流程拖死
  const gun = GameLogic.resolveGun({ uid: 't5', id: 'obsidian', optic: 'prism4', stab: 'gyro' });
  const r = runRaid('d5', gun, 1200);
  ok(!!r.summary, 'd5 能跑到结算', r.summary ? '' : '超时，frames=' + r.frames);
  if (r.summary) {
    ok(r.summary.success === true, 'd5 通关');
    console.log('    · 模拟用时 ' + r.summary.time.toFixed(1) + 's，击杀 ' + r.summary.kills);
  }
  Raid.close();
}

console.log('[爆头判定]');
{
  ok(Math.abs(Raid._aimHeight(0, 10) - 0.5) < 1e-9, '平视时准星落在 0.5 身高处');
  ok(Math.abs(Raid._aimHeight(0.2, 5) - 1.4) < 1e-9, '抬 0.2 弧度、5 格处指向 1.4 身高');
  // 抬高准星（俯仰 0.06）后，中距离命中点会落进头部区间，应该打出爆头
  const gun = GameLogic.resolveGun({ uid: 't3', id: 'anvil', optic: 'reddot', stab: 'brake' });
  const r = runRaid('d1', gun, 300, 0.06);
  ok(!!r.summary, '抬高准星也能结算', r.summary ? '' : '超时，frames=' + r.frames);
  if (r.summary) {
    ok(r.summary.headshots > 0, '抬高准星打出爆头', 'headshots=' + r.summary.headshots);
    console.log('    · 爆头 ' + r.summary.headshots + ' 次，模拟用时 ' + r.summary.time.toFixed(1) + 's');
  }
  Raid.close();
}

console.log('[副本词缀]');
{
  const gun = GameLogic.resolveGun({ uid: 't8', id: 'anvil', optic: null, stab: null });
  // 强制「疾行」：敌人移速 +25%、同屏上限不变
  Raid.start('d1', gun, () => { }, {
    talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 },
    affixObj: DATA.affixMap.swift
  });
  let st = Raid._state();
  ok(st && st.affix && st.affix.id === 'swift', '词缀传进副本', st && st.affix && st.affix.id);
  const base = DATA.enemies.crawler.speed;
  const e0 = st.enemies[0];
  ok(!e0 || e0.speed > base * 1.1, '疾行让敌人更快', e0 && e0.speed);
  Raid.close();

  // 强制「汹涌」：同屏上限 +2
  Raid.start('d3', gun, () => { }, {
    talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 },
    affixObj: DATA.affixMap.swarm
  });
  st = Raid._state();
  ok(st.maxAlive === DATA.dungeonMap.d3.maxAlive + 2, '汹涌抬高同屏上限', st.maxAlive);
  Raid.close();

  // 强制「装甲」：敌人防御 +14
  Raid.start('d3', gun, () => { }, {
    talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 },
    affixObj: DATA.affixMap.armored
  });
  st = Raid._state();
  const crawlerBase = DATA.enemies.crawler.def;
  const e1 = st.enemies[0];
  ok(!e1 || e1.def >= crawlerBase + 14, '装甲抬高防御', e1 && e1.def);
  Raid.close();
}

console.log('[护甲：减伤 / 抗控 / 鞋子]');
{
  const gun = GameLogic.resolveGun({ uid: 't7', id: 'anvil', optic: 'reddot', stab: 'brake' });
  Raid.start('d2', gun, () => { }, {
    talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 },
    armor: { dr: 0.5, ctrl: 0.6, spd: 0.1 }
  });
  const st = Raid._state();
  ok(st && st.armor && Math.abs(st.armor.dr - 0.5) < 1e-9, '护甲减伤传进副本', st && st.armor && st.armor.dr);
  ok(st && Math.abs(st.armor.ctrl - 0.6) < 1e-9, '护甲抗控传进副本');
  ok(st && Math.abs(st.armor.spd - 0.1) < 1e-9, '鞋子移速传进副本');
  ok(st && st.talent.speedMul > 1.09, '鞋子加成叠到移动速度上', st && st.talent.speedMul);
  // 减伤直接看数值：hp 变化应该只有一半
  st.player.hp = 100;
  const raw = 40;
  const before = st.player.hp;
  st.player.hp = before;
  // 通过内部接口触发一次受击（如果没暴露就跳过数值断言）
  if (typeof Raid._hurt === 'function') {
    Raid._hurt(raw);
    ok(Math.abs((before - st.player.hp) - raw * 0.5) <= 1, '50% 减伤后只掉一半血', (before - st.player.hp));
  }
  // 上限钳制
  Raid.start('d2', gun, () => { }, { armor: { dr: 5, ctrl: 5, spd: 5 } });
  const st2 = Raid._state();
  ok(st2.armor.dr === 0.6 && st2.armor.ctrl === 0.75 && st2.armor.spd === 0.3, '护甲数值有上限钳制');
}

console.log('[地形与跳跃]');
{
  const gun = GameLogic.resolveGun({ uid: 't6', id: 'anvil', optic: 'reddot', stab: 'brake' });
  Raid.start('d3', gun, () => { }, { talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 } });
  const st = Raid._state();
  ok(st && st.heights && st.heights.length === st.mapW * st.mapH, '副本带地形高度图');
  // v0.8：高低差已移除，整张图是平的
  let hmax = 0, hmin = 0;
  if (st && st.heights) { for (const h of st.heights) { if (h > hmax) hmax = h; if (h < hmin) hmin = h; } }
  ok(hmax === 0 && hmin === 0, '地形是平的（没有高低差）', hmax + '/' + hmin);
  ok(Math.abs(Raid._groundAt(5, 5) || 0) < 1e-6, '地面高度取样恒为 0');
  const z0 = st.player.z;
  // 按空格起跳：几帧之后应该离地
  dispatch('keydown', { code: 'Space', preventDefault() { } });
  dispatch('keyup', { code: 'Space', preventDefault() { } });
  let air = 0;
  for (let i = 0; i < 20 && rafCb; i++) {
    T += 1000 / 60; const cb = rafCb; rafCb = null; if (cb) cb(T);
    if (!st.player.grounded) air++;
  }
  ok(air > 0, '按空格能起跳（离地帧 > 0）', 'air=' + air);
  ok(st.player.vz !== 0 || !st.player.grounded || st.player.z > z0 + 0.05, '跳起后 Z 有变化',
    'z=' + st.player.z.toFixed(2) + ' vz=' + st.player.vz.toFixed(2));
  Raid.close();
}

console.log('[天赋与精英技能]');
{
  // 天赋：传进去的 maxHp / 移速 / 回血要真的生效
  const gun = GameLogic.resolveGun({ uid: 't4', id: 'anvil', optic: 'reddot', stab: 'brake' });
  Raid.start('d2', gun, () => { }, { talent: { lvl: 8, maxHp: 150, speedMul: 1.06, regen: 0.4 } });
  let st = Raid._state();
  ok(st && st.talent.maxHp === 150, '天赋最大生命传入副本', st && st.talent.maxHp);
  ok(st && Math.abs(st.player.hp - 150) < 1e-6, '开局血量按天赋给满', st && st.player.hp);
  st.player.hp = 100;
  for (let i = 0; i < 60 && rafCb; i++) { T += 1000 / 60; const cb = rafCb; rafCb = null; if (cb) cb(T); }
  ok(st.player.hp > 100, '天赋回血在副本里生效', st.player.hp.toFixed(2));

  // 精英技能：等第一波刷出来，随便挑一个敌人手动按精英处理（真实刷怪是 18% 概率）
  st.telegraphs = [];
  let wait = 0;
  while (wait < 900 && !st.enemies.some(e => !e.dead)) {
    T += 1000 / 60; const cb0 = rafCb; rafCb = null; if (cb0) cb0(T);
    wait++;
  }
  let target = null;
  for (const e of st.enemies) if (!e.dead) { target = e; break; }
  ok(!!target, '副本里刷出了敌人');
  if (target) {
    target.elite = true;
    const sk = DATA.skills[DATA.elite.skills[0]];
    target.skills = [{ id: sk.id, name: sk.name, kind: sk.kind, cd: sk.cd, t: 0 }];
    target.x = st.player.x + 3;
    target.y = st.player.y;
    st.player.hp = 99999;
    ok(!!sk, '精英技能取自技能表', sk && sk.name);
    let sawCast = false, sawTg = false;
    for (let i = 0; i < 300; i++) {
      if (target.casting) sawCast = true;
      if (st.telegraphs.length) sawTg = true;
      T += 1000 / 60; const cb = rafCb; rafCb = null; if (cb) cb(T);
      if (sawCast && sawTg) break;
    }
    ok(sawCast, '技能进入起手（前摇）');
    ok(sawTg, '起手时写入地面预警圈');
  }
  ok(DATA.skills && Object.keys(DATA.skills).length >= 5, '技能表至少 5 个', Object.keys(DATA.skills || {}).length);

  // 站进危险区：屏幕警示（st.alarm）要亮起来
  st.telegraphs = [];
  st.telegraphs.push({ x: st.player.x, y: st.player.y, r: 3, t: 0.2, dur: 1.6, color: '#ff5d48', kind: 'ranged' });
  T += 1000 / 60; { const cb = rafCb; rafCb = null; if (cb) cb(T); }
  ok(st.alarm > 0.5, '站在危险区里会触发屏幕警示', st.alarm && st.alarm.toFixed(2));
  st.telegraphs = [];
  T += 1000 / 60; { const cb = rafCb; rafCb = null; if (cb) cb(T); }
  ok(st.alarm === 0, '离开危险区后警示消失', st.alarm);

  // 施法时间：所有技能的前摇都拉长到 1.3 秒以上，够玩家走出去
  const charges = Object.keys(DATA.skills).map(k => DATA.skills[k].charge || 0);
  ok(charges.every(c => c >= 1.3), '所有技能前摇 ≥ 1.3 秒', charges.map(c => c.toFixed(2)).join('/'));
  const mul = DATA.elite.chanceMulByTier || [];
  ok(mul.length >= 6 && mul[1] < mul[5], '低档副本精英出现率更低', JSON.stringify(mul));
  ok(DATA.elite.chance > 0 && DATA.elite.hpMul > 1, '精英配置存在');
  ok(DATA.elite.cdMul > 1, '精英技能冷却有倍率', DATA.elite.cdMul);
  ok(DATA.elite.controlOnlyTier >= 1, '低等级副本精英只放控制技', DATA.elite.controlOnlyTier);
  const ctl = DATA.elite.controlSkills || [];
  ok(ctl.length >= 3 && ctl.every(id => DATA.skills[id] && DATA.skills[id].kind === 'control'),
    '控制技池里全是控制型技能', ctl.join('/'));
  ok(st.telegraphs.length >= 0, '预警圈数据结构存在');
  Raid.close();
}

console.log('');
console.log('[枪械特性]');
{
  const pm = Raid._perkMultiplier;
  ok(pm(DATA.gunMap.jaws.perk, { since: 0.3 }) > 1.3, '重锤节奏：连续两发有加成');
  ok(pm(DATA.gunMap.jaws.perk, { since: 2.5 }) === 1, '重锤节奏：隔太久没加成');
  ok(pm(DATA.gunMap.bonebreak.perk, { dist: 3 }) > 1.4, '贴脸：近距离加成');
  ok(pm(DATA.gunMap.bonebreak.perk, { dist: 9 }) === 1, '贴脸：远距离不加成');
  ok(pm(DATA.gunMap.anvil.perk, { stack: 4 }) > 1.15, '压制：按叠层加成');
  ok(pm(DATA.gunMap.anvil.perk, { stack: 1 }) === 1, '压制：第一发不加成');
  ok(pm(DATA.gunMap.obsidian.perk, { since: 3 }) > 1.7, '蓄能：间隔足够长时爆发');
  ok(pm(DATA.gunMap.judge.perk, { mark: 5 }) > 1.15, '标记：按累计命中加成');
  ok(pm(null, {}) === 1, '没有特性时倍率为 1');
  ok(DATA.gunMap.thunder.perk.kind === 'pen' && DATA.gunMap.longspike.perk.value > 2.5,
    '深膛/开瓢参数正确');
  Raid.close();
}

console.log('');
console.log('[熟练度 / 击杀反馈]');
{
  const msv = GameLogic.newSave();
  msv.guns[0] = { uid: 'm1', id: 'anvil', q: 'std', optic: null, stab: null, muzzle: null };
  const mgun = GameLogic.resolveGun(msv.guns[0]);
  Raid.start('d1', [mgun], () => { }, {
    talent: { lvl: 1, maxHp: 120, speedMul: 1, regen: 0 },
    armor: { dr: 0, ctrl: 0, spd: 0 },
    mastery: { anvil: 3 },
    affixObj: { id: 'calm', name: '平稳', kind: 'none', dropMul: 1.15, xpMul: 1 }
  });
  const st = Raid._state();
  ok(st.mastery.anvil === 3, '熟练度等级传进了副本');
  ok(st.killsByGun && typeof st.killsByGun === 'object', '副本里有按枪统计的击杀表');
  ok(st.killMarkT === 0 && st.streak === 0, '击杀提示初始为静止');
  // 手动制造一次击杀，看统计与连杀是否走动
  const e0 = { type: 'crawler', x: st.player.x + 1, y: st.player.y, z: 0, hp: 5, maxHp: 55, dead: false, radius: 0.42, height: 1, elite: false, def: 0, fade: 1 };
  st.enemies.push(e0);
  Raid._applyDamage(e0, 999, 1, false);
  ok(st.killsByGun.anvil === 1, '击杀计入当前枪', JSON.stringify(st.killsByGun));
  ok(st.killMarkT > 0 && st.streak === 1, '触发击杀提示与连杀');
  Raid.close();
}

if (failures) { console.log('失败 ' + failures + ' 项'); process.exit(1); }console.log('全部通过');
