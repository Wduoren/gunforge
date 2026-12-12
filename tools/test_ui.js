/* ============================================================
 * ui.js 无头冒烟测试
 * 用假 DOM 跑一遍：启动 -> 制造 -> 组装 -> 装备 -> 改装 -> 拆解 -> 进本 -> 结算
 *   node tools/test_ui.js
 * ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');

/* ---------------- 假 DOM ---------------- */
function mkClassList() {
  const s = new Set();
  return {
    add() { for (const c of arguments) s.add(c); },
    remove() { for (const c of arguments) s.delete(c); },
    toggle(c, f) { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else if (f) s.add(c); else s.delete(c); },
    contains(c) { return s.has(c); },
    toString() { return Array.from(s).join(' '); }
  };
}

function mkEl(tag) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    id: '',
    className: '',
    style: {},
    attrs: {},
    children: [],
    textContent: '',
    _html: '',
    listeners: {},
    classList: mkClassList(),
    addEventListener(k, f) { (el.listeners[k] = el.listeners[k] || []).push(f); },
    removeEventListener() { },
    appendChild(c) { el.children.push(c); return c; },
    remove() {
      const p = el.parentElement;
      if (p && p.children) { const i = p.children.indexOf(el); if (i >= 0) p.children.splice(i, 1); }
    },
    setAttribute(k, v) { el.attrs[k] = String(v); },
    getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
    querySelector() { return mkEl('div'); },
    querySelectorAll() { return []; },
    closest() { return null; },
    getContext() { return null; },
    dispatch(k, ev) { (el.listeners[k] || []).forEach(f => f(ev)); }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._html; },
    set(v) { el._html = String(v); el.children = []; }
  });
  el.parentElement = null;
  return el;
}

const els = {};
function byId(id) {
  if (!els[id]) { els[id] = mkEl('div'); els[id].id = id; }
  return els[id];
}

global.document = {
  getElementById: byId,
  createElement: (t) => mkEl(t),
  querySelector: () => mkEl('div'),
  querySelectorAll: () => [],
  addEventListener() { },
  body: mkEl('body')
};
global.window = { addEventListener() { }, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 };
global.location = { search: '' };
global.setTimeout = () => 0;
global.clearTimeout = () => { };

/* 体力条父元素需要可 toggle */
byId('staminaFill').parentElement = mkEl('div');

const store = {};
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

/* ---------------- 假引擎/音频/副本 ---------------- */
global.Sound = {
  resume() { }, shoot() { }, dry() { }, hit() { }, headshot() { }, kill() { },
  hurt() { }, reload() { }, wave() { }, boss() { }, win() { }, lose() { },
  ui() { }, craft() { }, advanceday() { }
};
global.Engine = {
  Raycaster: function () { this.render = function () { }; this.resize = function () { }; },
  buildTheme: () => ({}),
  buildEnemy: () => ({ frames: [{}, {}, {}, {}], flash: [{}, {}, {}, {}], aspect: 0.75, w: 96, h: 128 }),
  buildGunArt: () => ({ canvas: {}, muzzle: { x: 0, y: 0 }, w: 640, h: 430 }),
  heightOf: { crawler: 1, trooper: 1.45, rusher: 1.2, boss: 2.8 },
  castDistance: () => 10,
  lineOfSight: () => true
};

let raidStart = null, raidClosed = 0, raidActive = false, raidCb = null;
global.Raid = {
  start(id, guns, cb) { raidStart = { id, gun: guns, guns, cb }; raidActive = true; raidCb = cb; },
  close() { raidClosed++; raidActive = false; },
  isActive() { return raidActive; }
};

/* ---------------- 载入 ---------------- */
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), { filename: 'data.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/logic.js'), 'utf8'), { filename: 'logic.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8'), { filename: 'ui.js' });

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  \u2713 ' + label); }
  else { fail++; console.log('  \u2717 ' + label + (extra !== undefined ? '  \u2192 ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n[' + t + ']'); }

/* 用数据集模拟点击 data-act 元素 */
function click(act, data) {
  const map = Object.assign({ 'data-act': act }, data || {});
  const fake = { getAttribute: (k) => (k in map ? map[k] : null), closest: () => fake };
  byId('content').dispatch('click', { target: fake, preventDefault() { } });
}
function nav(route) {
  byId('nav').dispatch('click', { target: { closest: () => ({ getAttribute: () => route }) } });
}

/* ---------------- 用例 ---------------- */
section('启动');
let bootErr = null;
try { UI.boot(); } catch (e) { bootErr = e; }
ok(!bootErr, 'UI.boot() 不抛错', bootErr && bootErr.stack);
ok(byId('content').innerHTML.indexOf('废料堆场') >= 0, '突袭页渲染出副本');
ok(byId('content').innerHTML.indexOf('data-act="enter"') >= 0, '副本入口按钮存在');
ok(byId('sidebar').innerHTML.indexOf('废铁') >= 0, '侧栏渲染原材料');
ok(byId('sidebar').innerHTML.indexOf('枪管毛坯') >= 0, '侧栏渲染半成品');
ok(byId('topDay').textContent === '第 1 天', '顶栏天数', byId('topDay').textContent);
ok(byId('topWeek').textContent === '周五', '顶栏星期', byId('topWeek').textContent);
ok(byId('nav').innerHTML.indexOf('军械库') >= 0, '导航渲染');
ok(byId('startScreen').innerHTML.length > 200 || byId('modalRoot').innerHTML.length > 0, '首次进入先给开始界面');

section('开始界面');
{
  const sh = byId('startScreen');
  ok(!sh.classList.contains('hidden'), '默认显示开始界面');
  ok(sh.innerHTML.indexOf('data-zone="combat"') >= 0 &&
    sh.innerHTML.indexOf('data-zone="forge"') >= 0 &&
    sh.innerHTML.indexOf('data-zone="assemble"') >= 0, '三大板块卡片都在');
  ok(sh.innerHTML.indexOf('战斗') >= 0 && sh.innerHTML.indexOf('熔炼') >= 0 &&
    sh.innerHTML.indexOf('组装枪械') >= 0, '板块标题正确');
  ok((sh.innerHTML.match(/data-zone-art=/g) || []).length === 3, '每个板块都带一张插图');
  ok(sh.innerHTML.indexOf('体力') >= 0 && sh.innerHTML.indexOf('煤块') >= 0,
    '板块上写着进入要求');
  // 点「熔炼」板块：回到主界面 → 制造台 · 半成品
  sh.dispatch('click', { target: { closest: () => ({ getAttribute: () => 'forge' }) } });
  ok(sh.classList.contains('hidden'), '点板块后开始界面收起');
  ok(byId('content').innerHTML.indexOf('熔炉') >= 0, '落到熔炉页面');
}

section('枪械图片');
{
  nav('craft');
  click('craftTab', { 'data-id': 'gun' });
  const c = byId('content').innerHTML;
  ok(c.indexOf('data-art="gun"') >= 0, '制造页枪械卡带缩略图 canvas');
  ok(c.indexOf('gcc-art') >= 0, '缩略图外层样式存在');
  ok((c.match(/data-art="gun"/g) || []).length === DATA.guns.length, '每把枪都有一张图');
  nav('arsenal');
  ok(byId('content').innerHTML.indexOf('gcard-art') >= 0, '军械库枪械卡带图');
  ok(byId('content').innerHTML.indexOf('perkline') >= 0, '军械库枪卡显示枪械特性');
  nav('craft');
  click('craftTab', { 'data-id': 'gun' });
  const pc = byId('content').innerHTML;
  ok(pc.indexOf('perkline') >= 0 && pc.indexOf(DATA.gunMap.anvil.perk.name) >= 0, '制造页显示特性名');
  nav('raid');
}

section('天赋 / 分组');
{
  const c = byId('content').innerHTML;
  ok(c.indexOf('天赋') >= 0 && c.indexOf('Lv.') >= 0, '突袭页显示天赋等级');
  ok(c.indexOf('生命') >= 0 && c.indexOf('回血') >= 0, '天赋条列出加成');
  ok((c.match(/data-act="enter"/g) || []).length === DATA.dungeons.length - 0,
    '全部 ' + DATA.dungeons.length + ' 个副本都出现在列表里',
    (c.match(/data-act="enter"/g) || []).length);
  ok(DATA.dungeons.filter(d => d.id.endsWith('b')).length === 5, '新增了 5 个进阶副本');
}

section('制造');
const save = UI.getSave();

section('护甲与蓝图');
{
  nav('craft');
  click('craftTab', { 'data-id': 'armor' });
  const c = byId('content').innerHTML;
  ok(c.indexOf('data-art="armor"') >= 0, '护甲页带护甲示意图');
  ok((c.match(/data-art="armor"/g) || []).length === DATA.armors.length, '每件护甲都有一张图');
  ok(c.indexOf('data-act="craftArmor"') >= 0, '护甲页有组装按钮');

  // 给足半成品后应当可以组装
  DATA.semis.forEach(s => { save.semis[s.id] = 30; GameLogic.markSeen(save, s.id); });
  save.materials.scrap = 300;
  UI.render();
  ok(byId('content').innerHTML.indexOf('蓝图未解锁') < 0, '材料齐了蓝图就揭开');
  click('craftArmor', { 'data-id': 'guard1' });
  ok(save.armors.length === 1, '点组装后多了一件护甲', save.armors.length);

  nav('arsenal');
  ok(byId('content').innerHTML.indexOf('data-act="wear"') >= 0, '军械库有穿戴按钮');
  click('wear', { 'data-uid': save.armors[0].uid });
  ok(save.worn.body === save.armors[0].uid, '穿上后记录在 worn.body');
  ok(byId('content').innerHTML.indexOf('已穿戴') >= 0, '界面标出已穿戴');

  click('salvageArmor', { 'data-uid': save.armors[0].uid });
  ok(byId('modalRoot').innerHTML.indexOf('确定拆解') >= 0, '拆解前弹确认');
  byId('modalRoot').innerHTML = '';
  nav('raid');
}

section('套装 / 熟练度 / 击杀反馈');
{
  // 套装：穿上同档两件后，军械库该出现套装横幅
  const sv2 = GameLogic.newSave();
  const g3 = DATA.armors.filter(a => a.tier === 3 && a.slot === 'body')[0];
  const b3 = DATA.armors.filter(a => a.tier === 3 && a.slot === 'boots')[0];
  const i1 = GameLogic.addArmor(sv2, g3.id, 'fine');
  const i2 = GameLogic.addArmor(sv2, b3.id, 'fine');
  GameLogic.wearArmor(sv2, i1.uid);
  GameLogic.wearArmor(sv2, i2.uid);
  const bonus = GameLogic.armorBonus(sv2);
  ok(bonus.set && bonus.set.active, '两件同档触发套装', JSON.stringify(bonus.set && bonus.set.name));

  // 熟练度：给存档记一点击杀，军械库该显示熟练度
  save.mastery = save.mastery || {};
  save.mastery.sparrow = DATA.mastery.killsPerLevel[0];
  nav('arsenal');
  const ah = byId('content').innerHTML;
  ok(ah.indexOf('熟练度 Lv.') >= 0, '枪卡显示熟练度');
  ok(ah.indexOf('套装') >= 0, '护甲区显示套装行');
  ok(GameLogic.masteryInfo(save, 'sparrow').lvl === 2, '击杀数换算成 Lv.2');

  // 击杀反馈：结算面板的熟练度区块 & HUD 元素存在
  ok(byId('killPop') !== undefined, 'HUD 有击杀提示容器');
  nav('raid');
}

section('副本解锁提示');
{
  const sv = GameLogic.newSave();
  ok(GameLogic.dungeonUnlocked(sv, 'd1') === true, 'd1 默认开放');
  ok(GameLogic.dungeonUnlocked(sv, 'd5') === false, 'd5 需要前置');
  ok(GameLogic.missingReqs(sv, 'd5').length > 0, '缺前置能列出来');
  nav('raid');
  ok(byId('content').innerHTML.indexOf('未解锁') >= 0 || byId('content').innerHTML.indexOf('需先通关') >= 0,
    '突袭页把锁定原因写出来');
}
DATA.materials.forEach(m => { save.materials[m.id] = 200; });
// v0.10：半成品要烧到目标温度，测试里直接把炉温调到目标值（并放开熔炉等级）
save.furnace.lvl = 5;
save.coal = 60;
function heat(id) {
  save.furnace.temp = DATA.semiMap[id].temp;
  save.furnace.t = 0;
  return function () { click('craftSemi', { 'data-id': id }); };
}
UI.render();
nav('craft');
click('craftTab', { 'data-id': 'semi' });
ok(byId('content').innerHTML.indexOf('枪管毛坯') >= 0, '半成品页渲染');
ok(byId('content').innerHTML.indexOf('熔炉') >= 0, '半成品页有熔炉面板');
ok(byId('content').innerHTML.indexOf('data-act="coal"') >= 0, '熔炉可以加煤');
ok((byId('content').innerHTML.match(/class="tgroup"/g) || []).length === 5, '半成品按 5 个稀有度分组');
ok(byId('content').innerHTML.indexOf('tgroup-head') >= 0, '分组标题可见');
let before = save.semis.barrel || 0;
save.furnace.temp = 9999; // 温度太高，这一炉应该废掉
click('craftSemi', { 'data-id': 'barrel' });
ok(save.semis.barrel === before, '温度不对时制造失败', save.semis.barrel);
heat('barrel')();
ok(save.semis.barrel === before + 1, '点击制造半成品 +1', save.semis.barrel);
// 第一次烧废有新手保护（材料退回），所以这里只扣成功那炉的 6 个废铁
ok(save.materials.scrap === 200 - 6, '制造扣除原材料（新手保护的那炉没扣）', save.materials.scrap);

['barrel', 'receiver', 'spring', 'grip', 'sear'].forEach(k => heat(k)());
const gunCount = save.guns.length;
click('craftTab', { 'data-id': 'gun' });
ok(byId('content').innerHTML.indexOf('灰雀') >= 0, '枪械页渲染');
click('craftGun', { 'data-id': 'sparrow' });
ok(save.guns.length === gunCount + 1, '点击组装枪械', save.guns.length);

click('craftTab', { 'data-id': 'att' });
ok(byId('content').innerHTML.indexOf('红点') >= 0, '配件页渲染');
['spring', 'liner'].forEach(k => heat(k)());
const attBefore = save.attachments.brake || 0;
click('craftAtt', { 'data-id': 'brake' });
ok(save.attachments.brake === attBefore + 1, '点击制造配件', save.attachments.brake);

section('兑换码');
byId('btnCode').dispatch('click');
ok(byId('modalRoot').innerHTML.indexOf('兑换码') >= 0, '顶栏「兑换」打开兑换码面板');
ok(byId('modalRoot').innerHTML.indexOf('code-input-row') >= 0, '面板里有输入框');
const scrapBefore = save.materials.scrap;
const r = GameLogic.redeemCode(save, 'GUNFORGE');
ok(r.ok === true, 'GUNFORGE 码可用');
ok(save.materials.scrap === 999, '兑换后原材料拉满', save.materials.scrap);
ok(DATA.guns.every(g => save.guns.some(x => x.id === g.id)), '兑换后枪械全解锁', save.guns.map(g => g.id).join(','));
UI.render();
ok(byId('content').innerHTML.length > 200, '页面重绘正常');
byId('modalRoot').innerHTML = '';

section('军械库 / 改装');
click('craftTab', { 'data-id': 'semi' });
nav('arsenal');
ok(byId('content').innerHTML.indexOf('data-act="equip"') >= 0, '军械库渲染枪械卡');
const newUid = save.guns[save.guns.length - 1].uid;
click('equip', { 'data-uid': newUid });
ok(save.equipped[0] === newUid, '点击装备切换主武器', save.equipped);
click('equip', { 'data-uid': newUid, 'data-slot': '1' });
ok(save.equipped[1] === newUid && save.equipped[0] !== newUid, '点击副手把枪放进第二槽', save.equipped);
const slot1Uid = save.guns[0].uid;
click('equip', { 'data-uid': slot1Uid, 'data-slot': '0' });
ok(save.equipped[0] === slot1Uid, '主手换回来', save.equipped);
click('slot', { 'data-uid': newUid, 'data-slot': 'stab' });
ok(byId('modalRoot').innerHTML.indexOf('制退器') >= 0, '改装弹窗列出同槽位配件');
click('craftSemi', { 'data-id': 'barrel' }); // 弹窗打开时内容区点击不应崩
ok(true, '弹窗打开时误点内容区不崩');
byId('modalRoot').innerHTML = '';

section('拆解');
click('salvage', { 'data-uid': newUid });
ok(byId('modalRoot').innerHTML.indexOf('拆解') >= 0, '拆解确认弹窗');
ok(save.guns.length >= 1, '拆解前枪还在');
byId('modalRoot').innerHTML = '';

section('更新日志');
byId('btnLog').dispatch('click');
const logHtml = byId('modalRoot').innerHTML;
ok(logHtml.indexOf('更新日志') >= 0, '顶栏「日志」打开更新日志');
ok(logHtml.indexOf('v0.14') >= 0 && logHtml.indexOf('v0.1') >= 0, '日志里能看到最新与最初版本');
ok(DATA.changelog.length >= 10, '日志涵盖至少 10 个版本', DATA.changelog.length);
ok(DATA.changelog.every(c => c.v && c.title && Array.isArray(c.items) && c.items.length > 0), '每条日志都有版本号 / 标题 / 条目');
const logItems = DATA.changelog.reduce((n, c) => n + c.items.length, 0);
ok(logItems >= 40, '日志条目足够详细', logItems);
ok(logHtml.indexOf('log-v') >= 0 && logHtml.indexOf('log-list') >= 0, '日志用版本徽章 + 条目列表渲染');
byId('modalRoot').innerHTML = '';

section('进副本 / 结算');
DATA.materials.forEach(m => { save.materials[m.id] = 0; });
const staBefore = save.stamina;
click('enter', { 'data-id': 'd1' });
ok(!!raidStart && raidStart.id === 'd1', '点击副本进入 Raid.start');
ok(save.stamina === staBefore - DATA.dungeonMap.d1.stamina, '进本扣体力', save.stamina);
ok(Array.isArray(raidStart.guns) && raidStart.guns.length >= 1 && raidStart.guns[0].id, '把装备的枪数组传进副本', raidStart.guns && raidStart.guns.length);

raidCb({ success: true, aborted: false, dungeonId: 'd1', kills: 45, time: 121.5, affix: 'swift' });
raidActive = false; // 真实流程里结算面板会把副本收掉
ok(byId('raidOverlay').innerHTML.indexOf('副本完成') >= 0, '结算面板显示结果');
ok(byId('raidOverlay').innerHTML.indexOf('获得原材料') >= 0, '结算面板列出掉落');
ok(byId('raidOverlay').innerHTML.indexOf('词缀') >= 0 && byId('raidOverlay').innerHTML.indexOf('疾行') >= 0,
  '结算面板标出本局词缀');
ok(byId('raidOverlay').classList.contains('hidden') === false, '结算面板可见');
const matAfter = Object.keys(save.materials).filter(k => save.materials[k] > 0);
ok(matAfter.length === 2, '结算只发本副本两种材料', matAfter);
ok(save.talent.xp > 0, '通关给了天赋经验', save.talent.xp);
ok(byId('raidOverlay').innerHTML.indexOf('天赋经验') >= 0, '结算面板显示经验条');

section('存档');
const raw = store['gunforge.save.v0.1'];
ok(typeof raw === 'string' && JSON.parse(raw).v === 2, '存档写入 localStorage（v2）');
ok(JSON.parse(raw).stamina === save.stamina, '存档里体力是最新的');

section('结束今天');
const dayBefore = save.day;
byId('btnEndDay').dispatch('click', {});
ok(save.day === dayBefore + 1, '点击结束今天推进天数', [dayBefore, save.day]);
ok(save.stamina === DATA.staminaMax, '新一天体力回满', save.stamina);

/* ---------------- 新手引导 / 档案 ---------------- */
section('新手引导与档案');
delete store['gunforge.save.v0.1'];
global.location.search = '';
UI.boot();
nav('raid');
ok(byId('content').innerHTML.indexOf('guideline') >= 0, '新存档在页面顶部显示引导条');
ok(byId('content').innerHTML.indexOf('打通一次副本') >= 0, '引导条写着当前该做的事');
ok(byId('content').innerHTML.indexOf('data-act="guideGo"') >= 0, '引导条有「去做」按钮');
click('guideGo', { 'data-id': 'semi' });
ok(byId('content').innerHTML.indexOf('熔炉') >= 0, '点「去做」会跳到对应页面（半成品页）');
ok(byId('content').innerHTML.indexOf('guideline') >= 0, '跳过去之后引导条还在');
click('guideHide');
ok(byId('content').innerHTML.indexOf('guideline') < 0, '点「收起」后引导条消失');

byId('btnCodex').dispatch('click', {});
ok(byId('modalRoot').innerHTML.indexOf('档案') >= 0, '顶栏「档案」打开图鉴');
ok(byId('modalRoot').innerHTML.indexOf('cx-group') >= 0, '图鉴里有分组');
ok(byId('modalRoot').innerHTML.indexOf('？？？') >= 0, '没发现的条目显示成问号');
ok(byId('modalRoot').innerHTML.indexOf('收集度') >= 0, '图鉴显示整体收集度');
byId('modalRoot').innerHTML = '';

console.log('');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail ? 1 : 0);
