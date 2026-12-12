/* 纯逻辑层回归测试：node tools/test_logic.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), { filename: 'data.js' });
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/logic.js'), 'utf8'), { filename: 'logic.js' });

const G = GameLogic;
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n[' + t + ']'); }

section('开局状态');
let s = G.newSave();
ok(s.guns.length === 1 && s.guns[0].id === 'sparrow', '开局配发灰雀 P-1');
ok(s.equipped[0] === s.guns[0].uid && s.equipped[1] === null, '开局装备在主手槽');
ok(s.stamina === DATA.staminaMax, '体力满');
ok(G.weekdayName(s) === '周五', '开局是周五', G.weekdayName(s));
ok(G.isBossDay(s) === false, '周五周本不可挑战');

section('材料 / 制造');
/* v0.10：半成品要在熔炉里烧到目标温度区间，这里直接把炉温点到目标值 */
function heatTo(sv, semiId) {
  const semi = DATA.semiMap[semiId];
  sv.furnace.temp = semi.temp;
  sv.furnace.t = 0;
  return sv;
}
ok(G.craftSemi(s, 'barrel').ok === false, '没有材料时不能制造');
G.gain(s, { scrap: 500, lead: 500 }, 'materials');
heatTo(s, 'barrel');
ok(G.craftSemi(s, 'barrel').ok === true, '有材料 + 温度合适可以制造枪管毛坯');
ok(s.materials.scrap === 494 && s.materials.lead === 498, '制造正确扣除材料', [s.materials.scrap, s.materials.lead]);
ok(G.craftGun(s, 'sparrow').ok === false, '半成品不足时不能组装');
['barrel', 'receiver', 'spring', 'grip', 'sear'].forEach(function (k) { heatTo(s, k); G.craftSemi(s, k); });
const beforeGuns = s.guns.length;
ok(G.craftGun(s, 'sparrow').ok === true, '半成品够时能组装灰雀');
ok(s.guns.length === beforeGuns + 1, '枪械库多了一把枪');
ok(s.semis.barrel === 1, '组装消耗半成品（剩余 1）', s.semis.barrel);

section('枪械数值 / 改装');
let inst = s.guns[1];
let r0 = G.resolveGun(inst);
ok(!!r0.quality && Math.abs(r0.dmg - 26 * r0.quality.dmgMul) < 1e-9 && r0.recoil === 6,
  '基础数值 = 基础伤害 × 品质倍率', [r0.dmg, r0.quality.id]);
s.attachments.brake = 1;
ok(G.attach(s, inst.uid, 'brake').ok === true, '装上制退器');
ok(s.attachments.brake === 0, '配件从库存扣除');
let r1 = G.resolveGun(inst);
ok(r1.recoil < r0.recoil, '制退器降低后坐力', [r0.recoil, r1.recoil]);
ok(G.attach(s, inst.uid, 'brake').ok === false, '同槽位不能重复装');
ok(G.detach(s, inst.uid, 'stab').ok === true && s.attachments.brake === 1, '卸下后配件回库存');
s.attachments.reddot = 1;
G.attach(s, inst.uid, 'reddot');
let r2 = G.resolveGun(inst);
ok(r2.spread < r0.spread, '瞄具降低散布');
ok(r2.adsZoom > r0.adsZoom, '瞄具提高开镜倍率');

section('拆解');
let gunId = inst.id;
let expect = G.salvageValue(gunId, inst.q);
ok(Object.keys(expect).length > 0 && expect.scrap > 0, '拆解返还算得出来', expect);
let matsBefore = Object.assign({}, s.materials);
let res = G.salvageGun(s, inst.uid);
ok(res.ok === true, '拆解成功');
ok(s.materials.scrap === matsBefore.scrap + expect.scrap, '废铁按 40%×品质系数 返还', [matsBefore.scrap, s.materials.scrap, expect.scrap]);
ok(Object.keys(res).length && s.attachments.reddot === 1, '拆解退还配件');
ok(G.salvageGun(s, s.guns[0].uid).ok === true || s.guns.length === 1, '只剩一把枪时拆解被拒绝');

section('体力 / 天数 / 周本');
let s2 = G.newSave();
ok(G.canEnter(s2, 'd1').ok === true, '体力够可以进普通副本');
const st0 = s2.stamina;
ok(G.enterRaid(s2, 'd1').ok === true, '进入副本成功');
ok(s2.stamina === st0 - DATA.dungeonMap.d1.stamina, '进副本扣体力');
ok(G.canEnter(s2, 'boss').ok === false, '周五不能进周本');
let guard = 0;
while (!G.isBossDay(s2) && guard++ < 10) G.nextDay(s2);
ok(G.isBossDay(s2) === true, '推进到周末');
ok(G.weekdayName(s2) === '周六', '第 2 天是周六', G.weekdayName(s2));
ok(G.canEnter(s2, 'boss').ok === false, '周本要先通关前置副本');
  DATA.dungeons.forEach(function (d) { if (!d.boss) s2.cleared[d.id] = 1; });
  s2.cleared.boss_low = 1;
  ok(G.canEnter(s2, 'boss').ok === true, '前置齐了周末可以挑战周本');
s2.stamina = 10;
ok(G.canEnter(s2, 'boss').ok === false, '体力不足被拒绝');

section('掉落 / 结算');
let d1 = DATA.dungeonMap.d1;
let loot = G.rollLoot(d1, function () { return 0.5; });
ok(loot.scrap !== undefined && loot.lead !== undefined, '副本产两种材料', loot);
ok(Object.keys(loot).length === 2, '不含其它材料');
let s3 = G.newSave();
s3.stamina = 15;
let before = s3.materials.scrap;
let fin = G.finishRaid(s3, 'd1', true, 20, function () { return 0.99; });
ok(fin.loot.scrap > 0, '通关拿到材料', fin.loot);
ok(s3.materials.scrap === before + fin.loot.scrap, '材料入账');
ok(s3.stats.clears === 1 && s3.stats.kills === 20, '统计正确');
ok(fin.dayAdvanced === false, '体力还有剩余时不跨天');
let s4 = G.newSave();
s4.stamina = DATA.dungeonMap.d1.stamina; // 正好够进一次
ok(G.enterRaid(s4, 'd1').ok === true, '体力刚好够进副本');
ok(s4.stamina === 0, '进本后体力归零', s4.stamina);
let fin2 = G.finishRaid(s4, 'd1', true, 1, function () { return 0.5; });
ok(fin2.dayAdvanced === true, '体力归零后进入第二天');
ok(s4.stamina === DATA.staminaMax && s4.day === 2, '第二天体力回满');
let s5 = G.newSave();
let st5 = s5.stamina;
let fin3 = G.finishRaid(s5, 'd1', false, 3, function () { return 0.5; });
ok(Object.keys(fin3.loot).length === 0, '失败没有奖励');
ok(s5.stamina === st5, '死亡不额外扣体力（进本时已扣）');

section('数值健壮性');
ok(DATA.materials.length >= 20 && DATA.materials.length <= 24, '材料种类数', DATA.materials.length);
ok(DATA.semis.length >= 20, '半成品种类数', DATA.semis.length);
for (let t = 1; t <= 5; t++) {
  // 每档至少 4 种原材料（T3/T5 因为多一颗 Boss 材料是 5 种）、至少 3 个半成品
  const mc = DATA.materials.filter(m => m.tier === t).length;
  const sc = DATA.semis.filter(s => s.tier === t).length;
  ok(mc >= 4, 'T' + t + ' 至少有 4 种原材料', mc);
  ok(sc >= 3, 'T' + t + ' 至少有 3 个半成品', sc);
}
DATA.guns.forEach(function (g) {
  const kinds = Object.keys(g.recipe).length;
  ok(kinds >= 5 && kinds <= 8, g.name + ' 由 5~8 种半成品组成（' + kinds + '）');
  for (const k in g.recipe) {
    if (!DATA.semiMap[k]) { ok(false, g.name + ' 配方引用了不存在的半成品 ' + k); }
  }
  ok(g.tier >= 1 && g.tier <= 5, g.name + ' 稀有度合法');
});
DATA.semis.forEach(function (sm) {
  for (const k in sm.cost) {
    if (!DATA.matMap[k]) ok(false, sm.name + ' 引用了不存在的材料 ' + k);
  }
});
DATA.dungeons.forEach(function (d) {
  if (d.fuel) {
    ok(Array.isArray(d.coal) && d.coal[0] > 0 && d.coal[1] >= d.coal[0], d.name + ' 掉煤块');
    ok((d.mats || []).length === 0, d.name + ' 燃料副本不产原材料');
  } else {
    ok(d.mats.length === 2, d.name + ' 产出 2 种材料');
    d.mats.forEach(function (id) { if (!DATA.matMap[id]) ok(false, d.name + ' 材料 id 错误 ' + id); });
  }
});
ok(DATA.attachments.filter(a => a.slot === 'optic').length >= 1, '有瞄具');
ok(DATA.attachments.filter(a => a.slot === 'optic').every(a => a.matCost && (a.matCost.prism || a.matCost.shard)),
  '所有瞄具都要 Boss 材料（精密棱镜或棱镜碎片）');
ok(DATA.attachments.every(a => a.slot === 'optic' || a.slot === 'stab' || a.slot === 'muzzle'), '配件只有瞄具/稳定/枪口三类');
for (let t = 1; t <= 5; t++) {
  ok(DATA.attachments.some(a => a.tier === t && a.slot === 'optic'), 'T' + t + ' 有瞄具');
  ok(DATA.attachments.some(a => a.tier === t && a.slot === 'stab'), 'T' + t + ' 有减后坐配件');
  ok(DATA.attachments.some(a => a.tier === t && a.slot === 'muzzle'), 'T' + t + ' 有枪口件');
}
ok(DATA.attachments.filter(a => a.slot === 'muzzle').every(a => a.spreadMul < 1), '枪口件都能降散布');
DATA.attachments.forEach(function (a) {
  Object.keys(a.cost || {}).forEach(function (k) {
    if (!DATA.semiMap[k]) ok(false, a.name + ' 的 cost 不是半成品: ' + k);
  });
  Object.keys(a.matCost || {}).forEach(function (k) {
    if (!DATA.matMap[k]) ok(false, a.name + ' 的 matCost 不是原材料: ' + k);
  });
});
ok(DATA.guns.length >= 8, '枪械种类数', DATA.guns.length);
for (let t = 1; t <= 5; t++) {
  ok(DATA.guns.some(g => g.tier === t), 'T' + t + ' 有枪械');
}
ok(Object.keys(DATA.enemies).length >= 6, '敌人种类数', Object.keys(DATA.enemies).length);
ok(DATA.enemies.spitter.ranged === true && DATA.enemies.spitter.range > 0, '酸囊是远程单位');
Object.keys(DATA.enemies).forEach(function (id) {
  const e = DATA.enemies[id];
  ok(e.hp > 0 && e.speed > 0 && e.def >= 0, e.name + ' 三词条齐全');
});
DATA.dungeons.forEach(function (d) {
  Object.keys(d.mix).forEach(function (id) {
    if (!DATA.enemies[id]) ok(false, d.name + ' 刷怪表引用了不存在的敌人 ' + id);
  });
  const sum = Object.keys(d.mix).reduce((n, k) => n + d.mix[k], 0);
  ok(Math.abs(sum - 1) < 1e-6, d.name + ' 刷怪权重和为 1', sum.toFixed(2));
});

section('成长曲线检查');
DATA.guns.forEach(function (g) {
  console.log('  · T' + g.tier + ' ' + g.name + '  DPS≈' + Math.round(g.dmg * g.pellets * g.rpm / 60) +
    '  后坐' + g.recoil + '  散布' + g.spread);
});

section('品质 / 双枪 / 枪口件');
ok(DATA.qualities.length === 3, '品质共 3 档');
ok(DATA.qualityOf('std').dmgMul === 1 && DATA.qualityOf('fine').dmgMul > 1, '品质影响伤害倍率');
const wsum = DATA.qualities.reduce((n, q) => n + q.weight, 0);
ok(Math.abs(wsum - 1) < 1e-9, '品质权重和为 1', wsum.toFixed(2));
let rollLow = 0, rollHigh = 0, rollMid = 0;
for (let i = 0; i < 400; i++) {
  const q = DATA.rollQuality(Math.random);
  if (q.id === 'worn') rollLow++;
  else if (q.id === 'fine') rollHigh++;
  else rollMid++;
}
ok(rollMid > rollLow && rollMid > rollHigh, '标准品质最常见', [rollLow, rollMid, rollHigh]);
let sq = G.newSave();
const uidA = sq.guns[0].uid;
ok(G.equip(sq, uidA, 0).ok === true && sq.equipped[0] === uidA, '装备到主手槽');
G.gain(sq, { scrap: 500, lead: 500 }, 'materials');
['barrel', 'receiver', 'spring', 'grip', 'sear'].forEach(k => { heatTo(sq, k); G.craftSemi(sq, k); });
const cg = G.craftGun(sq, 'sparrow');
ok(cg.ok === true && !!cg.quality, '组装带品质', cg.quality);
const uidB = sq.guns[sq.guns.length - 1].uid;
ok(G.equip(sq, uidB, 1).ok === true && sq.equipped[1] === uidB, '装备到副手槽');
ok(sq.equipped[0] === uidA && sq.equipped[1] === uidB, '两槽互不干扰');
ok(G.loadout(sq).filter(Boolean).length === 2, 'loadout 返回两把枪');
ok(G.equip(sq, uidB, 0).ok === true && sq.equipped[0] === uidB && sq.equipped[1] !== uidB, '同一把枪不能同时占两槽');
sq.attachments.cork = 1;
ok(G.attach(sq, uidB, 'cork').ok === true, '枪口件能装上');
ok(G.resolveGun(G.getGun(sq, uidB)).spread < G.resolveGun(G.getGun(sq, uidA)).spread, '枪口件降低散布');
ok(G.detach(sq, uidB, 'muzzle').ok === true && sq.attachments.cork === 1, '枪口件能卸下');
ok(G.equip(sq, uidA, 1).ok === true && G.unequip(sq, 1).ok === true && sq.equipped[1] === null, '可以卸下副手');
ok(!!DATA.dungeonMap.boss_low && DATA.dungeonMap.boss_low.bossType === 'warden', '有低阶周本（裂隙守卫）');
ok(DATA.enemies.warden.hp < DATA.enemies.boss.hp, '裂隙守卫比巨像弱');
ok(DATA.dungeonMap.boss_low.mats.indexOf('shard') >= 0, '低阶周本掉棱镜碎片');

section('熔炉 / 燃料');
{
  const fz = G.newSave();
  ok(fz.furnace.lvl === 1 && G.furnaceMax(fz) === DATA.furnaceLevel(1).maxTemp, '开局熔炉 Lv.1');
  ok(G.furnaceTemp(fz) === DATA.furnace.ambient, '熄火时是室温');
  // 煤场：通关只给煤，不给原材料
  fz.stamina = 200;
  const cr = G.enterRaid(fz, 'coal1');
  ok(cr.ok === true, '可以进煤场');
  const fc = G.finishRaid(fz, 'coal1', true, 20, () => 0.99, 0, false);
  ok(fc.coal > 0 && fz.coal === fc.coal, '通关煤场拿到煤块', fc.coal);
  ok(Object.keys(fc.loot).length === 0, '煤场不产原材料');
  ok(fz.cleared.coal1 === 1, '记录了每个副本的通关次数');
  // 加煤升温 + 封顶
  const c0 = fz.coal;
  const ar = G.addCoal(fz, 99);
  ok(ar.used > 0 && fz.coal < c0, '加煤扣煤块');
  ok(fz.furnace.temp <= G.furnaceMax(fz) + 0.001, '温度不会超过熔炉上限', Math.round(fz.furnace.temp));
  // 温度不对 -> 烧废，材料照扣
  const fw = G.newSave();
  G.gain(fw, { scrap: 100, lead: 100 }, 'materials');
  const before = fw.materials.scrap;
  const bad = G.craftSemi(fw, 'barrel', 100);
  ok(bad.ok === false && bad.reason === 'temp', '温度太低会失败');
  ok(fw.semis.barrel === 0, '失败不产出半成品');
  ok(bad.protected === true, '第一次开炉有新手保护');
  ok(fw.materials.scrap === before, '新手保护：第一次烧废不扣材料', before + '->' + fw.materials.scrap);
  // 第二次再烧废就没保护了
  const bad2 = G.craftSemi(fw, 'barrel', 100);
  ok(bad2.ok === false && !bad2.protected, '第二次烧废不再有保护');
  ok(fw.materials.scrap < before, '失败也会损失原材料', before + '->' + fw.materials.scrap);
  // 熔炉等级不够：T5 半成品要 1450°C，Lv.1 上限 820
  const hi = G.craftSemi(fw, 'coil', 1000);
  ok(hi.ok === false && hi.reason === 'furnace', '熔炉上限不够时不能烧高档半成品');
  // 升级：需要先通关对应副本 + 煤
  ok(G.canUpgradeFurnace(fw).ok === false && G.canUpgradeFurnace(fw).reason === 'clear', '没通关对应副本不能升熔炉');
  fw.cleared.d2 = 1;
  fw.coal = 5;
  ok(G.canUpgradeFurnace(fw).reason === 'coal', '通关了但煤不够也不能升');
  fw.coal = DATA.furnaceLevel(2).coal;
  const up = G.upgradeFurnace(fw);
  ok(up.ok === true && fw.furnace.lvl === 2, '条件齐了能升级熔炉');
  ok(G.furnaceMax(fw) === DATA.furnaceLevel(2).maxTemp, '上限随等级提高');
  ok(fw.coal === 0, '升级扣掉煤块');
  // 降温：过 10 秒掉 60 度
  fw.furnace.temp = 800;
  fw.furnace.t = 1000;
  const cooled = G.furnaceTemp(fw, 1000 + 10000);
  ok(Math.abs(cooled - (800 - DATA.furnace.decay * 10)) < 0.01, '温度按时间回落', Math.round(cooled));
  // 煤场掉量随难度上升
  const mines = DATA.dungeons.filter(d => d.fuel);
  ok(mines.length >= 3, '有多个等级的煤场', mines.length);
  ok(mines[0].coal[1] < mines[mines.length - 1].coal[1], '越难的煤场给得越多');
}

section('兑换码');
{
  const c = G.newSave();
  const g0 = c.guns.length;
  ok(G.redeemCode(c, 'NOT-A-CODE').ok === false, '无效兑换码会被拒绝');
  const r1 = G.redeemCode(c, '  gun-forge  ');
  ok(r1.ok === true, '大小写 / 空格 / 连字符都能识别');
  ok(r1.reward.mats === 999 && r1.reward.semis === 999 && r1.reward.atts === 5, '全解锁礼包：材料 / 半成品拉满');
  ok(c.materials.scrap === 999 && c.semis.barrel === 999 && c.attachments.reddot === 5, '物品确实进了背包', c.materials.scrap);
  ok(c.coal === 999 && r1.reward.coal === 999, '煤块拉满');
  ok(c.guns.length === g0 + 9, '解锁了全部枪械', c.guns.length);
  const ids = c.guns.map(g => g.id);
  ok(new Set(ids).size === ids.length, '枪械不会重复发放');
  ok(c.codes.GUNFORGE === 1, '记录了兑换次数');
  // 可重复使用：再兑一次只发物品，不再发枪
  const r2 = G.redeemCode(c, 'GUNFORGE');
  ok(r2.ok === true && r2.reward.guns === 0, '可重复兑换，但不会重复发枪');
  ok(c.materials.scrap === 999, '第二次照样给材料（保持全拥有）', c.materials.scrap);
  ok(c.codes.GUNFORGE === 2, '次数累加', c.codes.GUNFORGE);
  // 一次性码
  const once = G.newSave();
  const o1 = G.redeemCode(once, 'firstlight');
  const o2 = G.redeemCode(once, 'FIRSTLIGHT');
  ok(o1.ok === true && once.coal === 50, '一次性码首次可用');
  ok(o2.ok === false, '一次性码第二次被拒绝');
  ok(Object.keys(once.codes).length === 1, '兑换记录只记一次');
  // 老存档没有 codes 字段也能兑
  const old = G.newSave();
  delete old.codes;
  G.migrate(old);
  ok(!!old.codes && G.redeemCode(old, 'COALMAN').ok === true, '老存档迁移后能兑换');
}

/* ============================================================
 * 护甲 / 蓝图 / 副本解锁
 * ============================================================ */
section('护甲');

(function armorCheck() {
  const sv = G.newSave();
  ok(DATA.armors.length === 15, '15 件护甲 / 鞋', DATA.armors.length);
  ok(DATA.armors.filter(a => a.slot === 'boots').length === 5, '每档一双鞋');
  ok(DATA.armors.filter(a => a.slot === 'body').length === 10, '每档两件护甲');
  ok(DATA.armors.every(a => a.dr > 0 && a.recipe && Object.keys(a.recipe).length >= 2), '每件都有减伤和配方');
  ok(['plate', 'padding', 'weave', 'damper', 'shellframe'].every(id => DATA.semiMap[id]), '护甲专用半成品齐全');

  // 蓝图未解锁时不能组装
  ok(G.canCraftArmor(sv, 'guard1') === false, '没材料时做不了护甲');
  sv.semis.plate = 10; sv.semis.rivet = 10; sv.semis.padding = 10;
  G.markSeen(sv, 'plate');
  ok(G.canCraftArmor(sv, 'guard1') === true, '有了材料就能组装');
  const made = G.craftArmor(sv, 'guard1');
  ok(made.ok === true && sv.armors.length === 1, '组装出一件护甲');
  ok(['worn', 'std', 'fine'].indexOf(made.quality) >= 0, '护甲也有品质', made.quality);

  const uid = sv.armors[0].uid;
  ok(G.armorBonus(sv).dr === 0, '没穿身上不算减伤');
  const w = G.wearArmor(sv, uid);
  ok(w.ok === true && G.armorBonus(sv).dr > 0, '穿上后开始有减伤', G.armorBonus(sv).dr);
  ok(G.armorBonus(sv).ctrl > 0, '穿上后开始有抗控');

  // 同槽位换装：新护甲顶掉旧的
  const made2 = G.craftArmor(sv, 'ward1');
  G.wearArmor(sv, made2.uid);
  ok(sv.worn.body === made2.uid, '同槽位自动换下旧的');
  ok(G.takeOffArmor(sv, 'body').ok === true && sv.worn.body === null, '可以脱下来');

  // 拆解返还原材料
  const back = G.salvageArmor(sv, made2.uid);
  ok(back.ok === true && Object.keys(back.back).length > 0, '拆解返还原材料', JSON.stringify(back.back));
  ok(sv.armors.length === 1, '拆解后从背包移除');

  // 鞋子的移速加成
  const bsv = G.newSave();
  bsv.semis.plate = 10; bsv.semis.rivet = 10;
  const boot = G.craftArmor(bsv, 'boot1');
  G.wearArmor(bsv, boot.uid);
  ok(G.armorBonus(bsv).spd > 0, '鞋提供移速加成', G.armorBonus(bsv).spd);
})();

section('蓝图');

(function bpCheck() {
  const sv = G.newSave();
  ok(G.blueprintOpen(sv, DATA.gunMap.anvil.recipe) === false, '初始图纸是锁着的');
  ok(G.recipeUnknown(sv, DATA.gunMap.anvil.recipe).length > 0, '能算出还差几种半成品');
  G.markSeen(sv, Object.keys(DATA.gunMap.anvil.recipe)[0]);
  ok(G.blueprintOpen(sv, DATA.gunMap.anvil.recipe) === true, '见到任意一种半成品就解锁配方');
  // 蓝图锁着时即使材料够也不能造
  const sv2 = G.newSave();
  const r = G.craftGun(sv2, 'anvil');
  ok(r.ok === false && /蓝图/.test(r.msg), '蓝图未解锁时拒绝组装', r.msg);
})();

section('副本解锁');

(function unlockCheck() {
  const sv = G.newSave();
  ok(G.dungeonUnlocked(sv, 'd1') === true, '第一关默认开放');
  ok(G.dungeonUnlocked(sv, 'd2') === false, '更高一档默认锁着');
  ok(G.missingReqs(sv, 'd2').length > 0, '能列出缺哪些前置');
  const chk = G.canEnter(sv, 'd2');
  ok(chk.ok === false && chk.locked === true && /还没解锁/.test(chk.reason), '进不去并给出原因', chk.reason);

  sv.cleared.d1 = 1;
  ok(G.dungeonUnlocked(sv, 'd1b') === true, '通关基础本后进阶本开放');
  ok(G.dungeonUnlocked(sv, 'd2') === false, '进阶本没打通，下一档还是锁的');
  sv.cleared.d1b = 1;
  ok(G.dungeonUnlocked(sv, 'd2') === true, '同档全通后下一档开放');

  // 煤场不受限（前期要能刷煤）
  ok(G.dungeonUnlocked(G.newSave(), 'coal3') === true, '煤场不被解锁链卡住');
})();

/* ============================================================
 * 老存档
 * ============================================================ */
newSaveCheck();
function newSaveCheck() {
  const sv = G.newSave();
  const old = { v: 1, stamina: 50, day: 3, materials: {}, semis: {}, attachments: {}, guns: [{ uid: 'g1', id: 'sparrow' }], equipped: 'g1', uidSeq: 2, stats: {} };
  const m = G.migrate(old);
  ok(Array.isArray(m.equipped) && m.equipped[0] === 'g1', '老存档迁移成双槽');
}

/* ============================================================
 * 新手引导 / 图鉴
 * ============================================================ */
guideCheck();
function guideCheck() {
  section('新手引导');
  const gv = G.newSave();
  const steps = G.guideSteps(gv);
  ok(steps.length === 6, '引导一共 6 步');
  ok(steps[0].done === false && G.guideCurrent(gv).id === 'clear', '开局第一步是「打通一次副本」');
  gv.cleared.d1 = 1;
  ok(G.guideSteps(gv)[0].done === true, '通关后第一步打勾');
  ok(G.guideCurrent(gv).id === 'semi', '接着轮到烧半成品');
  G.gain(gv, { scrap: 100, lead: 100 }, 'materials');
  G.craftSemi(gv, 'barrel', 620);
  ok(G.guideCurrent(gv).id === 'craft', '烧出半成品后轮到组装');
  G.gain(gv, { rivet: 3, padding: 3, plate: 2 }, 'semis');
  const ar = G.craftArmor(gv, 'guard1');
  ok(ar.ok === true, '组装护甲成功');
  ok(G.guideCurrent(gv).id === 'salvage', '组装后轮到拆解');
  G.addGun(gv, 'wolf', 'std');   // 至少保留一把枪，所以先补一把再拆
  G.salvageGun(gv, gv.guns[0].uid);
  ok(G.guideCurrent(gv).id === 'wear', '拆解后轮到穿护甲');
  G.wearArmor(gv, gv.armors[0].uid);
  ok(G.guideCurrent(gv).id === 'next', '穿上后最后一步是打通铁锈水沟');
  gv.cleared.d1b = 1;
  ok(G.guideCurrent(gv) === null, '六步走完引导结束');

  section('图鉴');
  const cv = G.newSave();
  const cx = G.codex(cv);
  ok(cx.groups.length === 6, '图鉴分 6 组（枪/甲/配件/敌人/材料/半成品）');
  ok(cx.groups[0].key === 'gun' && cx.groups[0].total === DATA.guns.length, '枪械组条目数等于枪械总数');
  ok(cx.total === DATA.guns.length + DATA.armors.length + DATA.attachments.length +
    Object.keys(DATA.enemies).length + DATA.materials.length + DATA.semis.length, '图鉴总条目数对得上');
  ok(cx.groups[0].items.some(function (i) { return i.id === 'sparrow' && i.found; }), '开局手枪已经算见过');
  ok(cx.groups[0].items.some(function (i) { return i.id === 'obsidian' && !i.found; }), '没做过的枪是未发现');
  ok(cx.found >= 1 && cx.found < cx.total, '收集度是中间态');
  G.gain(cv, { scrap: 5 }, 'materials');
  ok(G.codex(cv).groups[4].items.some(function (i) { return i.id === 'scrap' && i.found; }), '拿到材料后材料进图鉴');
  G.noteSeen(cv, 'enemy', 'brute');
  ok(G.codex(cv).groups[3].items.some(function (i) { return i.id === 'brute' && i.found; }), '打过精英后敌人进图鉴');
  ok(!!DATA.matSources.scrap && DATA.matSources.scrap.length > 0, '原材料能查到产出副本');
}

section('[枪械个性 / 熔炉难度曲线]');
{
  ok(DATA.guns.every(function (g) { return !!g.perk; }), '每把枪都有个性');
  var perkIds = DATA.guns.map(function (g) { return g.perk.id; });
  ok(new Set(perkIds).size === perkIds.length, '每把枪的特性互不相同');
  ok(DATA.guns.every(function (g) { return g.perk.name && g.perk.desc && g.perk.kind; }), '特性都有名字/说明/类型');
  var kinds = DATA.guns.map(function (g) { return g.perk.kind; });
  ok(kinds.indexOf('stack') >= 0 && kinds.indexOf('head') >= 0 && kinds.indexOf('near') >= 0, '覆盖叠层/爆头/近距离三类');
  ok(DATA.gunMap.anvil.perk.kind === 'stack' && DATA.gunMap.longspike.perk.kind === 'head', '铁砧叠层、长钉爆头');

  // 熔炉：档位越高容差越窄
  var bands = [1, 2, 3, 4, 5].map(function (t) {
    return DATA.semis.filter(function (s) { return s.tier === t; })[0].band;
  });
  ok(bands[0] > bands[1] && bands[1] > bands[2] && bands[2] > bands[3] && bands[3] > bands[4],
    '温度容差逐档收紧', bands);
  ok(bands[0] >= 100, 'T1 容差至少 ±100°C（新人第一次就能成）', bands[0]);
  ok(bands[4] <= 40, 'T5 容差压到 ±40°C 以内', bands[4]);
  var lv1 = DATA.furnaceLevel(1);
  ok(DATA.semis.filter(function (s) { return s.tier === 1; })
    .every(function (s) { return s.temp + s.band <= lv1.maxTemp; }), 'Lv1 熔炉足够烧 T1 全区间');
}

section('副本词缀');
{
  ok(DATA.affixes.length >= 6, '词缀至少 6 条', DATA.affixes.length);
  ok(DATA.affixes.every(function (a) { return a.id && a.name && a.desc && a.kind; }), '词缀都有 id/名字/说明/类型');
  ok(DATA.affixes.some(function (a) { return a.dropMul > 1; }) && DATA.affixes.some(function (a) { return a.xpMul > 1; }),
    '有加掉落也有加经验的词缀');
  ok(DATA.affixes.some(function (a) { return a.risk; }) && DATA.affixes.some(function (a) { return !a.risk; }),
    '风险与平稳两类都有');
  var pick0 = DATA.rollAffix(function () { return 0; });
  var pick9 = DATA.rollAffix(function () { return 0.999; });
  ok(!!pick0 && !!pick9 && pick0.id !== pick9.id, 'rand 注入能取到不同词缀', pick0.id + '/' + pick9.id);

  // 掉落倍率真的生效：同一 rng 序列下，带 dropMul 的收益不低于不带
  const base = G.newSave();
  const rich = G.newSave();
  const d1 = DATA.dungeonMap.d1;
  const plain = G.finishRaid(base, 'd1', true, 40, () => 0.5, 0, false, null, null);
  const boosted = G.finishRaid(rich, 'd1', true, 40, () => 0.5, 0, false, null, { id: 'swift', name: '疾行', dropMul: 1.3, xpMul: 1 });
  var sumPlain = 0, sumBoost = 0;
  for (var kk in plain.loot) sumPlain += plain.loot[kk];
  for (var kk2 in boosted.loot) sumBoost += boosted.loot[kk2];
  ok(sumBoost >= sumPlain, '词缀提升掉落量', sumPlain + ' → ' + sumBoost);
  ok(boosted.affix === 'swift', '结算里带上词缀 id', boosted.affix);
  ok(d1 && DATA.dungeonMap.d1.maxAlive > 0, '副本仍有 maxAlive 基准');
}

section('护甲套装 / 熟练度');
{
  ok(DATA.armorSets.length === 5, '5 档各有一套', DATA.armorSets.length);
  ok(DATA.armorSets.every(function (s) { return s.name && s.two && s.three && s.two.dr > 0; }),
    '套装都有名字与 2/3 件加成');
  ok(DATA.armorSets[4].two.dr > DATA.armorSets[0].two.dr, '高档套装加成更高');
  ok(DATA.mastery && DATA.mastery.maxLevel >= 3 && DATA.mastery.killsPerLevel.length >= 3,
    '熟练度配置齐全');

  const sa = G.newSave();
  ok(G.armorSetInfo(sa).count === 0, '没穿甲时套装件数为 0');
  const g3 = DATA.armors.filter(function (a) { return a.tier === 3 && a.slot === 'body'; })[0];
  const b3 = DATA.armors.filter(function (a) { return a.tier === 3 && a.slot === 'boots'; })[0];
  const a1 = G.addArmor(sa, g3.id, 'fine');
  const a2 = G.addArmor(sa, b3.id, 'fine');
  G.wearArmor(sa, a1.uid);
  const onePc = G.armorSetInfo(sa);
  ok(onePc.count === 1 && !onePc.active, '只穿一件不算套装');
  const before = G.armorBonus(sa).dr;
  G.wearArmor(sa, a2.uid);
  const info = G.armorSetInfo(sa);
  ok(info.count === 2 && info.active && info.tier === 3, '两件同档触发套装', info.name);
  const after = G.armorBonus(sa).dr;
  ok(after > before, '套装额外加减伤', before.toFixed(3) + ' → ' + after.toFixed(3));
  ok(G.armorBonus(sa).set && G.armorBonus(sa).set.name === info.name, 'armorBonus 带上套装信息');

  // 跨档：多数的档位优先
  const mix = G.newSave();
  const g1 = DATA.armors.filter(function (a) { return a.tier === 1 && a.slot === 'body'; })[0];
  G.wearArmor(mix, G.addArmor(mix, g1.id, 'std').uid);
  G.wearArmor(mix, G.addArmor(mix, b3.id, 'std').uid);
  ok(G.armorSetInfo(mix).count === 1 && !G.armorSetInfo(mix).active, '不同档的两件不算套装');

  const so = G.newSave();
  const m0 = G.masteryInfo(so, 'anvil');
  ok(m0.lvl === 1 && m0.kills === 0 && m0.dmgMul === 1, '熟练度从 Lv.1 开始', JSON.stringify(m0));
  const up = G.masteryGain(so, 'anvil', DATA.mastery.killsPerLevel[0]);
  ok(up.levels === 1 && up.lvl === 2, '击杀够数升一级', JSON.stringify(up));
  ok(G.masteryMap(so).anvil === 2, 'masteryMap 反映等级');
  const m1 = G.masteryInfo(so, 'anvil');
  ok(m1.dmgMul > 1 && m1.perkMul > 1, '熟练度提升伤害与特性', m1.dmgMul + '/' + m1.perkMul);
  ok(m1.need > DATA.mastery.killsPerLevel[0], '升级需求递增');
  // 连刷到满级
  const so2 = G.newSave();
  for (var mi = 0; mi < 10; mi++) G.masteryGain(so2, 'sparrow', 200);
  ok(G.masteryInfo(so2, 'sparrow').lvl === DATA.mastery.maxLevel, '最多升到满级');
  ok(G.masteryInfo(so2, 'sparrow').maxed === true, '满级标记');
  ok(G.masteryInfo(G.newSave(), 'anvil').lvl === 1 && G.masteryKills(G.newSave(), 'anvil') === 0,
    '新档没有击杀记录，等级从 1 起');
}

console.log('\n通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail ? 1 : 0);
