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
      armors: [],
      worn: { body: null, boots: null },   // 身上穿的两件（护甲 / 鞋）
      seenSemis: {},           // 见过的半成品（蓝图解锁用）
      mastery: {},             // 枪械熟练度：{ gunId: 击杀数 }
      uidSeq: 1,
      stats: { raids: 0, clears: 0, kills: 0, crafts: 0, salvaged: 0, elites: 0, semis: 0, armors: 0, assembled: 0 },
      talent: { lvl: 1, xp: 0 },
      coal: 0,                 // 燃料：煤块
      cleared: {},             // 每个副本通关次数（熔炉升级 / 副本解锁要用）
      furnace: { lvl: 1, temp: DATA.furnace.ambient, t: 0 },  // t = 上次记温的时间戳
      codes: {},               // 兑换码使用记录 { code: 次数 }
      seen: {},                // 图鉴：见过的枪 / 甲 / 配件 / 敌人 / 材料 { gun:{id:1}, ... }
      newbieFurnace: false,    // 第一次烧废是否已经用掉新手保护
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
    if (!save.armors) save.armors = [];
    if (!save.mastery || typeof save.mastery !== 'object') save.mastery = {};
    (save.armors || []).forEach(function (a) {
      if (!a.q) a.q = 'std';
    });
    if (!save.worn || typeof save.worn !== 'object') save.worn = { body: null, boots: null };
    if (typeof save.worn.body === 'undefined') save.worn.body = null;
    if (typeof save.worn.boots === 'undefined') save.worn.boots = null;
    if (!save.seenSemis || typeof save.seenSemis !== 'object') save.seenSemis = {};
    // 已经拿在手上的半成品也算「见过」
    DATA.semis.forEach(function (s) {
      if (count(save.semis, s.id) > 0) save.seenSemis[s.id] = 1;
    });
    if (!save.furnace || typeof save.furnace.lvl !== 'number') {
      save.furnace = { lvl: 1, temp: DATA.furnace.ambient, t: 0 };
    }
    if (typeof save.furnace.temp !== 'number') save.furnace.temp = DATA.furnace.ambient;
    if (typeof save.furnace.t !== 'number') save.furnace.t = 0;
    if (!save.codes || typeof save.codes !== 'object') save.codes = {};
    if (typeof save.stats.semis !== 'number') save.stats.semis = 0;
    if (typeof save.stats.armors !== 'number') save.stats.armors = 0;
    if (typeof save.stats.assembled !== 'number') save.stats.assembled = 0;
    if (!save.seen || typeof save.seen !== 'object') save.seen = {};
    ['gun', 'armor', 'att', 'enemy', 'mat', 'semi'].forEach(function (k) {
      if (!save.seen[k] || typeof save.seen[k] !== 'object') save.seen[k] = {};
    });
    // 已经拥有的东西也算「见过」
    (save.guns || []).forEach(function (g) { save.seen.gun[g.id] = 1; });
    (save.armors || []).forEach(function (a) { save.seen.armor[a.id] = 1; });
    DATA.materials.forEach(function (m) { if (count(save.materials, m.id) > 0) save.seen.mat[m.id] = 1; });
    DATA.semis.forEach(function (s) { if (count(save.semis, s.id) > 0) save.seen.semi[s.id] = 1; });
    DATA.attachments.forEach(function (a) { if (count(save.attachments, a.id) > 0) save.seen.att[a.id] = 1; });
    if (typeof save.newbieFurnace !== 'boolean') save.newbieFurnace = false;
    return save;
  }

  /* 图鉴：记一笔「见过」（注意：blueprint 那套用的是 markSeen，这里叫 noteSeen 免得撞名） */
  function noteSeen(save, kind, id) {
    if (!save || !id) return;
    if (!save.seen || typeof save.seen !== 'object') save.seen = {};
    if (!save.seen[kind] || typeof save.seen[kind] !== 'object') save.seen[kind] = {};
    save.seen[kind][id] = 1;
  }

  /* 图鉴汇总：{ groups:[{key,name,items:[{id,label,sub,found,tier}],found,total}], found, total } */
  function codex(save) {
    var groups = (DATA.codexGroups || []).map(function (g) {
      var items = g.list().map(function (x) {
        return {
          id: x.id, label: g.label(x), sub: g.sub(x), tier: x.tier || 0,
          found: !!(save.seen && save.seen[g.key] && save.seen[g.key][x.id])
        };
      });
      return {
        key: g.key, name: g.name, items: items,
        found: items.filter(function (i) { return i.found; }).length, total: items.length
      };
    });
    var found = 0, total = 0;
    groups.forEach(function (g) { found += g.found; total += g.total; });
    return { groups: groups, found: found, total: total };
  }

  /* 新手引导：6 步，done 全部由存档现状推导（不额外存进度） */
  function guideSteps(save) {
    var semiTotal = DATA.semis.reduce(function (n, s) { return n + count(save.semis, s.id); }, 0);
    var armorTotal = (save.armors || []).length;
    var checks = {
      clear: function () { return (save.cleared && Object.keys(save.cleared).length > 0) || save.stats.clears > 0; },
      semi: function () { return semiTotal > 0 || (save.stats.semis || 0) > 0; },
      craft: function () { return (save.stats.assembled || 0) > 0 || save.guns.length > 1 || armorTotal > 0; },
      salvage: function () { return (save.stats.salvaged || 0) > 0; },
      wear: function () { return !!(save.worn && (save.worn.body || save.worn.boots)); },
      next: function () { return !!(save.cleared && save.cleared.d1b); }
    };
    return (DATA.guideSteps || []).map(function (s) {
      return {
        id: s.id, title: s.title, label: s.label, hint: s.hint,
        route: s.route, tab: s.tab,
        done: !!(checks[s.id] && checks[s.id]())
      };
    });
  }

  /* 当前该做的那一步（全做完了返回 null） */
  function guideCurrent(save) {
    var list = guideSteps(save);
    for (var i = 0; i < list.length; i++) if (!list[i].done) return list[i];
    return null;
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
    var reward = { mats: 0, semis: 0, atts: 0, coal: 0, guns: 0, armors: 0, dungeons: 0 };
    if (def.mats) {
      DATA.materials.forEach(function (m) {
        save.materials[m.id] = Math.max(save.materials[m.id] || 0, def.mats);
        noteSeen(save, 'mat', m.id);
      });
      reward.mats = def.mats;
    }
    if (def.semis) {
      DATA.semis.forEach(function (s) {
        save.semis[s.id] = Math.max(save.semis[s.id] || 0, def.semis);
        save.seenSemis[s.id] = 1;              // 蓝图随之全部揭开
        noteSeen(save, 'semi', s.id);
      });
      reward.semis = def.semis;
    }
    if (def.atts) {
      DATA.attachments.forEach(function (a) {
        save.attachments[a.id] = Math.max(save.attachments[a.id] || 0, def.atts);
        noteSeen(save, 'att', a.id);
      });
      reward.atts = def.atts;
    }
    if (def.coal) {
      save.coal = Math.max(save.coal, def.coal);
      reward.coal = def.coal;
    }
    if (def.unlockGuns) {
      DATA.guns.forEach(function (g) {
        var owned = save.guns.some(function (x) { return x.id === g.id; });
        if (!owned) { addGun(save, g.id, def.all ? 'fine' : 'std'); reward.guns++; }
      });
    }
    if (def.unlockArmors) {
      DATA.armors.forEach(function (a) {
        var owned = save.armors.some(function (x) { return x.id === a.id; });
        if (!owned) { addArmor(save, a.id, def.all ? 'fine' : 'std'); reward.armors++; }
      });
    }
    if (def.unlockDungeons) {
      // 全解锁：把所有副本记成「已通关一次」，解锁链与周本前置一并生效
      DATA.dungeons.forEach(function (d) {
        if (!save.cleared[d.id]) { save.cleared[d.id] = 1; reward.dungeons++; }
      });
    }
    if (def.maxFurnace) {
      save.furnace.lvl = DATA.furnace.maxLevel;
      save.furnace.temp = Math.min(DATA.furnace.ambient, DATA.furnace.levels[DATA.furnace.maxLevel - 1].maxTemp);
      save.furnace.t = 0;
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
    noteSeen(save, 'gun', gunId);
    return inst;
  }

  function getGun(save, uid) {
    for (var i = 0; i < save.guns.length; i++) if (save.guns[i].uid === uid) return save.guns[i];
    return null;
  }

  /* ---------- 护甲 ---------- */
  function addArmor(save, armorId, qualityId) {
    if (!save.armors) save.armors = [];
    var inst = { uid: 'a' + (save.uidSeq++), id: armorId, q: qualityId || 'std' };
    save.armors.push(inst);
    noteSeen(save, 'armor', armorId);
    return inst;
  }

  function getArmor(save, uid) {
    for (var i = 0; i < save.armors.length; i++) if (save.armors[i].uid === uid) return save.armors[i];
    return null;
  }

  /* 穿上一件：同槽位自动换下（护甲 / 鞋各一个槽） */
  function wearArmor(save, uid) {
    var inst = getArmor(save, uid);
    if (!inst) return { ok: false, msg: '找不到这件护甲' };
    var base = DATA.armorMap[inst.id];
    if (!base) return { ok: false, msg: '护甲数据缺失' };
    if (!save.worn) save.worn = { body: null, boots: null };
    save.worn[base.slot] = inst.uid;
    return { ok: true, msg: '已穿上 ' + base.name, slot: base.slot };
  }

  function takeOffArmor(save, slot) {
    if (!save.worn) return { ok: false, msg: '没穿护甲' };
    var uid = save.worn[slot];
    if (!uid) return { ok: false, msg: '这个部位本来就是空的' };
    save.worn[slot] = null;
    return { ok: true, msg: '已脱下' };
  }

  /* 身上这套装备的总减伤 / 抗控 / 移速加成（品质也乘进去） */
  /* 护甲套装：同档位的护甲 + 鞋凑齐给额外加成 */
  function armorSetInfo(save) {
    var out = { tier: 0, count: 0, name: '', two: null, three: null, active: null, bonus: { dr: 0, ctrl: 0, spd: 0 } };
    if (!save || !save.worn) return out;
    var counts = {};
    var best = 0;
    ['body', 'boots'].forEach(function (slot) {
      var uid = save.worn[slot];
      if (!uid) return;
      var inst = getArmor(save, uid);
      if (!inst) return;
      var base = DATA.armorMap[inst.id];
      if (!base) return;
      counts[base.tier] = (counts[base.tier] || 0) + 1;
      if (base.tier > best) best = base.tier;
    });
    var tier = 0, count = 0;
    Object.keys(counts).forEach(function (t) {
      // 取件数最多（同件数取高档）的那个档位
      var n = counts[t], tt = parseInt(t, 10);
      if (n > count || (n === count && tt > tier)) { count = n; tier = tt; }
    });
    if (!tier || !count) return out;
    var set = DATA.armorSetMap[tier];
    out.tier = tier; out.count = count; out.name = set.name; out.two = set.two; out.three = set.three;
    // 注意：目前身上只有 2 个槽（护甲 + 鞋），所以套装最多按 2 件算；
    // three 保留给未来的「双护甲」扩展，先按 2 件生效。
    // 只有凑齐 2 件才真正生效
    if (count >= 2) {
      out.active = set.two;
      out.bonus = { dr: set.two.dr, ctrl: set.two.ctrl, spd: 0 };
    }
    return out;
  }

  /* ---------------- 枪械熟练度 ---------------- */
  function masteryKills(save, gunId) {
    return (save && save.mastery && save.mastery[gunId]) || 0;
  }

  /* 根据累计击杀算等级（1 起）与进度 */
  function masteryInfo(save, gunId) {
    var kills = masteryKills(save, gunId);
    var M = DATA.mastery;
    var lvl = 1, need = 0, prevNeed = 0;
    for (var i = 0; i < M.killsPerLevel.length; i++) {
      if (kills >= M.killsPerLevel[i]) { lvl = i + 2; prevNeed = M.killsPerLevel[i]; }
    }
    var maxed = lvl > M.maxLevel;
    if (maxed) { lvl = M.maxLevel; need = M.killsPerLevel[M.killsPerLevel.length - 1]; prevNeed = need; }
    else { need = M.killsPerLevel[Math.min(M.killsPerLevel.length - 1, lvl - 1)] || 0; }
    return {
      kills: kills, lvl: lvl, maxed: maxed,
      need: need, prev: prevNeed,
      dmgMul: 1 + (lvl - 1) * M.dmgPerLevel,
      perkMul: 1 + (lvl - 1) * M.perkPerLevel,
      progress: need > prevNeed ? (kills - prevNeed) / (need - prevNeed) : 1
    };
  }

  /* 记击杀：返回升级信息（跨多级也支持） */
  function masteryGain(save, gunId, kills) {
    if (!save.mastery) save.mastery = {};
    if (!gunId || !kills) return { lvl: masteryInfo(save, gunId).lvl, levels: 0 };
    var before = masteryInfo(save, gunId).lvl;
    save.mastery[gunId] = (save.mastery[gunId] || 0) + kills;
    var after = masteryInfo(save, gunId).lvl;
    return { gunId: gunId, lvl: after, levels: Math.max(0, after - before), kills: save.mastery[gunId] };
  }

  /* 给 raid 用的 {gunId: lvl} 表 */
  function masteryMap(save) {
    var out = {};
    DATA.guns.forEach(function (g) { out[g.id] = masteryInfo(save, g.id).lvl; });
    return out;
  }

  function armorBonus(save) {
    var out = { dr: 0, ctrl: 0, spd: 0, body: null, boots: null, set: null };
    if (!save || !save.worn) return out;
    ['body', 'boots'].forEach(function (slot) {
      var uid = save.worn[slot];
      if (!uid) return;
      var inst = getArmor(save, uid);
      if (!inst) return;
      var base = DATA.armorMap[inst.id];
      if (!base) return;
      var q = DATA.qualityOf(inst.q);
      // 品质只放大「防御向」的词条，不放大移速（不然高品鞋太快）
      out.dr += base.dr * q.dmgMul * 0.6 + base.dr * 0.4;
      out.ctrl += base.ctrl * q.dmgMul;
      out.spd += base.spd || 0;
      out[slot] = base;
    });
    var setInfo = armorSetInfo(save);
    if (setInfo.bonus) {
      out.dr += setInfo.bonus.dr || 0;
      out.ctrl += setInfo.bonus.ctrl || 0;
      out.spd += setInfo.bonus.spd || 0;
      out.set = setInfo;
    }
    out.dr = Math.min(0.6, out.dr);
    out.ctrl = Math.min(0.75, out.ctrl);
    out.spd = Math.min(0.3, out.spd);
    return out;
  }

  /* 组装护甲：和枪一样吃半成品 + 随机品质 */
  function canCraftArmor(save, armorId) {
    var base = DATA.armorMap[armorId];
    if (!base) return false;
    if (!blueprintOpen(save, base.recipe)) return false;
    return canAfford(save, base.recipe, 'semis');
  }

  function craftArmor(save, armorId, rng) {
    var base = DATA.armorMap[armorId];
    if (!base) return { ok: false, msg: '没有这件护甲' };
    if (!blueprintOpen(save, base.recipe)) return { ok: false, msg: '蓝图还没解锁：先搞到配方里的半成品' };
    if (!canAfford(save, base.recipe, 'semis')) {
      var miss = missing(save, base.recipe, 'semis');
      return { ok: false, msg: '半成品不足：' + miss.map(function (k) { return DATA.semiMap[k].name + '×' + base.recipe[k]; }).join('、') };
    }
    pay(save, base.recipe, 'semis');
    var q = DATA.rollQuality(rng);
    var inst = addArmor(save, armorId, q.id);
    save.stats.crafts++;
    save.stats.armors = (save.stats.armors || 0) + 1;
    save.stats.assembled = (save.stats.assembled || 0) + 1;
    return {
      ok: true, uid: inst.uid, quality: q.id,
      qualityName: q.name,
      msg: '已组装 ' + base.name + '（' + q.name + '）'
    };
  }

  /* 拆解返还：按「半成品→原材料」的账折四成，品质越高返还越多 */
  function armorValue(armorId, qualityId) {
    var base = DATA.armorMap[armorId];
    if (!base) return {};
    var q = DATA.qualityOf(qualityId);
    var out = {};
    for (var k in base.recipe) {
      var semi = DATA.semiMap[k];
      if (!semi) continue;
      var n = base.recipe[k];
      for (var m in semi.cost) {
        var raw = semi.cost[m] * n * 0.4 * q.salvageMul;
        out[m] = (out[m] || 0) + Math.max(1, Math.round(raw));
      }
    }
    return out;
  }

  function salvageArmor(save, uid) {
    var inst = getArmor(save, uid);
    if (!inst) return { ok: false, msg: '找不到这件护甲' };
    var base = DATA.armorMap[inst.id];
    var back = armorValue(inst.id, inst.q);
    for (var k in back) save.materials[k] = count(save.materials, k) + back[k];
    if (save.worn && save.worn[base.slot] === uid) save.worn[base.slot] = null;
    save.armors = save.armors.filter(function (a) { return a.uid !== uid; });
    save.stats.salvaged++;
    return { ok: true, msg: '已拆解 ' + base.name, back: back };
  }

  function count(map, id) { return (map && map[id]) || 0; }

  /* ---------- 蓝图：配方里任意一种半成品「见过」才算解锁 ---------- */
  function seenSemi(save, id) {
    return !!(save.seenSemis && save.seenSemis[id]) || count(save.semis, id) > 0;
  }

  function markSeen(save, semiId) {
    if (!save.seenSemis) save.seenSemis = {};
    save.seenSemis[semiId] = 1;
  }

  function markSeenAll(save) {
    if (!save.seenSemis) save.seenSemis = {};
    DATA.semis.forEach(function (s) { save.seenSemis[s.id] = 1; });
  }

  /* 蓝图是否解锁：配方里只要有一种半成品见过就算（见过 = 拿到过） */
  function blueprintOpen(save, recipe) {
    for (var k in recipe) {
      if (seenSemi(save, k)) return true;
    }
    return false;
  }

  /* 还差哪些半成品没见过（UI 用来提示「还差 X 种材料才知道配方」） */
  function recipeUnknown(save, recipe) {
    var miss = [];
    for (var k in recipe) if (!seenSemi(save, k)) miss.push(k);
    return miss;
  }

  /* ---------- 副本解锁：要先把更低档的副本都通关 ---------- */
  function dungeonUnlocked(save, dungeonId) {
    var d = DATA.dungeonMap[dungeonId];
    if (!d) return false;
    for (var i = 0; i < d.req.length; i++) {
      if (!save.cleared || !save.cleared[d.req[i]]) return false;
    }
    return true;
  }

  function missingReqs(save, dungeonId) {
    var d = DATA.dungeonMap[dungeonId];
    if (!d) return [];
    return d.req.filter(function (id) { return !save.cleared || !save.cleared[id]; });
  }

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
    for (var k in loot) {
      save[bag][k] = count(save[bag], k) + loot[k];
      if (bag === 'materials') noteSeen(save, 'mat', k);
      if (bag === 'semis') noteSeen(save, 'semi', k);
    }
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
    // 新手保护：从没成功烧出过半成品时，第一次烧废不扣材料
    var firstTry = !save.newbieFurnace && (save.stats.semis || 0) === 0;
    // 无论成败都吃掉原材料（失败就是这一炉废了）
    pay(save, semi.cost, 'materials');
    if (!inBand && firstTry) {
      save.newbieFurnace = true;
      Object.keys(semi.cost).forEach(function (k) {
        save.materials[k] = count(save.materials, k) + semi.cost[k];
      });
      return {
        ok: false, reason: 'temp', protected: true,
        temp: t, target: semi.temp, band: semi.band,
        msg: '温度不对（' + Math.round(t) + '°C，目标 ' + semi.temp + '±' + semi.band + '°C）—— 第一次开炉有保护，材料退回来了，调准温度再来'
      };
    }
    if (!inBand) {
      return {
        ok: false, reason: 'temp', msg: '温度不对（' + Math.round(t) + '°C，目标 ' + semi.temp + '±' + semi.band + '°C），这一炉烧废了',
        temp: t, target: semi.temp, band: semi.band, lost: true
      };
    }
    save.semis[semiId] = count(save.semis, semiId) + 1;
    save.stats.crafts++;
    save.stats.semis = (save.stats.semis || 0) + 1;
    noteSeen(save, 'semi', semiId);
    return { ok: true, msg: '已制造 ' + semi.name, temp: t, target: semi.temp };
  }

  function canCraftGun(save, gunId) {
    var gun = DATA.gunMap[gunId];
    if (!gun) return false;
    if (!blueprintOpen(save, gun.recipe)) return false;
    return canAfford(save, gun.recipe, 'semis');
  }

  function craftGun(save, gunId, rng) {
    var gun = DATA.gunMap[gunId];
    if (!gun) return { ok: false, msg: '未知枪械' };
    if (!blueprintOpen(save, gun.recipe)) return { ok: false, msg: '蓝图还没解锁：先搞到配方里的半成品' };
    if (!canAfford(save, gun.recipe, 'semis')) return { ok: false, msg: '半成品不足' };
    pay(save, gun.recipe, 'semis');
    var q = DATA.rollQuality(rng);
    var inst = addGun(save, gunId, q.id);
    save.stats.crafts++;
    save.stats.assembled = (save.stats.assembled || 0) + 1;
    return {
      ok: true,
      msg: '已组装 ' + gun.name + '（' + q.name + '）',
      uid: inst.uid, quality: q.id, qualityName: q.name
    };
  }

  function canCraftAttachment(save, attId) {
    var att = DATA.attMap[attId];
    if (!att) return false;
    if (!blueprintOpen(save, att.cost)) return false;
    if (!canAfford(save, att.cost, 'semis')) return false;
    if (att.matCost && !canAfford(save, att.matCost, 'materials')) return false;
    return true;
  }

  function craftAttachment(save, attId) {
    var att = DATA.attMap[attId];
    if (!att) return { ok: false, msg: '未知配件' };
    if (!blueprintOpen(save, att.cost)) return { ok: false, msg: '蓝图还没解锁：先搞到配方里的半成品' };
    if (!canAfford(save, att.cost, 'semis')) return { ok: false, msg: '半成品不足' };
    if (att.matCost && !canAfford(save, att.matCost, 'materials')) {
      return { ok: false, msg: '原材料不足（瞄具都要精密棱镜，去周本打巨像）' };
    }
    pay(save, att.cost, 'semis');
    if (att.matCost) pay(save, att.matCost, 'materials');
    save.attachments[attId] = count(save.attachments, attId) + 1;
    save.stats.crafts++;
    save.stats.assembled = (save.stats.assembled || 0) + 1;
    noteSeen(save, 'att', attId);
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
    if (!dungeonUnlocked(save, dungeonId)) {
      var miss = missingReqs(save, dungeonId);
      var names = miss.map(function (id) { return DATA.dungeonMap[id].name; });
      return {
        ok: false, reason: '还没解锁：先通关 ' + names.slice(0, 2).join('、') +
          (names.length > 2 ? ' 等 ' + names.length + ' 个副本' : ''), locked: true, miss: miss
      };
    }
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

  function rollLoot(dungeon, rng, dropMul) {
    rng = rng || Math.random;
    var mul = dropMul || 1;
    var loot = {};
    (dungeon.mats || []).forEach(function (id) {
      var m = DATA.matMap[id];
      var lo = dungeon.drop[0], hi = dungeon.drop[1];
      if (m.boss) { lo = Math.max(1, lo); }
      if (dungeon.boss && id === 'crystal') { hi += 2; }
      var n = randInt(rng, lo, hi);
      if (mul !== 1) n = Math.max(1, Math.round(n * mul));
      loot[id] = n;
    });
    return loot;
  }

  /* 燃料副本：只产煤，不产原材料 */
  function rollCoal(dungeon, rng) {
    if (!dungeon || !dungeon.coal) return 0;
    rng = rng || Math.random;
    return randInt(rng, dungeon.coal[0], dungeon.coal[1]);
  }

  function finishRaid(save, dungeonId, success, kills, rng, elites, bossKilled, seenEnemies, affix) {
    var d = DATA.dungeonMap[dungeonId];
    if (Array.isArray(seenEnemies)) seenEnemies.forEach(function (id) { noteSeen(save, 'enemy', id); });
    var result = { success: success, loot: {}, coal: 0, kills: kills || 0, dayAdvanced: false, xp: 0, level: (save.talent || {}).lvl || 1 };
    if (!d) return result;
    var dropMul = (affix && affix.dropMul) || 1;
    var xpMul = (affix && affix.xpMul) || 1;
    result.affix = affix ? affix.id : null;
    save.stats.kills += result.kills;
    save.stats.elites += elites || 0;
    if (success) {
      result.loot = rollLoot(d, rng, dropMul);
      gain(save, result.loot, 'materials');
      result.coal = rollCoal(d, rng);
      if (result.coal > 0) save.coal = (save.coal || 0) + result.coal;
      save.stats.clears++;
      if (!save.cleared) save.cleared = {};
      save.cleared[dungeonId] = (save.cleared[dungeonId] || 0) + 1;
      if (d.boss) save.bossClears++;
    }
    // 通关才给经验；失败也给一点（20%），避免死了毫无收获
    var xp = Math.round(raidXp(dungeonId, result.kills, elites || 0, !!bossKilled) * xpMul);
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
    gain: gain,
    /* 护甲 */
    addArmor: addArmor,
    getArmor: getArmor,
    wearArmor: wearArmor,
    takeOffArmor: takeOffArmor,
    armorBonus: armorBonus,
    armorSetInfo: armorSetInfo,
    masteryInfo: masteryInfo,
    masteryGain: masteryGain,
    masteryMap: masteryMap,
    masteryKills: masteryKills,
    canCraftArmor: canCraftArmor,
    craftArmor: craftArmor,
    armorValue: armorValue,
    salvageArmor: salvageArmor,
    /* 蓝图 / 解锁 */
    seenSemi: seenSemi,
    markSeen: markSeen,
    markSeenAll: markSeenAll,
    blueprintOpen: blueprintOpen,
    recipeUnknown: recipeUnknown,
    dungeonUnlocked: dungeonUnlocked,
    missingReqs: missingReqs,
    /* 图鉴 / 新手引导 */
    noteSeen: noteSeen,
    codex: codex,
    guideSteps: guideSteps,
    guideCurrent: guideCurrent
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GameLogic;
