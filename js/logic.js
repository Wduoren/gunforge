/* ============================================================
 * GUNFORGE · 纯逻辑层（不碰 DOM，可被 Node 直接测试）
 * 体力 / 天数 / 制造 / 拆解 / 改装 / 掉落 都在这里。
 * ============================================================ */
var GameLogic = (function () {
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function zerosFor(list) {
    var out = {};
    list.forEach(function (x) { out[x.id] = 0; });
    return out;
  }

  function newSave() {
    var save = {
      v: 2,
      stamina: DATA.staminaMax,
      day: 1,
      materials: zerosFor(DATA.materials),
      semis: zerosFor(DATA.semis),
      attachments: zerosFor(DATA.attachments),
      guns: [],
      equipped: [null, null], // 两个装备位
      uidSeq: 1,
      stats: { raids: 0, clears: 0, kills: 0, crafts: 0, salvaged: 0, elites: 0 },
      talent: { lvl: 1, xp: 0 },
      coal: 0,                 // 燃料：煤块
      cleared: {},             // 每个副本通关次数（熔炉升级要用）
      furnace: { lvl: 1, temp: DATA.furnace.ambient, t: 0 },  // t = 上次记温的时间戳
      codes: {},               // 兑换码使用记录 { code: 次数 }
      bossClears: 0,
      seenHelp: false
    };
    // 制式手枪：保证一开局就能下副本
    var starter = addGun(save, 'sparrow', 'std');
    save.equipped = [starter.uid, null];
    return save;
  }

  /* 老存档迁移：equipped 从字符串变两个槽位，枪补上品质与枪口槽 */
  function migrate(save) {
    if (!save) return save;
    if (!Array.isArray(save.equipped)) {
      save.equipped = [save.equipped || null, null];
    }
    if (save.equipped.length < 2) save.equipped.push(null);
    save.equipped = save.equipped.slice(0, 2);
    (save.guns || []).forEach(function (g) {
      if (!g.q) g.q = 'std';
      if (typeof g.optic === 'undefined') g.optic = null;
      if (typeof g.stab === 'undefined') g.stab = null;
      if (typeof g.muzzle === 'undefined') g.muzzle = null;
    });
    save.v = 2;
    if (!save.talent || typeof save.talent.lvl !== 'number') save.talent = { lvl: 1, xp: 0 };
    if (save.talent.xp == null) save.talent.xp = 0;
    if (typeof save.stats.elites !== 'number') save.stats.elites = 0;
    if (typeof save.coal !== 'number') save.coal = 0;
    if (!save.cleared || typeof save.cleared !== 'object') save.cleared = {};
    if (!save.furnace || typeof save.furnace.lvl !== 'number') {
      save.furnace = { lvl: 1, temp: DATA.furnace.ambient, t: 0 };
    }
    if (typeof save.furnace.temp !== 'number') save.furnace.temp = DATA.furnace.ambient;
    if (typeof save.furnace.t !== 'number') save.furnace.t = 0;
    if (!save.codes || typeof save.codes !== 'object') save.codes = {};
    return save;
  }

  /* ---------- 兑换码 ---------- */
  /* 返回 { ok, msg, reward:{mats,semis,atts,coal,guns}, used } */
  function redeemCode(save, raw) {
    var def = DATA.findCode(raw);
    if (!def) return { ok: false, msg: '兑换码无效' };
    var used = save.codes[def.code] || 0;
    if (!def.repeat && used > 0) {
      return { ok: false, msg: '这个兑换码已经用过了' };
    }
    var reward = { mats: 0, semis: 0, atts: 0, coal: 0, guns: 0 };
    if (def.mats) {
      DATA.materials.forEach(function (m) { save.materials[m.id] += def.mats; });
      reward.mats = def.mats;
    }
    if (def.semis) {
      DATA.semis.forEach(function (s) { save.semis[s.id] += def.semis; });
      reward.semis = def.semis;
    }
    if (def.atts) {
      DATA.attachments.forEach(function (a) { save.attachments[a.id] += def.atts; });
      reward.atts = def.atts;
    }
    if (def.coal) {
      save.coal += def.coal;
      reward.coal = def.coal;
    }
    if (def.unlockGuns) {
      DATA.guns.forEach(function (g) {
        var owned = save.guns.some(function (x) { return x.id === g.id; });
        if (!owned) { addGun(save, g.id, 'std'); reward.guns++; }
      });
    }
    save.codes[def.code] = used + 1;
    return { ok: true, msg: '已兑换：' + def.name, reward: reward, used: used + 1, def: def };
  }

  /* ---------- 天赋：通关给经验，升级小幅加移速 / 生命 / 回血 ---------- */
  var T = DATA.talent;

  function talentNeed(lvl) { return T.xpBase + (lvl - 1) * T.xpStep; }

  function talentGain(save, amount) {
    if (!save.talent) save.talent = { lvl: 1, xp: 0 };
    var t = save.talent;
    var gained = Math.max(0, Math.round(amount || 0));
    var levels = 0;
    if (gained <= 0) return { xp: t.xp, lvl: t.lvl, levels: 0, gained: 0 };
    t.xp += gained;
    while (t.lvl < T.maxLevel && t.xp >= talentNeed(t.lvl)) {
      t.xp -= talentNeed(t.lvl);
      t.lvl += 1;
      levels += 1;
    }
    if (t.lvl >= T.maxLevel) t.xp = Math.min(t.xp, talentNeed(t.lvl));
    return { xp: t.xp, lvl: t.lvl, levels: levels, gained: gained };
  }

  /* 天赋带来的实际加成（raid 用这里的结果，不直接读等级） */
  function talentBonus(save) {
    var lvl = (save && save.talent && save.talent.lvl) || 1;
    var n = lvl - 1;
    return {
      lvl: lvl,
      maxHp: DATA.playerHP + n * T.hpPerLevel,
      speedMul: 1 + n * T.speedPerLevel,
      regen: n * T.regenPerLevel
    };
  }

  /* 本次副本应给多少经验：按副本档位 + 精英击杀 + Boss */
  function raidXp(dungeonId, kills, elites, bossKilled) {
    var d = DATA.dungeonMap[dungeonId];
    if (!d) return 0;
    var base = DATA.xpByTier[d.tier] || 30;
    return Math.round(base + (elites || 0) * DATA.elite.xp + (bossKilled ? DATA.xpBossBonus : 0));
  }

  /* ---------- 基础 ---------- */
  function weekdayOf(save) {
    return (DATA.startWeekday + (save.day - 1)) % 7;
  }
  function weekdayName(save) { return DATA.weekdayNames[weekdayOf(save)]; }
  function isBossDay(save) { return DATA.bossWeekdays.indexOf(weekdayOf(save)) >= 0; }

  function addGun(save, gunId, qualityId) {
    var inst = {
      uid: 'g' + (save.uidSeq++), id: gunId,
      q: qualityId || 'std',
      optic: null, stab: null, muzzle: null
    };
    save.guns.push(inst);
    return inst;
  }

  function getGun(save, uid) {
    for (var i = 0; i < save.guns.length; i++) if (save.guns[i].uid === uid) return save.guns[i];
    return null;
  }

  function count(map, id) { return (map && map[id]) || 0; }

  /* ---------- 消耗与产出 ---------- */
  function canAfford(save, cost, bag) {
    for (var k in cost) {
      if (count(save[bag], k) < cost[k]) return false;
    }
    return true;
  }

  function pay(save, cost, bag) {
    for (var k in cost) save[bag][k] = count(save[bag], k) - cost[k];
  }

  function gain(save, loot, bag) {
    for (var k in loot) save[bag][k] = count(save[bag], k) + loot[k];
  }

  function missing(save, cost, bag) {
    var out = {};
    for (var k in cost) {
      var need = cost[k] - count(save[bag], k);
      if (need > 0) out[k] = need;
    }
    return out;
  }

  /* ---------- 熔炉 ---------- */
  function furnaceMax(save) {
    return DATA.furnaceLevel((save && save.furnace && save.furnace.lvl) || 1).maxTemp;
  }

  /* 按真实流逝时间降温，温度不会低于室温 */
  function furnaceTemp(save, now) {
    var f = save.furnace || (save.furnace = { lvl: 1, temp: DATA.furnace.ambient, t: 0 });
    var tn = typeof now === 'number' ? now : Date.now();
    if (f.t) {
      var sec = Math.max(0, (tn - f.t) / 1000);
      if (sec > 0) f.temp = Math.max(DATA.furnace.ambient, f.temp - DATA.furnace.decay * sec);
    }
    f.t = tn;
    if (f.temp > furnaceMax(save)) f.temp = furnaceMax(save);
    return f.temp;
  }

  /* 加煤：每块 +perCoal 度，最高不超过当前熔炉上限；返回实际用掉几块 */
  function addCoal(save, n, now) {
    furnaceTemp(save, now);
    var want = Math.max(0, Math.floor(n || 1));
    var cap = furnaceMax(save);
    var used = 0;
    while (used < want && save.coal > 0 && save.furnace.temp < cap) {
      save.coal -= 1;
      save.furnace.temp = Math.min(cap, save.furnace.temp + DATA.furnace.perCoal);
      used += 1;
    }
    return { ok: used > 0, used: used, temp: save.furnace.temp, coal: save.coal };
  }

  /* 升级条件：上一级要求的副本必须通关过 + 消耗煤 */
  function canUpgradeFurnace(save) {
    var lvl = save.furnace.lvl;
    if (lvl >= DATA.furnace.maxLevel) return { ok: false, reason: 'max', msg: '熔炉已到最高等级' };
    var next = DATA.furnaceLevel(lvl + 1);
    if (next.need && !(save.cleared && save.cleared[next.need] > 0)) {
      var d = DATA.dungeonMap[next.need];
      return { ok: false, reason: 'clear', need: next.need, msg: '需要先通关「' + (d ? d.name : next.need) + '」' };
    }
    if (save.coal < next.coal) {
      return { ok: false, reason: 'coal', msg: '煤块不足（需要 ' + next.coal + '）' };
    }
    return { ok: true, next: next };
  }

  function upgradeFurnace(save) {
    var r = canUpgradeFurnace(save);
    if (!r.ok) return r;
    save.coal -= r.next.coal;
    save.furnace.lvl = r.next.lvl;
    save.furnace.temp = Math.min(save.furnace.temp, r.next.maxTemp);
    save.stats.crafts++;
    return { ok: true, msg: '熔炉升级到 Lv.' + r.next.lvl + '（上限 ' + r.next.maxTemp + '°C）', lvl: r.next.lvl };
  }

  /* ---------- 制造 ---------- */
  /* 半成品要在熔炉里烧到指定温度区间：太凉烧不透、太烫直接烧废，废了材料也废了煤 */
  function craftSemi(save, semiId, temp, now) {
    var semi = DATA.semiMap[semiId];
    if (!semi) return { ok: false, msg: '未知半成品' };
    var t = typeof temp === 'number' ? temp : furnaceTemp(save, now);
    var cap = furnaceMax(save);
    if (semi.temp > cap) {
      return { ok: false, reason: 'furnace', msg: '熔炉温度上限不够（需要 ' + semi.temp + '°C，当前上限 ' + cap + '°C）' };
    }
    if (!canAfford(save, semi.cost, 'materials')) {
      return { ok: false, msg: '原材料不足' };
    }
    var dh = t - semi.temp;
    var inBand = Math.abs(dh) <= semi.band;
    // 无论成败都吃掉原材料（失败就是这一炉废了）
    pay(save, semi.cost, 'materials');
    if (!inBand) {
      return {
        ok: false, reason: 'temp', msg: '温度不对（' + Math.round(t) + '°C，目标 ' + semi.temp + '±' + semi.band + '°C），这一炉烧废了',
        temp: t, target: semi.temp, band: semi.band, lost: true
      };
    }
    save.semis[semiId] = count(save.semis, semiId) + 1;
    save.stats.crafts++;
    return { ok: true, msg: '已制造 ' + semi.name, temp: t, target: semi.temp };
  }

  function canCraftGun(save, gunId) {
    var gun = DATA.gunMap[gunId];
    return gun ? canAfford(save, gun.recipe, 'semis') : false;
  }

  function craftGun(save, gunId, rng) {
    var gun = DATA.gunMap[gunId];
    if (!gun) return { ok: false, msg: '未知枪械' };
    if (!canAfford(save, gun.recipe, 'semis')) return { ok: false, msg: '半成品不足' };
    pay(save, gun.recipe, 'semis');
    var q = DATA.rollQuality(rng);
    var inst = addGun(save, gunId, q.id);
    save.stats.crafts++;
    return {
      ok: true,
      msg: '已组装 ' + gun.name + '（' + q.name + '）',
      uid: inst.uid, quality: q.id, qualityName: q.name
    };
  }

  function canCraftAttachment(save, attId) {
    var att = DATA.attMap[attId];
    if (!att) return false;
    if (!canAfford(save, att.cost, 'semis')) return false;
    if (att.matCost && !canAfford(save, att.matCost, 'materials')) return false;
    return true;
  }

  function craftAttachment(save, attId) {
    var att = DATA.attMap[attId];
    if (!att) return { ok: false, msg: '未知配件' };
    if (!canAfford(save, att.cost, 'semis')) return { ok: false, msg: '半成品不足' };
    if (att.matCost && !canAfford(save, att.matCost, 'materials')) {
      return { ok: false, msg: '原材料不足（瞄具都要精密棱镜，去周本打巨像）' };
    }
    pay(save, att.cost, 'semis');
    if (att.matCost) pay(save, att.matCost, 'materials');
    save.attachments[attId] = count(save.attachments, attId) + 1;
    save.stats.crafts++;
    return { ok: true, msg: '已制造 ' + att.name };
  }

  /* ---------- 改装 ---------- */
  function attach(save, uid, attId) {
    var gun = getGun(save, uid);
    var att = DATA.attMap[attId];
    if (!gun || !att) return { ok: false, msg: '目标不存在' };
    if (count(save.attachments, attId) <= 0) return { ok: false, msg: '没有这个配件' };
    if (gun[att.slot]) return { ok: false, msg: '该槽位已被占用' };
    gun[att.slot] = attId;
    save.attachments[attId] = count(save.attachments, attId) - 1;
    return { ok: true, msg: '已装上 ' + att.name };
  }

  function detach(save, uid, slot) {
    var gun = getGun(save, uid);
    if (!gun || !gun[slot]) return { ok: false, msg: '槽位为空' };
    var attId = gun[slot];
    gun[slot] = null;
    save.attachments[attId] = count(save.attachments, attId) + 1;
    return { ok: true, msg: '已卸下 ' + DATA.attMap[attId].name };
  }

  function equip(save, uid, slot) {
    if (!getGun(save, uid)) return { ok: false, msg: '没有这把枪' };
    slot = slot === 1 ? 1 : 0;
    // 同一把枪不能同时占两个槽
    for (var i = 0; i < 2; i++) {
      if (i !== slot && save.equipped[i] === uid) save.equipped[i] = null;
    }
    save.equipped[slot] = uid;
    return { ok: true, msg: '已装备到 ' + (slot + 1) + ' 号位' };
  }

  function unequip(save, slot) {
    slot = slot === 1 ? 1 : 0;
    if (!save.equipped[slot]) return { ok: false, msg: '该槽位是空的' };
    save.equipped[slot] = null;
    return { ok: true, msg: '已卸下' };
  }

  /* 当前两个装备位的枪（已解算数值），空槽为 null */
  function loadout(save) {
    return [0, 1].map(function (i) {
      var inst = getGun(save, save.equipped[i]);
      return inst ? resolveGun(inst) : null;
    });
  }

  /* ---------- 枪械数值 ---------- */
  function resolveGun(inst) {
    var base = DATA.gunMap[inst.id];
    var res = clone(base);
    var q = DATA.qualityOf(inst.q);
    res.uid = inst.uid;
    res.q = q.id;
    res.quality = q;
    res.optic = inst.optic || null;
    res.stab = inst.stab || null;
    res.muzzle = inst.muzzle || null;
    res.spreadMul = 1;
    res.recoilMul = 1;
    res.zoomBonus = 1;
    [inst.optic, inst.stab, inst.muzzle].forEach(function (id) {
      if (!id || !DATA.attMap[id]) return;
      var a = DATA.attMap[id];
      res.spreadMul *= a.spreadMul || 1;
      res.recoilMul *= a.recoilMul || 1;
      res.zoomBonus *= a.zoom || 1;
    });
    res.dmg = base.dmg * q.dmgMul;
    res.spread = base.spread * res.spreadMul;
    res.recoil = base.recoil * res.recoilMul;
    res.adsZoom = base.adsZoom * res.zoomBonus;
    res.dps = Math.round((res.dmg * base.pellets * base.rpm) / 60);
    res.tier = base.tier;
    return res;
  }

  function equippedGun(save) {
    return loadout(save)[0];
  }

  /* ---------- 拆解：返还原材料 ---------- */
  function salvageValue(gunId, qualityId) {
    var gun = DATA.gunMap[gunId];
    if (!gun) return {};
    var q = DATA.qualityOf(qualityId);
    var total = {};
    for (var semiId in gun.recipe) {
      var semi = DATA.semiMap[semiId];
      var qty = gun.recipe[semiId];
      for (var matId in semi.cost) {
        total[matId] = (total[matId] || 0) + semi.cost[matId] * qty;
      }
    }
    var back = {};
    for (var m in total) {
      var n = Math.floor(total[m] * 0.4 * q.salvageMul);
      if (n > 0) back[m] = n;
    }
    return back;
  }

  function salvageGun(save, uid) {
    var inst = getGun(save, uid);
    if (!inst) return { ok: false, msg: '枪不存在' };
    if (save.guns.length <= 1) return { ok: false, msg: '至少保留一把枪' };
    var back = salvageValue(inst.id, inst.q);
    // 配件退还（三个槽位）
    var refunds = [];
    ['optic', 'stab', 'muzzle'].forEach(function (slot) {
      if (inst[slot]) {
        save.attachments[inst[slot]] = count(save.attachments, inst[slot]) + 1;
        refunds.push(DATA.attMap[inst[slot]].name);
        inst[slot] = null;
      }
    });
    gain(save, back, 'materials');
    save.guns = save.guns.filter(function (g) { return g.uid !== uid; });
    for (var i = 0; i < 2; i++) if (save.equipped[i] === uid) save.equipped[i] = null;
    save.stats.salvaged++;
    return { ok: true, msg: '已拆解，回收原材料', back: back, refunds: refunds };
  }

  /* ---------- 副本 ---------- */
  function canEnter(save, dungeonId) {
    var d = DATA.dungeonMap[dungeonId];
    if (!d) return { ok: false, reason: '未知副本' };
    if (d.boss && !isBossDay(save)) return { ok: false, reason: '周本只在周六、周日开放' };
    if (save.stamina < d.stamina) {
      return { ok: false, reason: '体力不足，需要 ' + d.stamina + ' 点（当前 ' + Math.floor(save.stamina) + '）' };
    }
    return { ok: true, dungeon: d };
  }

  function enterRaid(save, dungeonId) {
    var chk = canEnter(save, dungeonId);
    if (!chk.ok) return chk;
    save.stamina = Math.max(0, save.stamina - chk.dungeon.stamina);
    save.stats.raids++;
    return { ok: true, dungeon: chk.dungeon, stamina: save.stamina };
  }

  function randInt(rng, a, b) {
    return a + Math.floor(rng() * (b - a + 1));
  }

  function rollLoot(dungeon, rng) {
    rng = rng || Math.random;
    var loot = {};
    (dungeon.mats || []).forEach(function (id) {
      var m = DATA.matMap[id];
      var lo = dungeon.drop[0], hi = dungeon.drop[1];
      if (m.boss) { lo = Math.max(1, lo); }
      if (dungeon.boss && id === 'crystal') { hi += 2; }
      loot[id] = randInt(rng, lo, hi);
    });
    return loot;
  }

  /* 燃料副本：只产煤，不产原材料 */
  function rollCoal(dungeon, rng) {
    if (!dungeon || !dungeon.coal) return 0;
    rng = rng || Math.random;
    return randInt(rng, dungeon.coal[0], dungeon.coal[1]);
  }

  function finishRaid(save, dungeonId, success, kills, rng, elites, bossKilled) {
    var d = DATA.dungeonMap[dungeonId];
    var result = { success: success, loot: {}, coal: 0, kills: kills || 0, dayAdvanced: false, xp: 0, level: (save.talent || {}).lvl || 1 };
    if (!d) return result;
    save.stats.kills += result.kills;
    save.stats.elites += elites || 0;
    if (success) {
      result.loot = rollLoot(d, rng);
      gain(save, result.loot, 'materials');
      result.coal = rollCoal(d, rng);
      if (result.coal > 0) save.coal = (save.coal || 0) + result.coal;
      save.stats.clears++;
      if (!save.cleared) save.cleared = {};
      save.cleared[dungeonId] = (save.cleared[dungeonId] || 0) + 1;
      if (d.boss) save.bossClears++;
    }
    // 通关才给经验；失败也给一点（20%），避免死了毫无收获
    var xp = raidXp(dungeonId, result.kills, elites || 0, !!bossKilled);
    if (!success) xp = Math.round(xp * 0.2);
    var tg = talentGain(save, xp);
    result.xp = tg.gained;
    result.level = tg.lvl;
    result.levels = tg.levels;
    if (save.stamina <= 0) {
      var nd = nextDay(save);
      result.dayAdvanced = true;
      result.newDay = nd;
    }
    return result;
  }

  function nextDay(save) {
    save.day += 1;
    save.stamina = DATA.staminaMax;
    return { day: save.day, weekday: weekdayName(save) };
  }

  /* ---------- 杂项 ---------- */
  function effDmg(dmg, def) {
    return Math.max(3, dmg * (1 - Math.min(90, def) / 100));
  }

  function gunTierOf(inst) { return DATA.gunMap[inst.id].tier; }

  return {
    newSave: newSave,
    migrate: migrate,
    weekdayOf: weekdayOf,
    weekdayName: weekdayName,
    isBossDay: isBossDay,
    addGun: addGun,
    getGun: getGun,
    count: count,
    canAfford: canAfford,
    missing: missing,
    craftSemi: craftSemi,
    canCraftGun: canCraftGun,
    craftGun: craftGun,
    craftAttachment: craftAttachment,
    canCraftAttachment: canCraftAttachment,
    attach: attach,
    detach: detach,
    equip: equip,
    unequip: unequip,
    loadout: loadout,
    resolveGun: resolveGun,
    equippedGun: equippedGun,
    salvageValue: salvageValue,
    salvageGun: salvageGun,
    canEnter: canEnter,
    enterRaid: enterRaid,
    rollLoot: rollLoot,
    rollCoal: rollCoal,
    finishRaid: finishRaid,
    furnaceMax: furnaceMax,
    furnaceTemp: furnaceTemp,
    addCoal: addCoal,
    canUpgradeFurnace: canUpgradeFurnace,
    upgradeFurnace: upgradeFurnace,
    redeemCode: redeemCode,
    talentNeed: talentNeed,
    talentGain: talentGain,
    talentBonus: talentBonus,
    raidXp: raidXp,
    nextDay: nextDay,
    effDmg: effDmg,
    gunTierOf: gunTierOf,
    gain: gain
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GameLogic;
