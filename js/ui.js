/* ============================================================
 * GUNFORGE · 界面层
 * 主界面 / 制造 / 军械库 / 副本入口 / 结算
 * ============================================================ */
var UI = (function () {
  var KEY = 'gunforge.save.v0.1';
  var save = null;
  var route = 'raid';
  var craftTab = 'semi';
  var lastDungeon = null;
  var els = {};
  var bound = false;
  var autoTest = false;   // ?auto= 截图/自测模式：跳过周本日期与体力限制
var forceAffix = null;  // ?affix= 调试：强制指定本局词缀

  function $(id) { return document.getElementById(id); }
  function all(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function each(sel, fn) { all(sel).forEach(fn); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function num(n) { return Math.floor(n).toLocaleString('en-US'); }

  /* ============================================================
   * 存档
   * ============================================================ */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { }
    var s = null;
    if (raw) {
      try { s = JSON.parse(raw); } catch (e) { s = null; }
    }
    if (!s || typeof s.v !== 'number') return GameLogic.newSave();
    s = GameLogic.migrate(s);
    DATA.materials.forEach(function (m) { if (typeof s.materials[m.id] !== 'number') s.materials[m.id] = 0; });
    DATA.semis.forEach(function (m) { if (typeof s.semis[m.id] !== 'number') s.semis[m.id] = 0; });
    DATA.attachments.forEach(function (m) { if (typeof s.attachments[m.id] !== 'number') s.attachments[m.id] = 0; });
    if (!Array.isArray(s.guns)) s.guns = [];
    if (!Array.isArray(s.equipped)) s.equipped = [s.guns.length ? s.guns[0].uid : null, null];
    return s;
  }

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { }
  }

  /* ---------- 设置（灵敏度），和 raid.js 共用同一个键 ---------- */
  var SETTINGS_KEY = 'gunforge.settings.v0.1';
  var SETTINGS_DEFAULT = { sens: 1, adsSens: 0.75 };
  function loadSettings() {
    var s = { sens: SETTINGS_DEFAULT.sens, adsSens: SETTINGS_DEFAULT.adsSens };
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o.sens === 'number' && isFinite(o.sens)) s.sens = Math.min(3, Math.max(0.2, o.sens));
        if (o && typeof o.adsSens === 'number' && isFinite(o.adsSens)) s.adsSens = Math.min(1.2, Math.max(0.2, o.adsSens));
      }
    } catch (e) { }
    return s;
  }
  function saveSettings(o) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(o)); } catch (e) { }
  }

  /* ============================================================
   * 小工具
   * ============================================================ */
  function toast(msg, kind) {
    var root = $('toastRoot');
    var d = document.createElement('div');
    d.className = 'toast ' + (kind || '');
    d.textContent = msg;
    root.appendChild(d);
    setTimeout(function () {
      d.style.transition = 'opacity .3s, transform .3s';
      d.style.opacity = '0';
      d.style.transform = 'translateX(16px)';
      setTimeout(function () { d.remove(); }, 320);
    }, 2200);
  }

  function tierColor(t) { return DATA.rarityColor(t || 1); }

  function semiName(id) { return DATA.semiMap[id] ? DATA.semiMap[id].name : id; }

  function matChip(id, amount, have, bag) {
    var m = DATA.matMap[id] || DATA.semiMap[id] || DATA.attMap[id];
    var tier = m ? m.tier : 1;
    var name = m ? m.name : id;
    var okCls = '';
    var label = '';
    if (amount != null) {
      okCls = (have >= amount) ? 'ok' : 'need';
      label = ' ' + have + '/' + amount;
    }
    // 原材料 / 半成品顺手写上「去哪刷 / 用什么烧」，新人不至于卡在'这东西哪来'
    var tip = '';
    if (bag === 'materials' && DATA.matSources && DATA.matSources[id] && DATA.matSources[id].length) {
      tip = '产出：' + DATA.matSources[id].map(function (d) { return d.code + ' ' + d.name; }).join('、');
    } else if (bag === 'semis' && DATA.semiSource && DATA.semiSource[id]) {
      tip = '烧制：' + Object.keys(DATA.semiSource[id]).map(function (k) { return (DATA.matMap[k] ? DATA.matMap[k].name : k) + '×' + DATA.semiSource[id][k]; }).join('、');
    }
    return '<span class="chip ' + okCls + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '><i class="sq" style="background:' + tierColor(tier) + '"></i>' +
      esc(name) + label + (bag === 'materials' && m && m.boss ? '<span class="mat-boss-tag">BOSS</span>' : '') + '</span>';
  }

  function costChips(cost, bag) {
    var out = [];
    for (var k in cost) {
      out.push(matChip(k, cost[k], GameLogic.count(save[bag], k), bag));
    }
    return out.join('');
  }

  /* ============================================================
   * 启动
   * ============================================================ */
  function boot() {
    save = load();
    var params = new URLSearchParams(location.search);
    var autoRaid = params.get('auto');
    if (params.get('reset')) { save = GameLogic.newSave(); persist(); }
    if (params.get('mats')) {
      var v = parseInt(params.get('mats'), 10) || 0;
      DATA.materials.forEach(function (m) { save.materials[m.id] = v; });
    }
    if (params.get('semis')) {
      var v2 = parseInt(params.get('semis'), 10) || 0;
      DATA.semis.forEach(function (m) { save.semis[m.id] = v2; });
    }
    if (params.get('att')) {
      DATA.attachments.forEach(function (a) { save.attachments[a.id] = 4; });
    }
    if (params.get('day')) {
      var d = parseInt(params.get('day'), 10);
      if (d >= 1) save.day = d;
    }
    // 调试：煤块数量 / 直接点着熔炉（省得慢慢加煤）
    if (params.get('coal')) save.coal = parseInt(params.get('coal'), 10) || 0;
    if (params.get('heat')) {
      save.furnace.temp = Math.min(GameLogic.furnaceMax(save), parseInt(params.get('heat'), 10) || 0);
      save.furnace.t = Date.now();
    }
    if (params.get('furnace')) {
      save.furnace.lvl = Math.max(1, Math.min(DATA.furnace.maxLevel, parseInt(params.get('furnace'), 10) || 1));
    }
    // 调试：?grant=1 静默兑一次全解锁礼包（截图 / 试玩用）
    if (params.get('grant')) GameLogic.redeemCode(save, 'GUNFORGE');
    // 调试：?wearset=3 直接穿上一套同档护甲+鞋（验套装加成）
    if (params.get('wearset')) {
      var wT = Math.max(1, Math.min(5, parseInt(params.get('wearset'), 10) || 3));
      var wBody = DATA.armors.filter(function (a) { return a.tier === wT && a.slot === 'body'; })[0];
      var wBoot = DATA.armors.filter(function (a) { return a.tier === wT && a.slot === 'boots'; })[0];
      if (wBody) GameLogic.wearArmor(save, GameLogic.addArmor(save, wBody.id, 'fine').uid);
      if (wBoot) GameLogic.wearArmor(save, GameLogic.addArmor(save, wBoot.id, 'fine').uid);
    }
    // 调试：?affix=swift 强制本局词缀（截图 / 自测）
    if (params.get('affix') && DATA.affixMap[params.get('affix')]) forceAffix = DATA.affixMap[params.get('affix')];
    // 调试：直接落到某个页面 / 制造标签
    var pageParam = params.get('page');
    if (pageParam === 'craft' || pageParam === 'arsenal' || pageParam === 'raid') route = pageParam;
    var tabParam = params.get('tab');
    if (tabParam === 'semi' || tabParam === 'gun' || tabParam === 'armor' || tabParam === 'att') craftTab = tabParam;
    persist();

    els.topDay = $('topDay');
    els.topWeek = $('topWeek');
    els.staminaNum = $('staminaNum');
    els.staminaFill = $('staminaFill');
    els.nav = $('nav');
    els.sidebar = $('sidebar');
    els.content = $('content');

    bind();
    render();

    // 截图 / 自测用：?auto=d1 直接进入副本，?auto=boss&ads=1 直接开镜对着 Boss
    if (autoRaid) {
      autoTest = true;
      save.stamina = 999;
      save.seenHelp = true;
      persist();
      if (autoRaid === 'boss' && !GameLogic.isBossDay(save)) {
        while (!GameLogic.isBossDay(save)) save.day++;
        persist();
        renderChrome();
      }
      setTimeout(function () {
        if (autoRaid === 'boss') {
          var b = save.guns[0];
          b.id = 'obsidian';
          b.optic = 'prism4';
          b.stab = 'buffer';
          persist();
        } else if (params.get('optic')) {
          save.guns[0].optic = params.get('optic');
          persist();
        }
        if (params.get('gun') && DATA.gunMap[params.get('gun')]) {
          save.guns[0].id = params.get('gun');
          save.guns[0].optic = null;
          save.guns[0].stab = null;
          persist();
        }
        // 截图用：?optic= 指定瞄具（放在 ?gun= 之后，才不会被清空）
        if (params.get('optic')) {
          save.guns[0].optic = params.get('optic');
          persist();
        }
        // 截图用：?dual=1 再塞一把副武器，验证双枪 HUD 与切枪
        if (params.get('dual')) {
          var second = GameLogic.addGun(save, params.get('dual2') || 'wolf', 'fine');
          second.muzzle = 'comp';
          GameLogic.equip(save, second.uid, 1);
          persist();
        }
        enterDungeon(autoRaid);
        if (params.get('ads')) {
          setTimeout(function () {
            try { window.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); } catch (e) { }
          }, 900);
        }
        if (params.get('jump')) {
          setTimeout(function () {
            try { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); } catch (e) { }
          }, 1400);
        }
        // 截图用：?killpop=1 点亮击杀提示（直接改副本状态，由 HUD 自己渲染）
        if (params.get('killpop')) {
          setTimeout(function () {
            var st = Raid._state ? Raid._state() : null;
            if (st) { st.killMarkT = 6; st.streak = 3; st.streakT = 6; st.lastKillElite = false; }
          }, 1500);
        }
      }, 60);
      return;
    }

    // 开始界面（三大板块入口）：调试参数 / 指定页面时跳过
    var wantMenu = !params.get('nomenu') && !pageParam && !tabParam;

    if (!save.seenHelp && !wantMenu && !params.get('nohelp')) {
      save.seenHelp = true;
      persist();
      showHelp(true);
    }

    if (wantMenu) showStart();
    if (params.get('settings')) setTimeout(showSettings, 80);
    if (params.get('inv')) setTimeout(showInventory, 80);
    if (params.get('log')) setTimeout(showChangelog, 80);
    if (params.get('codex')) setTimeout(showCodex, 80);
    if (params.get('redeem')) setTimeout(function () {
      showRedeem(params.get('code') || '', !!params.get('go'));
    }, 80);
  }

  function bind() {
    if (bound) return;
    bound = true;

    $('nav').addEventListener('click', function (e) {
      var b = e.target.closest('[data-route]');
      if (!b) return;
      route = b.getAttribute('data-route');
      Sound.ui();
      render();
    });

    $('btnEndDay').addEventListener('click', function () {
      if (Raid.isActive()) return;
      var nd = GameLogic.nextDay(save);
      persist();
      Sound.advanceday();
      render();
      toast('进入第 ' + nd.day + ' 天 · ' + nd.weekday + '，体力已恢复', 'good');
    });

    $('btnHelp').addEventListener('click', function () { Sound.ui(); showHelp(false); });
    $('btnLog').addEventListener('click', function () { Sound.ui(); showChangelog(); });
    $('btnInv').addEventListener('click', function () { Sound.ui(); showInventory(); });
    if ($('btnCodex')) $('btnCodex').addEventListener('click', function () { Sound.ui(); showCodex(); });
    $('btnCode').addEventListener('click', function () { Sound.ui(); showRedeem(); });
    $('btnSettings').addEventListener('click', function () { Sound.ui(); showSettings(); });

    $('btnReset').addEventListener('click', function () {
      Sound.ui();
      var m = openModal(
        '<h3>重置存档</h3>' +
        '<p class="m-sub">所有材料、枪械与进度都会清空，回到第一天的制式手枪。此操作不可撤销。</p>' +
        '<div class="modal-actions">' +
        '<button class="btn" data-close="1">取消</button>' +
        '<button class="btn danger" id="resetOk">确认重置</button>' +
        '</div>'
      );
      m.querySelector('#resetOk').onclick = function () {
        save = GameLogic.newSave();
        persist();
        closeModal();
        route = 'raid';
        render();
        toast('存档已重置', 'good');
      };
    });

    els.content.addEventListener('click', onContentClick);

    // 开始界面：点板块卡片 / 按钮进入，点左上品牌图标回首页
    var startHost = $('startScreen');
    if (startHost && startHost.addEventListener) {
      startHost.addEventListener('click', function (e) {
        var lg = e.target.closest('[data-act="log"]');
        if (lg && lg.getAttribute && lg.getAttribute('data-act') === 'log') { Sound.ui(); showChangelog(); return; }
        var b = e.target.closest('[data-act="zone"]');
        if (!b) return;
        enterZone(b.getAttribute('data-zone'));
      });
    }
    try {
      var brand = document.querySelector('.brand');
      if (brand && brand.addEventListener) {
        brand.style.cursor = 'pointer';
        brand.setAttribute('title', '回到开始界面');
        brand.addEventListener('click', function () { Sound.ui(); showStart(); });
      }
    } catch (err) { }

    if ($('btnHome')) $('btnHome').addEventListener('click', function () { Sound.ui(); showStart(); });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Escape' && $('modalRoot').children.length) closeModal();
      if (!startShown) return;
      if (e.code === 'Digit1') enterZone('combat');
      if (e.code === 'Digit2') enterZone('forge');
      if (e.code === 'Digit3') enterZone('assemble');
    });

    // 鼠标滚轮切页（无锁定时）
    window.addEventListener('wheel', function () { }, { passive: true });
  }

  /* ============================================================
   * 事件分发
   * ============================================================ */
  function onContentClick(e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    var id = t.getAttribute('data-id') || t.getAttribute('data-gun');
    var uid = t.getAttribute('data-uid');
    var slot = t.getAttribute('data-slot');
    Sound.ui();

    switch (act) {
      case 'enter': enterDungeon(id); break;
      case 'zone': enterZone(id); break;
      case 'craftSemi': doCraftSemi(id); break;
      case 'coal': doAddCoal(parseInt(t.getAttribute('data-n'), 10) || 1); break;
      case 'upFurnace': doUpgradeFurnace(); break;
      case 'craftGun': doCraftGun(id); break;
      case 'craftArmor': doCraftArmor(id); break;
      case 'wear': doWearArmor(uid); break;
      case 'takeOff': doTakeOffArmor(slot); break;
      case 'salvageArmor': askSalvageArmor(uid); break;
      case 'craftAtt': doCraftAtt(id); break;
      case 'craftTab': craftTab = id; render(); break;
      case 'equip': doEquip(uid, slot === '1' ? 1 : 0); break;
      case 'salvage': askSalvage(uid); break;
      case 'slot': openSlot(uid, slot); break;
      case 'guideGo': doGuideGo(id); break;
      case 'guideHide': save.guideHidden = true; persist(); render(); break;
    }
  }

  /* 引导条的「去做」：直接把玩家送到该去的地方 */
  function doGuideGo(stepId) {
    var steps = GameLogic.guideSteps(save);
    var st = null;
    for (var i = 0; i < steps.length; i++) if (steps[i].id === stepId) st = steps[i];
    if (!st) return;
    route = st.route || 'raid';
    if (st.tab) craftTab = st.tab;
    hideStart();
    render();
    Sound.ui();
  }

  /* ============================================================
   * 顶栏 / 侧栏
   * ============================================================ */
  function renderChrome() {
    els.topDay.textContent = '第 ' + save.day + ' 天';
    els.topWeek.textContent = GameLogic.weekdayName(save);
    els.staminaNum.textContent = Math.floor(save.stamina);
    var pct = Math.max(0, Math.min(100, save.stamina / DATA.staminaMax * 100));
    els.staminaFill.style.width = pct + '%';
    els.staminaFill.parentElement.classList.toggle('low', pct <= 25);

    var items = [
      { k: 'raid', n: '突袭' },
      { k: 'craft', n: '制造' },
      { k: 'arsenal', n: '军械库' }
    ];
    els.nav.innerHTML = items.map(function (it) {
      return '<button data-route="' + it.k + '" class="' + (route === it.k ? 'on' : '') + '">' + it.n + '</button>';
    }).join('');
  }

  function renderSidebar() {
    var mats = DATA.materials.map(function (m) {
      var n = GameLogic.count(save.materials, m.id);
      return '<div class="mat-row" title="' + esc(m.desc) + '">' +
        '<div class="mat-char" style="color:' + tierColor(m.tier) + '">' + m.char + '</div>' +
        '<div class="mat-name">' + esc(m.name) + (m.boss ? '<span class="mat-boss-tag">BOSS</span>' : '') + '</div>' +
        '<div class="mat-amt ' + (n ? '' : 'zero') + '">' + num(n) + '</div>' +
        '</div>';
    }).join('');

    var semis = DATA.semis.map(function (s) {
      var n = GameLogic.count(save.semis, s.id);
      return '<div class="mat-row" title="' + esc(s.desc) + '">' +
        '<div class="mat-char" style="color:' + tierColor(s.tier) + '">' + s.char + '</div>' +
        '<div class="mat-name">' + esc(s.name) + '</div>' +
        '<div class="mat-amt ' + (n ? '' : 'zero') + '">' + num(n) + '</div>' +
        '</div>';
    }).join('');

    els.sidebar.innerHTML =
      '<div class="side-block">' +
      '<div class="side-title"><span>原材料</span><b>' + countMatTotal() + '</b></div>' + mats +
      '</div>' +
      '<div class="side-block">' +
      '<div class="side-title"><span>半成品</span><b>' + countSemiTotal() + '</b></div>' + semis +
      '</div>';
  }

  function countMatTotal() {
    var t = 0;
    for (var k in save.materials) t += save.materials[k];
    return t;
  }
  function countSemiTotal() {
    var t = 0;
    for (var k in save.semis) t += save.semis[k];
    return t;
  }

  /* ============================================================
   * 页面：突袭
   * ============================================================ */
  function renderPage() {
    var bar = guideBar();
    if (route === 'craft') els.content.innerHTML = bar + pageCraft();
    else if (route === 'arsenal') els.content.innerHTML = bar + pageArsenal();
    else els.content.innerHTML = bar + pageRaid();
    paintArts(els.content);
  }

  /* ---------- 新手引导条（新玩家第一小时的那根手指） ---------- */
  function guideBar() {
    var cur = GameLogic.guideCurrent(save);
    if (!cur || save.guideHidden) return '';
    var steps = GameLogic.guideSteps(save);
    var done = steps.filter(function (s) { return s.done; }).length;
    return '<div class="guideline">' +
      '<span class="gl-k">新手引导 <b>' + done + '/' + steps.length + '</b></span>' +
      '<span class="gl-t">' + esc(cur.title) + '</span>' +
      '<span class="gl-h">' + esc(cur.hint) + '</span>' +
      '<button class="btn primary sm" data-act="guideGo" data-id="' + cur.id + '">' + esc(cur.label) + '</button>' +
      '<button class="btn ghost sm" data-act="guideHide" title="先自己探索">收起</button>' +
      '</div>';
  }

  /* ---------- 档案（收集图鉴） ---------- */
  function showCodex() {
    var cx = GameLogic.codex(save);
    var pct = cx.total ? Math.round(cx.found / cx.total * 100) : 0;
    var body = cx.groups.map(function (g) {
      var items = g.items.map(function (it) {
        var color = it.tier ? tierColor(it.tier) : '#7f8b99';
        return '<span class="cx-item ' + (it.found ? 'found' : 'locked') + '">' +
          '<i class="sq" style="background:' + (it.found ? color : '#232b35') + '"></i>' +
          '<b>' + (it.found ? esc(it.label) : '？？？') + '</b>' +
          '<em>' + (it.found ? esc(it.sub) : '未发现') + '</em></span>';
      }).join('');
      return '<div class="cx-group">' +
        '<div class="cx-head"><b>' + g.name + '</b><span><b>' + g.found + '</b> / ' + g.total + '</span></div>' +
        '<div class="cx-list">' + items + '</div></div>';
    }).join('');
    openModal(
      '<h3>档案 · 收集图鉴</h3>' +
      '<p class="m-sub">整体收集度 <b style="color:var(--amber)">' + cx.found + ' / ' + cx.total + '</b>（' + pct + '%）· ' +
      '做过的枪、穿过的甲、打过的怪、捡过的料都会记进来；没发现的显示成问号。</p>' +
      '<div class="cx-body">' + body + '</div>' +
      '<div class="modal-actions"><button class="btn primary" data-close="1">关闭</button></div>',
      'wide'
    );
  }

  /* ---------- 枪械缩略图：engine 画好的 artwork → canvas（图片 + 数值） ---------- */

  function gunArtCanvas(id, optic, stab, muzzle, cls) {
    return '<canvas class="gthumb ' + (cls || '') + '" width="520" height="350"' +
      ' data-art="gun" data-gun="' + id + '"' +
      ' data-optic="' + (optic || '') + '" data-stab="' + (stab || '') + '"' +
      ' data-muzzle="' + (muzzle || '') + '"></canvas>';
  }

  function drawFit(cv, art, pad) {
    var g = cv.getContext('2d');
    if (!g) return;
    var W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    if (typeof pad !== 'number') pad = -0.10;
    var s = Math.min(W * (1 - pad * 2) / art.w, H * (1 - pad * 2) / art.h);
    var dw = art.w * s, dh = art.h * s;
    g.drawImage(art.canvas, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  function armorArtCanvas(a) {
    return '<canvas class="gthumb" width="520" height="350" data-art="armor"' +
      ' data-armor="' + a.id + '"></canvas>';
  }

  function paintArts(root) {
    if (!root || !root.querySelectorAll) return;
    var list;
    try { list = root.querySelectorAll('canvas[data-art="gun"]'); } catch (e) { list = null; }
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) {
        var cv = list[i];
        try {
          var id = cv.getAttribute('data-gun');
          var base = DATA.gunMap[id];
          if (!base || !Engine.buildGunArt) continue;
          var art = Engine.buildGunArt(base,
            cv.getAttribute('data-optic') || null,
            cv.getAttribute('data-stab') || null,
            cv.getAttribute('data-muzzle') || null);
          drawFit(cv, art);
        } catch (err) { }
      }
    }
    var armors;
    try { armors = root.querySelectorAll('canvas[data-art="armor"]'); } catch (e) { armors = null; }
    if (!armors || !armors.length) return;
    for (var j = 0; j < armors.length; j++) {
      try {
        var aid = armors[j].getAttribute('data-armor');
        var abase = DATA.armorMap[aid];
        if (!abase || !Engine.buildArmorArt) continue;
        drawFit(armors[j], { canvas: Engine.buildArmorArt(abase), w: 520, h: 350 }, 0.12);
      } catch (err2) { }
    }
  }

  /* ---------- 开始界面（三大板块） ---------- */

  var startShown = false;

  function zoneData() {
    var loaded = GameLogic.loadout(save);
    var semiTotal = DATA.semis.reduce(function (n, s) {
      return n + GameLogic.count(save.semis, s.id);
    }, 0);
    var matTotal = DATA.materials.reduce(function (n, m) {
      return n + GameLogic.count(save.materials, m.id);
    }, 0);
    return [
      {
        id: 'combat', badge: 'COMBAT', name: '战斗', en: 'RAID · 突袭副本',
        desc: '波次防守，每把 3~5 分钟。清空全部波次才结算材料，死了只损失体力。周末开放两档周本。',
        route: 'raid',
        go: '进入突袭',
        reqs: [
          { ok: save.stamina >= 20, text: '体力 <b>' + save.stamina + '</b> / 20 起' },
          { ok: !!loaded[0], text: '主手 <b>' + (loaded[0] ? loaded[0].name : '空') + '</b> · 副手 <b>' + (loaded[1] ? loaded[1].name : '空') + '</b>' }
        ]
      },
      {
        id: 'forge', badge: 'FORGE', name: '熔炼', en: 'SMELT · 熔炉 / 半成品',
        desc: '给熔炉加煤升温，把原材料烧成半成品。温度要落在目标区间里，烧歪了整炉废掉。',
        route: 'craft', tab: 'semi',
        go: '打开熔炉',
        reqs: [
          { ok: save.coal >= 1, text: '煤块 <b>' + save.coal + '</b> 块（去煤场刷）' },
          { ok: semiTotal > 0, text: '半成品 <b>' + semiTotal + '</b> 件 · 原材料 <b>' + matTotal + '</b>' }
        ]
      },
      {
        id: 'assemble', badge: 'ASSEMBLE', name: '组装枪械', en: 'ASSEMBLY · 制造 / 军械库',
        desc: '用半成品组装枪械、护甲与三槽位配件，在军械库装两把枪、穿护甲，拆旧件回收材料。',
        route: 'craft', tab: 'gun',
        go: '打开制造台',
        reqs: [
          { ok: semiTotal >= 5, text: '组装最低档需 <b>5</b> 种半成品（现有 <b>' + semiTotal + '</b> 件）' },
          { ok: save.guns.length > 0, text: '已有枪械 <b>' + save.guns.length + '</b> 把' },
          { ok: save.armors.length > 0, text: '已有护甲 <b>' + save.armors.length + '</b> 件' }
        ]
      }
    ];
  }

  function zoneCard(z) {
    var reqs = z.reqs.map(function (r) {
      return '<div class="req ' + (r.ok ? 'ok' : 'bad') + '"><i></i><span>' + r.text + '</span></div>';
    }).join('');
    return '<div class="szone" data-act="zone" data-zone="' + z.id + '">' +
      '<div class="szone-art"><span class="szone-badge">' + z.badge + '</span>' +
      '<canvas width="520" height="320" data-zone-art="' + z.id + '"></canvas></div>' +
      '<div class="szone-body">' +
      '<div class="szone-name">' + z.name + '<em>' + z.en + '</em></div>' +
      '<div class="szone-desc">' + z.desc + '</div>' +
      '<div class="szone-req">' + reqs + '</div>' +
      '<div class="szone-go">' +
      '<button class="btn primary sm" data-act="zone" data-zone="' + z.id + '">' + z.go + '</button>' +
      '<span class="sgo-note">' + (z.reqs.every(function (r) { return r.ok; }) ? 'READY' : '部分条件未满足') + '</span>' +
      '</div></div></div>';
  }

  function paintZones() {
    var host = $('startScreen');
    if (!host || !host.querySelectorAll) return;
    var list;
    try { list = host.querySelectorAll('canvas[data-zone-art]'); } catch (e) { return; }
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      try {
        var kind = list[i].getAttribute('data-zone-art');
        if (!Engine.zoneArt) continue;
        var art = Engine.zoneArt(kind);
        var g = list[i].getContext('2d');
        if (!g || !art) continue;
        list[i].width = art.width;
        list[i].height = art.height;
        g.drawImage(art, 0, 0);
      } catch (err) { }
    }
  }

  function showStart() {
    var host = $('startScreen');
    if (!host) return;
    var loaded = GameLogic.loadout(save);
    host.innerHTML =
      '<div class="start-top">' +
      '<div class="start-mark">GF</div>' +
      '<div>' +
      '<div class="start-title">枪匠 <span>GUNFORGE</span></div>' +
      '<div class="start-sub">PVE 收集射击 · 刷本 → 熔炼 → 组装 → 换枪变强</div>' +
      (function () {
        var cur = GameLogic.guideCurrent(save);
        if (!cur || save.guideHidden) {
          var cx0 = GameLogic.codex(save);
          return '<div class="start-guide done">六步引导已走完 · 收集度 <b>' + cx0.found + ' / ' + cx0.total + '</b> · 点「档案」随时看</div>';
        }
        return '<div class="start-guide">下一步：<b>' + esc(cur.title) + '</b> · ' + esc(cur.label) + '</div>';
      })() +
      '</div><div class="start-spacer"></div>' +
      '<div class="start-save">' +
      '<div>第 <b>' + save.day + '</b> 天 · ' + GameLogic.weekdayName(save) + ' · 体力 <b>' + Math.round(save.stamina) + '</b></div>' +
      '<div>主手 <b>' + (loaded[0] ? loaded[0].name : '空') + '</b> · 煤块 <b>' + save.coal + '</b> · 熔炉 <b>Lv.' + save.furnace.lvl + '</b></div>' +
      '</div></div>' +
      '<div class="start-zones">' + zoneData().map(zoneCard).join('') + '</div>' +
      '<div class="start-stats">' +
      '<span>通关 <b>' + (save.stats.clears || 0) + '</b> 次</span>' +
      '<span>击杀 <b>' + (save.stats.kills || 0) + '</b></span>' +
      '<span>精英 <b>' + (save.stats.elites || 0) + '</b></span>' +
      '<span>制造 <b>' + (save.stats.crafts || 0) + '</b></span>' +
      '<span>拆解 <b>' + (save.stats.salvaged || 0) + '</b></span>' +
      '<span>天赋 <b>Lv.' + save.talent.lvl + '</b></span>' +
      '</div>' +
      '<div class="start-foot">' +
      '<span>选择板块进入 · <kbd>1</kbd> 战斗 <kbd>2</kbd> 熔炼 <kbd>3</kbd> 组装</span>' +
      '<span>进度自动保存在本地浏览器 · 顶栏 ↻ 可重置 · <a class="start-link" data-act="log">更新日志</a></span>' +
      '</div>';
    host.classList.remove('hidden');
    startShown = true;
    paintZones();
  }

  function hideStart() {
    var host = $('startScreen');
    if (host) host.classList.add('hidden');
    startShown = false;
  }

  function enterZone(id) {
    var z = null;
    zoneData().forEach(function (x) { if (x.id === id) z = x; });
    if (!z) return;
    route = z.route;
    if (z.tab) craftTab = z.tab;
    hideStart();
    Sound.ui();
    render();
    // 第一次进游戏：补一次玩法说明
    if (!save.seenHelp) {
      save.seenHelp = true;
      persist();
      setTimeout(function () { showHelp(true); }, 120);
    }
  }

  function head(title, sub, hint) {
    return '<div class="page-head">' +
      '<div class="page-title">' + title + '<small>' + sub + '</small></div>' +
      '<div class="page-hint">' + (hint || '') + '</div>' +
      '</div>';
  }

  function pageRaid() {
    var bossOpen = GameLogic.isBossDay(save);
    var toBoss = daysToBoss();
    var mines = DATA.dungeons.filter(function (d) { return d.fuel; })
      .sort(function (a, b) { return a.tier - b.tier; });
    var normals = DATA.dungeons.filter(function (d) { return !d.boss && !d.fuel; })
      .sort(function (a, b) { return (a.tier - b.tier) || (a.stamina - b.stamina); });
    var bosses = DATA.dungeons.filter(function (d) { return d.boss; });

    var status = bossOpen
      ? '<b>周本开放中</b>·裂隙守卫掉棱镜碎片，熔核巨像掉精密棱镜'
      : '周本 ' + (toBoss === 1 ? '明天' : toBoss + ' 天后') + ' 开放 · 周六、周日';

    return head('突袭副本', '波次防守 · 清空全部波次才结算材料', '') +
      '<div class="statusline' + (bossOpen ? ' open' : '') + '"><i' + (bossOpen ? ' class="on"' : '') + '></i>' + status + '</div>' +
      talentBar() +
      rowGroup('材料副本', normals.length + ' 个 · 每本产 2 种原材料 · 越往下越难', normals) +
      rowGroup('燃料副本', '只产煤块（熔炉燃料）· 越难的煤场一次给得越多', mines) +
      rowGroup('周本', '仅周六、周日开放 · Boss 掉落瞄具必需材料', bosses);
  }

  /* 天赋条：通关副本涨经验，升级加一点血量/移速/回血（幅度很小） */
  function talentBar() {
    var b = GameLogic.talentBonus(save);
    var maxed = b.lvl >= DATA.talent.maxLevel;
    var need = maxed ? 0 : GameLogic.talentNeed(b.lvl);
    var pct = maxed ? 100 : Math.min(100, save.talent.xp / need * 100);
    return '<div class="talentbar">' +
      '<span class="tb-lv">天赋 <b>Lv.' + b.lvl + '</b></span>' +
      '<span class="tb-xp"><i style="width:' + pct.toFixed(1) + '%"></i></span>' +
      '<span class="tb-num">' + (maxed ? '已满级' : save.talent.xp + ' / ' + need + ' XP') + '</span>' +
      '<span class="tb-eff">生命 <b>' + b.maxHp + '</b>' +
      ' · 移动 <b>×' + b.speedMul.toFixed(3) + '</b>' +
      ' · 回血 <b>' + b.regen.toFixed(2) + '/s</b></span>' +
      '</div>';
  }

  function rowGroup(title, sub, list) {
    return '<section class="rgroup">' +
      '<div class="rgroup-head"><b>' + title + '</b><span>' + sub + '</span></div>' +
      '<div class="drows">' + list.map(dungeonRow).join('') + '</div>' +
      '</section>';
  }

  function daysToBoss() {
    for (var i = 0; i < 7; i++) {
      var wd = (GameLogic.weekdayOf(save) + i) % 7;
      if (DATA.bossWeekdays.indexOf(wd) >= 0) return i;
    }
    return 0;
  }

  function dungeonRow(d) {
    var chk = GameLogic.canEnter(save, d.id);
    var locked = chk.locked;
    var tc = tierColor(d.tier);
    var mats = d.fuel
      ? '<span class="chip"><i class="sq" style="background:#c9a15c"></i>' +
      esc(DATA.fuel.name) + ' <b style="font-family:var(--mono);color:#9fb0c2">' + d.coal[0] + '~' + d.coal[1] + '</b></span>'
      : (d.mats || []).map(function (id) {
        var m = DATA.matMap[id];
        var lo = d.drop[0], hi = d.drop[1];
        if (d.boss && id === 'crystal') hi += 2;
        return '<span class="chip"><i class="sq" style="background:' + tierColor(m.tier) + '"></i>' +
          esc(m.name) + ' <b style="font-family:var(--mono);color:#9fb0c2">' + lo + '~' + hi + '</b></span>';
      }).join('');

    var meta = '体力 <b>' + d.stamina + '</b> · ' + esc(d.time) + ' · <b>' + d.waves.length + '</b> 波' +
      (d.boss ? ' · BOSS <b>' + esc((DATA.enemies[d.bossType] || {}).name || '巨像') + '</b>' : '');

    // 未解锁时把「差哪几个副本」直接写在行里，别让人猜
    var lockNote = '';
    if (locked) {
      var miss = GameLogic.missingReqs(save, d.id);
      lockNote = '<div class="drow-lock">需先通关：' +
        miss.slice(0, 3).map(function (id) {
          return '<b>' + esc(DATA.dungeonMap[id].name) + '</b>';
        }).join('、') + (miss.length > 3 ? ' 等 ' + miss.length + ' 个' : '') + '</div>';
    }

    return '<div class="drow' + (chk.ok ? '' : ' locked') + (d.boss ? ' boss' : '') +
      '" style="--tier:' + tc + '" title="' + esc(chk.ok ? d.desc : chk.reason) + '">' +
      '<span class="drow-tier" style="color:' + tc + '">T' + d.tier + '</span>' +
      '<div><div class="drow-name">' + esc(d.name) +
      '<em>' + d.code + '</em>' +
      (/b$/.test(d.id) ? ' <span class="badge" style="color:#8ad6ff">进阶</span>' : '') +
      (d.boss ? ' <span class="badge" style="color:#ff8f9b">周本</span>' : '') + '</div>' +
      '<div class="drow-desc">' + esc(d.desc) + '</div>' + lockNote + '</div>' +
      '<div class="drow-mats">' + mats + '</div>' +
      '<div class="drow-meta">' + meta + '</div>' +
      '<button class="btn ' + (chk.ok ? 'primary' : '') + ' sm" data-act="enter" data-id="' + d.id + '"' +
      (chk.ok ? '' : ' disabled') + '>' + (chk.ok ? '进入' : (locked ? '未解锁' : '未开放')) + '</button>' +
      '</div>';
  }

  /* ============================================================
   * 页面：制造
   * ============================================================ */
  function pageCraft() {
    var tabs = [
      { k: 'semi', n: '半成品' },
      { k: 'gun', n: '枪械' },
      { k: 'armor', n: '护甲' },
      { k: 'att', n: '配件' }
    ].map(function (t) {
      return '<button data-act="craftTab" data-id="' + t.k + '" class="' + (craftTab === t.k ? 'on' : '') + '">' + t.n + '</button>';
    }).join('');

    var body = craftTab === 'gun' ? craftGuns()
      : craftTab === 'armor' ? craftArmors()
        : craftTab === 'att' ? craftAtts() : craftSemis();

    return head('制造台', '原材料 → 半成品 → 枪械 / 护甲 / 配件', '半成品库存 <b style="font-family:var(--mono)">' + countSemiTotal() + '</b>') +
      '<div class="tabs">' + tabs + '</div>' + body;
  }

  /* 按稀有度分组的通用包装：制造页三个分页都按 T1~T5 分组 */
  function byTier(list, renderFn, cls) {
    var html = '';
    for (var t = 1; t <= 5; t++) {
      var items = list.filter(function (x) { return x.tier === t; });
      if (!items.length) continue;
      html += '<div class="tgroup">' +
        '<div class="tgroup-head"><i style="background:' + tierColor(t) + '"></i>' +
        'T' + t + ' · ' + DATA.rarityName(t) + '<b>' + items.length + ' 项</b></div>' +
        '<div class="' + (cls || 'craft-list') + '">' + items.map(renderFn).join('') + '</div></div>';
    }
    return html;
  }

  function craftSemis() {
    var t = GameLogic.furnaceTemp(save);
    var cap = GameLogic.furnaceMax(save);
    function row(s) {
      var owned = GameLogic.count(save.semis, s.id);
      var can = GameLogic.canAfford(save, s.cost, 'materials');
      var okLevel = s.temp <= cap;
      var st = heatState(s, t);
      var heatTip = st === 'ok' ? '温度正好' : (st === 'cold' ? '太凉' : '太烫');
      return '<div class="crow ' + (can && okLevel && st === 'ok' ? 'ready' : '') + '" data-heat="' + s.id + '" data-state="' + st + '">' +
        '<div class="crow-icon" style="color:' + tierColor(s.tier) + '">' + s.char + '</div>' +
        '<div class="crow-main"><div class="crow-name">' + esc(s.name) +
        ' <span class="badge" style="color:' + tierColor(s.tier) + '">T' + s.tier + '</span>' +
        ' <span class="heat-chip ' + st + '">' + s.temp + '±' + s.band + '°C</span>' +
        (okLevel ? '' : ' <span class="heat-chip lock">熔炉不够热</span>') + '</div>' +
        '<div class="crow-sub">' + esc(s.desc) + '</div></div>' +
        '<div class="crow-cost">' + costChips(s.cost, 'materials') + '</div>' +
        '<div class="crow-right"><div class="owned">库存 <b>' + owned + '</b>' +
        '<em class="heat-tip">' + (okLevel ? heatTip : '上限 ' + cap + '°C') + '</em></div>' +
        '<button class="btn sm ' + (can && okLevel && st === 'ok' ? 'primary' : 'ghost') + '" data-act="craftSemi" data-id="' + s.id + '"' +
        (can && okLevel ? '' : ' disabled') + '>制造</button></div>' +
        '</div>';
    }
    return furnacePanel() + byTier(DATA.semis, row);
  }

  function perkLine(g) {
    var p = g.perk;
    if (!p) return '';
    return '<div class="perkline"><b>' + esc(p.name) + '</b><span>' + esc(p.desc) + '</span></div>';
  }

  function gunStatGrid(g) {
    return '<div class="statgrid">' +
      '<div class="stat"><span>伤害</span><b>' + g.dmg + (g.pellets > 1 ? '×' + g.pellets : '') + '</b></div>' +
      '<div class="stat"><span>射速</span><b>' + g.rpm + '</b></div>' +
      '<div class="stat"><span>弹匣</span><b>' + g.mag + '</b></div>' +
      '<div class="stat"><span>理论 DPS</span><b>' + Math.round(g.dmg * g.pellets * g.rpm / 60) + '</b></div>' +
      '<div class="stat"><span>换弹</span><b>' + g.reload.toFixed(1) + 's</b></div>' +
      '<div class="stat"><span>穿透</span><b>' + (g.pierce > 0 ? g.pierce + ' 个' : '—') + '</b></div>' +
      '</div>';
  }

  /* 蓝图没解锁时，配方一律打码：只告诉你「还差几种半成品」 */
  function blueprintBox(recipe, placeholder) {
    if (GameLogic.blueprintOpen(save, recipe)) return null;
    var miss = GameLogic.recipeUnknown(save, recipe);
    return '<div class="bp-locked"><b>蓝图未解锁</b><span>还差 ' + miss.length +
      ' 种半成品没碰过 · ' + (placeholder || '先刷到配方里的半成品才知道怎么做') + '</span></div>';
  }

  function craftGuns() {
    function card(g) {
      var owned = save.guns.filter(function (x) { return x.id === g.id; }).length;
      var can = GameLogic.canCraftGun(save, g.id);
      var bp = blueprintBox(g.recipe);
      return '<div class="gun-craft-card' + (bp ? ' locked' : '') + '">' +
        '<div class="gcc-art">' + gunArtCanvas(g.id, null, null, null) + '</div>' +
        '<div class="gcc-figure"><div class="gcc-head"><div class="gcc-name">' + esc(g.name) + '</div>' +
        '<span class="badge" style="color:' + tierColor(g.tier) + '">T' + g.tier + '</span></div>' +
        '<div class="gcc-desc">' + esc(g.desc) + '</div>' +
        perkLine(g) +
        '<div class="gcc-desc" style="color:#8b96a3">组装随机出品质：' +
        '<span style="color:#93a0ad">粗糙 ×0.85</span> / ' +
        '<span style="color:#dfe7ef">标准 ×1.0</span> / ' +
        '<span style="color:#ffc35a">精制 ×1.22</span></div></div>' +
        '<div>' + (bp || ('<div class="crow-cost" style="margin-bottom:9px">' + costChips(g.recipe, 'semis') + '</div>')) +
        gunStatGrid(g) + '</div>' +
        '<div style="text-align:right;display:flex;flex-direction:column;gap:8px;align-items:flex-end">' +
        '<div class="owned">已有 <b>' + owned + '</b></div>' +
        '<button class="btn ' + (can ? 'primary' : '') + '" data-act="craftGun" data-id="' + g.id + '"' +
        (can ? '' : ' disabled') + '>' + (bp ? '蓝图未解锁' : '组装') + '</button>' +
        '</div></div>';
    }
    return byTier(DATA.guns, card, 'craft-list gunlist');
  }

  /* ---------- 护甲：和枪一样用半成品组装，随机品质 ---------- */
  function armorStatGrid(a) {
    return '<div class="statgrid">' +
      '<div class="stat"><span>减伤</span><b>' + Math.round(a.dr * 100) + '%</b></div>' +
      '<div class="stat"><span>抗控</span><b>' + Math.round(a.ctrl * 100) + '%</b></div>' +
      '<div class="stat"><span>移速</span><b>' + (a.spd ? '+' + Math.round(a.spd * 100) + '%' : '—') + '</b></div>' +
      '<div class="stat"><span>部位</span><b>' + DATA.armorSlotName(a.slot) + '</b></div>' +
      '</div>';
  }

  function craftArmors() {
    var list = DATA.armors.slice().sort(function (a, b) {
      return (a.tier - b.tier) || (a.slot === b.slot ? 0 : a.slot === 'body' ? -1 : 1);
    });
    function card(a) {
      var owned = save.armors.filter(function (x) { return x.id === a.id; }).length;
      var can = GameLogic.canCraftArmor(save, a.id);
      var bp = blueprintBox(a.recipe, '先烧出护甲用的半成品（护板 / 衬垫 / 织层…）');
      return '<div class="gun-craft-card' + (bp ? ' locked' : '') + '">' +
        '<div class="gcc-art">' + armorArtCanvas(a) + '</div>' +
        '<div class="gcc-figure"><div class="gcc-head"><div class="gcc-name">' + esc(a.name) + '</div>' +
        '<span class="badge" style="color:' + tierColor(a.tier) + '">T' + a.tier + '</span>' +
        '<span class="badge" style="color:#8ad6ff">' + DATA.armorSlotName(a.slot) + '</span></div>' +
        '<div class="gcc-desc">' + esc(a.desc) + '</div></div>' +
        '<div>' + (bp || ('<div class="crow-cost" style="margin-bottom:9px">' + costChips(a.recipe, 'semis') + '</div>')) +
        armorStatGrid(a) + '</div>' +
        '<div style="text-align:right;display:flex;flex-direction:column;gap:8px;align-items:flex-end">' +
        '<div class="owned">已有 <b>' + owned + '</b></div>' +
        '<button class="btn ' + (can ? 'primary' : '') + '" data-act="craftArmor" data-id="' + a.id + '"' +
        (can ? '' : ' disabled') + '>' + (bp ? '蓝图未解锁' : '组装') + '</button>' +
        '</div></div>';
    }
    return byTier(list, card, 'craft-list gunlist');
  }

  function craftAtts() {
    var slotOrder = { optic: 0, stab: 1, muzzle: 2 };
    var list = DATA.attachments.slice().sort(function (a, b) {
      return (a.tier - b.tier) || (slotOrder[a.slot] - slotOrder[b.slot]);
    });

    function row(a) {
      var owned = GameLogic.count(save.attachments, a.id);
      var can = GameLogic.canCraftAttachment(save, a.id);
      var eff = [];
      if (a.spreadMul) eff.push('散布 ×' + a.spreadMul);
      if (a.recoilMul) eff.push('后坐 ×' + a.recoilMul);
      if (a.zoom) eff.push(a.zoom + '× 倍率');
      var costHtml = costChips(a.cost, 'semis') +
        (a.matCost ? costChips(a.matCost, 'materials') : '');
      var mark = a.slot === 'optic' ? '镜' : a.slot === 'stab' ? '稳' : '口';
      return '<div class="crow ' + (can ? 'ready' : '') + '">' +
        '<div class="crow-icon" style="color:' + tierColor(a.tier) + '">' + mark + '</div>' +
        '<div class="crow-main"><div class="crow-name">' + esc(a.name) +
        ' <span class="badge" style="color:' + tierColor(a.tier) + '">T' + a.tier + ' · ' + DATA.slotName(a.slot) + '</span></div>' +
        '<div class="crow-sub">' + esc(a.desc) + ' · ' + eff.join(' / ') + '</div></div>' +
        '<div class="crow-cost">' + costHtml + '</div>' +
        '<div class="crow-right"><div class="owned">库存 <b>' + owned + '</b></div>' +
        '<button class="btn sm ' + (can ? 'primary' : '') + '" data-act="craftAtt" data-id="' + a.id + '"' +
        (can ? '' : ' disabled') + '>制造</button></div></div>';
    }
    return '<div class="banner" style="margin-bottom:14px"><i class="dot"></i>瞄具影响准星与倍率，稳定件压后坐，<b>枪口件压子弹散布</b>；每把枪三槽各装一件，每档各一件。</div>' +
      byTier(list, row);
  }

  /* ============================================================
   * 页面：军械库
   * ============================================================ */
  function pageArsenal() {
    var guns = GameLogic.loadout(save);

    function slotPart(i) {
      var g = guns[i];
      var label = i === 0 ? '主手' : '副手';
      if (!g) return '<span class="eqslot empty">' + label + '：空</span>';
      var q = g.quality || { name: '', color: '' };
      return '<span class="eqslot">' + label + '：<b>' + esc(g.name) + '</b>' +
        '<span class="qbadge" style="color:' + q.color + ';border-color:' + q.color + '55">' + q.name + '</span>' +
        '<em>DPS ' + g.dps + '</em></span>';
    }

    var cards = save.guns.length ? save.guns.map(gunCard).join('') :
      '<div class="page-hint" style="padding:30px 0">军械库是空的。</div>';

    var atts = DATA.attachments.filter(function (a) {
      return GameLogic.count(save.attachments, a.id) > 0;
    }).map(function (a) {
      return '<span class="chip"><i class="sq" style="background:' + tierColor(a.tier) + '"></i>' +
        esc(a.name) + ' ×' + GameLogic.count(save.attachments, a.id) + '</span>';
    }).join('') || '<span class="chip">暂无闲置配件</span>';

    var bonus = GameLogic.armorBonus(save);
    var armorCards = save.armors.length ? save.armors.map(armorCard).join('') :
      '<div class="page-hint" style="padding:18px 0">还没做护甲。去制造台的「护甲」页，用半成品组装一件。</div>';

    return head('军械库', '两把枪 + 护甲 / 鞋，都能拆解回收', '共 ' + save.guns.length + ' 把枪 · ' + save.armors.length + ' 件护甲') +
      '<div class="equipbar">' + slotPart(0) + '<i class="sep"></i>' + slotPart(1) +
      '<span class="equipbar-hint">1 / 2 / Q 切换</span></div>' +

      '<div class="sect-head"><b>护甲</b><span>伤害减免 <b class="hl">' + Math.round(bonus.dr * 100) + '%</b>' +
      ' · 控制减免 <b class="hl">' + Math.round(bonus.ctrl * 100) + '%</b>' +
      ' · 移速 <b class="hl">+' + Math.round(bonus.spd * 100) + '%</b></span></div>' +
      '<div class="equipbar armorbar">' + armorSlotPart('body') + '<i class="sep"></i>' + armorSlotPart('boots') +
      '<span class="equipbar-hint">护甲 / 鞋各一个槽位</span></div>' +
      setBanner(bonus.set) +
      '<div class="arsenal-grid">' + armorCards + '</div>' +

      '<div class="sect-head"><b>枪械</b><span>两把枪出手前可切换，三槽位改装</span></div>' +
      '<div class="arsenal-grid">' + cards + '</div>' +

      '<div style="margin-top:26px"><div class="side-title"><span>闲置配件</span>' +
      '<b style="color:var(--amber);font-family:var(--mono)">' + DATA.attachments.reduce(function (n, a) { return n + GameLogic.count(save.attachments, a.id); }, 0) + '</b></div>' +
      '<div class="dc-mats">' + atts + '</div></div>';
  }

  /* 护甲套装：同档的护甲 + 鞋各一件 */
  function setBanner(s) {
    if (!s || !s.count) {
      return '<div class="setbar"><b>套装</b><span>同档的护甲 + 鞋各一件，凑齐给额外减伤 / 抗控</span></div>';
    }
    var b = s.bonus || {};
    return '<div class="setbar on"><b>' + esc(s.name) + '</b>' +
      '<em>' + s.count + ' / 2</em>' +
      '<span>减伤 +' + Math.round((b.dr || 0) * 100) + '% · 抗控 +' + Math.round((b.ctrl || 0) * 100) + '%' +
      '</span></div>';
  }

  /* 枪械熟练度一行 */
  function masteryLine(gunId) {
    var m = GameLogic.masteryInfo(save, gunId);
    if (!m) return '';
    var pct = m.maxed ? 100 : Math.min(100, m.kills / m.need * 100);
    return '<div class="masteryline">' +
      '<div class="ml-top"><b>熟练度 Lv.' + m.lvl + '</b>' +
      '<span>' + (m.maxed ? '已满级' : m.kills + ' / ' + m.need + ' 击杀') +
      ' · 伤害 +' + ((m.dmgMul - 1) * 100).toFixed(1) + '%' +
      ' · 特性 +' + ((m.perkMul - 1) * 100).toFixed(0) + '%</span></div>' +
      '<div class="bar-track ml-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
      '</div>';
  }

  function armorSlotPart(slot) {
    var uid = save.worn && save.worn[slot];
    var inst = uid ? GameLogic.getArmor(save, uid) : null;
    var label = DATA.armorSlotName(slot);
    if (!inst) return '<span class="eqslot empty">' + label + '：空</span>';
    var base = DATA.armorMap[inst.id];
    var q = DATA.qualityOf(inst.q);
    return '<span class="eqslot">' + label + '：<b>' + esc(base.name) + '</b>' +
      '<span class="qbadge" style="color:' + q.color + ';border-color:' + q.color + '55">' + q.name + '</span>' +
      '<em>减伤 ' + Math.round(base.dr * 100) + '% · 抗控 ' + Math.round(base.ctrl * 100) + '%</em></span>';
  }

  function armorCard(inst) {
    var base = DATA.armorMap[inst.id];
    var q = DATA.qualityOf(inst.q);
    var worn = !!(save.worn && save.worn[base.slot] === inst.uid);
    return '<div class="gcard armor-card' + (worn ? ' equipped' : '') + '">' +
      '<div class="gcard-top"><div><div class="gcard-name">' + esc(base.name) +
      ' <span class="qbadge" style="color:' + q.color + ';border-color:' + q.color + '55">' + q.name + '</span>' +
      (worn ? '<span class="equip-tag">已穿戴</span>' : '') + '</div>' +
      '<div class="gcard-desc">' + esc(base.desc) + '</div></div>' +
      '<span class="badge" style="color:' + tierColor(base.tier) + '">T' + base.tier + ' ' + DATA.rarityName(base.tier) + '</span></div>' +
      '<div class="gcard-art">' + armorArtCanvas(base) + '</div>' +
      '<div class="bars">' +
      '<div class="bar-row"><span>减伤</span><span class="bar-track"><i class="bar-fill" style="width:' + Math.min(100, base.dr * 300) + '%"></i></span><span class="bar-val">' + Math.round(base.dr * 100) + '%</span></div>' +
      '<div class="bar-row"><span>抗控</span><span class="bar-track"><i class="bar-fill cyan" style="width:' + Math.min(100, base.ctrl * 200) + '%"></i></span><span class="bar-val">' + Math.round(base.ctrl * 100) + '%</span></div>' +
      '<div class="bar-row"><span>移速</span><span class="bar-track"><i class="bar-fill cyan" style="width:' + Math.min(100, (base.spd || 0) * 500) + '%"></i></span><span class="bar-val">' + (base.spd ? '+' + Math.round(base.spd * 100) + '%' : '—') + '</span></div>' +
      '</div>' +
      '<div class="gcard-foot">' +
      '<button class="btn sm ' + (worn ? '' : 'primary') + '" data-act="wear" data-uid="' + inst.uid + '"' +
      (worn ? ' disabled' : '') + '>' + (worn ? '已穿戴' : '穿上') + '</button>' +
      (worn ? '<button class="btn sm" data-act="takeOff" data-slot="' + base.slot + '">脱下</button>' : '') +
      '<span class="spacer"></span>' +
      '<button class="btn sm danger" data-act="salvageArmor" data-uid="' + inst.uid + '">拆解</button>' +
      '</div></div>';
  }

  function gunCard(inst) {
    var g = GameLogic.resolveGun(inst);
    var slotIdx = (save.equipped || []).indexOf(inst.uid);
    var tc = tierColor(g.tier);
    var q = g.quality;

    function bar(label, pct, val, cyan) {
      pct = Math.max(3, Math.min(100, pct));
      return '<div class="bar-row"><span>' + label + '</span>' +
        '<span class="bar-track"><i class="bar-fill ' + (cyan ? 'cyan' : '') + '" style="width:' + pct + '%"></i></span>' +
        '<span class="bar-val">' + val + '</span></div>';
    }

    var slotHtml = DATA.slots.map(function (slot) {
      var filled = g[slot];
      var att = filled ? DATA.attMap[filled] : null;
      return '<div class="slot ' + (filled ? 'filled' : '') + '" data-act="slot" data-uid="' + inst.uid + '" data-slot="' + slot + '">' +
        '<span>' + DATA.slotName(slot) + '</span>' +
        '<span style="font-size:11px">' + (att ? esc(att.name) : '+ 安装') + '</span></div>';
    }).join('');

    var eqTag = slotIdx === 0 ? '<span class="equip-tag">主武器</span>' :
      slotIdx === 1 ? '<span class="equip-tag sub">副武器</span>' : '';
    var subBtn = slotIdx === 1
      ? '<button class="btn sm" data-act="equip" data-uid="' + inst.uid + '" data-slot="1" disabled>副手中</button>'
      : '<button class="btn sm" data-act="equip" data-uid="' + inst.uid + '" data-slot="1">副手</button>';
    var mainBtn = slotIdx === 0
      ? '<button class="btn sm" data-act="equip" data-uid="' + inst.uid + '" data-slot="0" disabled>主手中</button>'
      : '<button class="btn sm primary" data-act="equip" data-uid="' + inst.uid + '" data-slot="0">主手</button>';

    return '<div class="gcard ' + (slotIdx >= 0 ? 'equipped' : '') + '">' +
      '<div class="gcard-top"><div><div class="gcard-name">' + esc(g.name) +
      ' <span class="qbadge" style="color:' + q.color + ';border-color:' + q.color + '55">' + q.name + '</span>' + eqTag + '</div>' +
      '<div class="gcard-desc">' + esc(g.desc) + '</div></div>' +
      '<span class="badge" style="color:' + tc + '">T' + g.tier + ' ' + DATA.rarityName(g.tier) + '</span></div>' +
      '<div class="gcard-art">' + gunArtCanvas(inst.id, inst.optic, inst.stab, inst.muzzle) + '</div>' +
      perkLine(g) +
      '<div class="bars">' +
      bar('伤害', g.dmg * g.pellets / 2.2, Math.round(g.dmg) + (g.pellets > 1 ? '×' + g.pellets : '')) +
      bar('射速', g.rpm / 8, g.rpm, true) +
      bar('控枪', (16 - g.recoil) / 15 * 100, g.recoil.toFixed(1)) +
      bar('散布', Math.max(2, 100 - g.spread * 12), g.spread.toFixed(2) + '°') +
      '</div>' +
      masteryLine(inst.id) +
      '<div class="slots">' + slotHtml + '</div>' +
      '<div class="gcard-foot">' + mainBtn + subBtn +
      '<span class="spacer"></span>' +
      '<button class="btn sm danger" data-act="salvage" data-uid="' + inst.uid + '">拆解</button>' +
      '</div></div>';
  }

  /* ============================================================
   * 操作
   * ============================================================ */
  function enterDungeon(id) {
    var d = DATA.dungeonMap[id];
    if (!d) return;
    var bossLocked = d.boss && !GameLogic.isBossDay(save) && !autoTest;
    if (bossLocked) { toast('周本只在周六、周日开放', 'bad'); return; }
    var guns = GameLogic.loadout(save).filter(Boolean);
    if (!guns.length) { toast('没有可用的枪，先组装一把', 'bad'); route = 'craft'; render(); return; }
    if (Raid.isActive()) return;
    var r = GameLogic.enterRaid(save, id);
    if (!r.ok) { toast(r.reason, 'bad'); render(); return; }
    lastDungeon = id;
    persist();
    renderChrome();
    Raid.start(id, guns, onRaidEnd, {
      talent: GameLogic.talentBonus(save),
      armor: GameLogic.armorBonus(save),
      mastery: GameLogic.masteryMap(save),
      affixObj: forceAffix
    });
  }

  function onRaidEnd(res) {
    if (!res) { Raid.close(); render(); return; }
    if (res.aborted) {
      Raid.close();
      persist();
      render();
      toast('已离开副本，体力已消耗且没有结算', 'bad');
      return;
    }
    var r = GameLogic.finishRaid(save, res.dungeonId, res.success, res.kills, null,
      res.elites || 0, !!res.bossKilled, null, res.affix || null);
    // 枪械熟练度：把这局各枪的击杀记进存档
    var mg = [];
    if (res.killsByGun) {
      Object.keys(res.killsByGun).forEach(function (gid) {
        var r2 = GameLogic.masteryGain(save, gid, res.killsByGun[gid]);
        if (r2 && r2.levels) mg.push({ gun: gid, lvl: r2.lvl, kills: r2.kills });
      });
    }
    r.masteryUp = mg;
    lastDungeon = res.dungeonId;
    persist();
    renderChrome();
    renderSidebar();
    showResult(res, r);
  }

  function showResult(res, r) {
    var d = DATA.dungeonMap[res.dungeonId];
    var overlay = $('raidOverlay');
    var t = Math.floor(res.time);
    var timeStr = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');

    var lootHtml = '';
    if (res.success) {
      var items = [];
      for (var k in r.loot) {
        var m = DATA.matMap[k];
        items.push('<div class="loot-item"><i class="sq" style="width:8px;height:8px;border-radius:2px;background:' +
          tierColor(m.tier) + '"></i>' + esc(m.name) + ' <b>+' + r.loot[k] + '</b></div>');
      }
      if (r.coal) {
        items.push('<div class="loot-item"><i class="sq" style="width:8px;height:8px;border-radius:2px;background:#c9a15c"></i>' +
          esc(DATA.fuel.name) + ' <b>+' + r.coal + '</b></div>');
      }
      var title = (d && d.fuel) ? '获得煤块' : '获得原材料';
      var af = res.affix ? DATA.affixMap[res.affix] : null;
      if (af && (af.dropMul > 1 || af.xpMul > 1)) {
        title += ' · 词缀「' + af.name + '」';
      }
      lootHtml = '<div class="p-sec"><div class="p-sec-title">' + title + '</div><div class="loot-grid">' +
        (items.join('') || '<span class="page-hint">无</span>') + '</div></div>';
    } else {
      lootHtml = '<div class="p-sec"><div class="p-sec-title">结算</div>' +
        '<div class="page-hint">副本未清空，没有材料入账。体力已扣除。</div></div>';
    }

    var note = '';
    if (r.dayAdvanced) {
      note = '<div class="banner" style="margin-top:16px"><i class="dot"></i>体力耗尽，已进入第 ' + r.newDay.day +
        ' 天（' + r.newDay.weekday + '），体力已恢复。</div>';
    }

    var bonus = GameLogic.talentBonus(save);
    var need = save.talent.lvl >= DATA.talent.maxLevel ? 0 : GameLogic.talentNeed(save.talent.lvl);
    var xpHtml = '<div class="p-sec"><div class="p-sec-title">天赋经验</div>' +
      '<div class="xprow"><b>+' + (r.xp || 0) + ' XP</b>' +
      '<span>Lv.' + bonus.lvl +
      (need ? ' · ' + save.talent.xp + ' / ' + need : ' · 已满级') + '</span></div>' +
      (need ? '<div class="bar-track xpbar"><i style="width:' +
        Math.min(100, save.talent.xp / need * 100).toFixed(1) + '%"></i></div>' : '') +
      (r.levels ? '<div class="lvup">天赋升级！Lv.' + (bonus.lvl - r.levels) + ' → <b>Lv.' + bonus.lvl +
        '</b>（生命 ' + bonus.maxHp + ' · 移动 ×' + bonus.speedMul.toFixed(3) +
        ' · 回血 ' + bonus.regen.toFixed(2) + '/s）</div>' : '') +
      '</div>';

    // 枪械熟练度：这局每把枪的击杀与升级
    var mRows = [];
    if (res.killsByGun) {
      Object.keys(res.killsByGun).forEach(function (gid) {
        var g = DATA.gunMap[gid];
        if (!g) return;
        var info = GameLogic.masteryInfo(save, gid);
        var up = (r.masteryUp || []).filter(function (x) { return x.gun === gid; })[0];
        mRows.push('<div class="xprow"><b>' + esc(g.name) + '</b>' +
          '<span>击杀 +' + res.killsByGun[gid] + ' · Lv.' + info.lvl +
          (info.maxed ? ' 已满' : ' · ' + info.kills + ' / ' + info.need) + '</span></div>' +
          (up ? '<div class="lvup">熟练度升级！<b>Lv.' + up.lvl + '</b>（伤害 +' +
            ((info.dmgMul - 1) * 100).toFixed(1) + '% · 特性 +' + ((info.perkMul - 1) * 100).toFixed(0) + '%）</div>' : ''));
      });
    }
    var masteryHtml = mRows.length
      ? '<div class="p-sec"><div class="p-sec-title">枪械熟练度</div>' + mRows.join('') + '</div>' : '';

    overlay.innerHTML = '<div class="panel">' +
      '<div class="result-big ' + (res.success ? 'ok' : 'no') + '">' + (res.success ? '副本完成' : '挑战失败') + '</div>' +
      '<div class="p-sub">' + esc(d.name) + ' · 清空 ' + d.waves.length + ' 波' +
      (d.boss ? ' · BOSS 已击杀' : '') + '</div>' +
      '<div class="result-meta">' +
      '<span>击杀 <b>' + res.kills + '</b></span>' +
      (res.elites ? '<span>精英 <b>' + res.elites + '</b></span>' : '') +
      (res.headshots ? '<span>爆头 <b>' + res.headshots + '</b></span>' : '') +
      '<span>用时 <b>' + timeStr + '</b></span>' +
      '<span>体力 <b>' + Math.floor(save.stamina) + ' / ' + DATA.staminaMax + '</b></span>' +
      '</div>' +
      lootHtml + xpHtml + masteryHtml + note +
      '<div class="p-actions">' +
      '<button class="btn" id="rsBack">返回基地</button>' +
      '<button class="btn primary" id="rsRetry">再来一次</button>' +
      '</div></div>';
    overlay.classList.remove('hidden');
    Sound.resume();

    $('rsBack').onclick = function () {
      Raid.close();
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      render();
    };
    $('rsRetry').onclick = function () {
      var chk = GameLogic.canEnter(save, res.dungeonId);
      if (!chk.ok) { toast(chk.reason, 'bad'); return; }
      var gs = GameLogic.loadout(save).filter(Boolean);
      if (!gs.length) { toast('没有可用的枪', 'bad'); return; }
      var rr = GameLogic.enterRaid(save, res.dungeonId);
      if (!rr.ok) { toast(rr.reason, 'bad'); return; }
      persist();
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      Raid.close();
      renderChrome();
      Raid.start(res.dungeonId, gs, onRaidEnd, { talent: GameLogic.talentBonus(save), armor: GameLogic.armorBonus(save) });
    };
  }

  function doCraftSemi(id) {
    var semi = DATA.semiMap[id];
    var t = GameLogic.furnaceTemp(save);
    var r = GameLogic.craftSemi(save, id, t);
    if (!r.ok) {
      persist();
      if (r.protected) { Sound.ui(); toast(r.msg, 'good'); render(); return; }
      if (r.lost) { Sound.hurt(); toast(r.msg, 'bad'); render(); return; }
      toast(r.msg, 'bad');
      return;
    }
    persist();
    Sound.craft();
    toast(r.msg + '（' + Math.round(r.temp) + '°C）', 'good');
    render();
  }

  /* ---------- 熔炉面板 ---------- */
  var furnaceTimer = null;

  function stopFurnaceTick() {
    if (furnaceTimer) { clearInterval(furnaceTimer); furnaceTimer = null; }
  }

  function heatState(s, t) {
    var d = t - s.temp;
    if (Math.abs(d) <= s.band) return 'ok';
    return d < 0 ? 'cold' : 'hot';
  }

  function furnacePanel() {
    var f = save.furnace;
    var lv = DATA.furnaceLevel(f.lvl);
    var t = GameLogic.furnaceTemp(save);
    var up = GameLogic.canUpgradeFurnace(save);
    var next = DATA.furnaceLevel(Math.min(DATA.furnace.maxLevel, f.lvl + 1));
    var lo = DATA.furnace.ambient, pct = Math.max(0, Math.min(100, (t - lo) / (lv.maxTemp - lo) * 100));
    var upText = f.lvl >= DATA.furnace.maxLevel
      ? '已满级'
      : (up.ok ? '升级（' + next.coal + ' 煤）' : (up.reason === 'clear' ? '需通关 ' + (DATA.dungeonMap[next.need] ? DATA.dungeonMap[next.need].name : next.need) : '煤块不足 ' + next.coal));

    return '<div class="furnace">' +
      '<div class="fu-head">' +
      '<div class="fu-title">熔炉 <b>Lv.' + f.lvl + '</b><em>上限 ' + lv.maxTemp + '°C</em></div>' +
      '<div class="fu-coal">煤块 <b id="fCoal">' + save.coal + '</b></div>' +
      '</div>' +
      '<div class="fu-gauge"><i id="fFill" style="width:' + pct.toFixed(1) + '%"></i>' +
      '<span class="fu-mark" style="left:' + ((620 - lo) / (lv.maxTemp - lo) * 100).toFixed(1) + '%"></span>' +
      '<span class="fu-mark" style="left:' + ((950 - lo) / (lv.maxTemp - lo) * 100).toFixed(1) + '%"></span>' +
      '<span class="fu-mark" style="left:' + ((1180 - lo) / (lv.maxTemp - lo) * 100).toFixed(1) + '%"></span>' +
      '<span class="fu-mark" style="left:' + ((1450 - lo) / (lv.maxTemp - lo) * 100).toFixed(1) + '%"></span>' +
      '</div>' +
      '<div class="fu-row">' +
      '<span class="fu-temp"><b id="fTemp">' + Math.round(t) + '</b> °C</span>' +
      '<span class="fu-hint">加煤升温，温度会慢慢回落；越高档的半成品越难烧</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn ghost sm" data-act="coal" data-n="1"' + (save.coal > 0 && t < lv.maxTemp ? '' : ' disabled') + '>+1 煤</button>' +
      '<button class="btn ghost sm" data-act="coal" data-n="5"' + (save.coal > 0 && t < lv.maxTemp ? '' : ' disabled') + '>+5 煤</button>' +
      '<button class="btn sm ' + (up.ok ? 'primary' : '') + '" data-act="upFurnace"' + (up.ok ? '' : ' disabled') + '>' + upText + '</button>' +
      '</div>' +
      '<div class="fu-note">' + (up.ok ? '升级后可烧更高档半成品' :
        (up.reason === 'max' ? '熔炉已到最高等级' :
          (up.reason === 'clear' ? '想升级熔炉：先通关「' + (DATA.dungeonMap[next.need] ? DATA.dungeonMap[next.need].name : next.need) + '」' : '想升级熔炉：再攒 ' + (next.coal - save.coal) + ' 块煤'))) + '</div>' +
      '</div>';
  }

  function updateFurnaceDom() {
    var f = save.furnace;
    var lv = DATA.furnaceLevel(f.lvl);
    var t = GameLogic.furnaceTemp(save);
    var lo = DATA.furnace.ambient;
    var tv = $('fTemp'), fill = $('fFill'), cv = $('fCoal');
    if (tv) tv.textContent = Math.round(t);
    if (fill) fill.style.width = Math.max(0, Math.min(100, (t - lo) / (lv.maxTemp - lo) * 100)).toFixed(1) + '%';
    if (cv) cv.textContent = save.coal;
    each('[data-heat]', function (row) {
      var id = row.getAttribute('data-heat');
      var s = DATA.semiMap[id];
      if (!s) return;
      var st = heatState(s, t);
      row.setAttribute('data-state', st);
      var btn = row.querySelector('button[data-act="craftSemi"]');
      if (btn) {
        var canMat = GameLogic.canAfford(save, s.cost, 'materials');
        var okLevel = s.temp <= lv.maxTemp;
        btn.disabled = !canMat || !okLevel;
        var wantPrimary = canMat && okLevel && st === 'ok';
        btn.className = 'btn sm' + (wantPrimary ? ' primary' : ' ghost');
      }
    });
  }

  function startFurnaceTick() {
    stopFurnaceTick();
    furnaceTimer = setInterval(function () {
      if (route !== 'craft' || craftTab !== 'semi') { stopFurnaceTick(); return; }
      updateFurnaceDom();
    }, 500);
  }

  function doAddCoal(n) {
    var r = GameLogic.addCoal(save, n);
    if (!r.ok) { toast(save.coal <= 0 ? '没有煤块了，去煤场刷' : '温度已经到熔炉上限了', 'bad'); return; }
    persist();
    Sound.craft();
    updateFurnaceDom();
    toast('+ ' + r.used + ' 块煤 · ' + Math.round(r.temp) + '°C', 'good');
  }

  function doUpgradeFurnace() {
    var r = GameLogic.upgradeFurnace(save);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.craft();
    toast(r.msg, 'good');
    render();
  }

  function doCraftGun(id) {
    var g = DATA.gunMap[id];
    var name = g ? g.name : '';
    var r = GameLogic.craftGun(save, id);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.craft();
    var q = DATA.qualityOf(r.quality);
    toast('已组装 ' + name + '（' + q.name + '）· 去军械库装备', 'good');
    render();
  }

  function doCraftAtt(id) {
    var a = DATA.attMap[id];
    var r = GameLogic.craftAttachment(save, id);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.craft();
    toast('已制造 ' + (a ? a.name : ''), 'good');
    render();
  }

  function doCraftArmor(id) {
    var base = DATA.armorMap[id];
    var r = GameLogic.craftArmor(save, id);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.craft();
    toast('已组装 ' + (base ? base.name : '护甲') + '（' + r.qualityName + '）· 去军械库穿上', 'good');
    render();
  }

  function doWearArmor(uid) {
    var r = GameLogic.wearArmor(save, uid);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.ui();
    toast(r.msg, 'good');
    render();
  }

  function doTakeOffArmor(slot) {
    var r = GameLogic.takeOffArmor(save, slot);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    toast(r.msg, 'good');
    render();
  }

  function askSalvageArmor(uid) {
    var inst = GameLogic.getArmor(save, uid);
    if (!inst) return;
    var base = DATA.armorMap[inst.id];
    var back = GameLogic.armorValue(inst.id, inst.q);
    var qb = DATA.qualityOf(inst.q);
    var rows = Object.keys(back).map(function (k) {
      var m = DATA.matMap[k];
      return '<div class="loot-item"><i class="sq" style="width:8px;height:8px;border-radius:2px;background:' +
        tierColor(m.tier) + '"></i>' + esc(m.name) + ' <b>+' + back[k] + '</b></div>';
    }).join('');
    var modal = openModal(
      '<h3>拆解 ' + esc(base.name) +
      ' <span class="qbadge" style="color:' + qb.color + ';border-color:' + qb.color + '55">' + qb.name + '</span></h3>' +
      '<p class="m-sub">护甲拆回的是<b>原材料</b>（约四成，品质越高返还越多），半成品不会退。</p>' +
      '<div class="p-sec"><div class="p-sec-title">返还原材料</div>' +
      '<div class="loot-grid">' + (rows || '<div class="loot-item">这件护甲拆不出东西</div>') + '</div></div>' +
      '<div class="modal-actions"><button class="btn" data-close="1">再想想</button>' +
      '<button class="btn danger" id="armorSalvageOk">确定拆解</button></div>'
    );
    modal.querySelector('#armorSalvageOk').onclick = function () { doSalvageArmor(uid); };
  }

  function doSalvageArmor(uid) {
    var r = GameLogic.salvageArmor(save, uid);
    closeModal();
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.craft();
    toast(r.msg + '（返还约四成原材料）', 'good');
    render();
  }

  function doEquip(uid, slot) {
    var r = GameLogic.equip(save, uid, slot || 0);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    persist();
    Sound.ui();
    toast(r.msg, 'good');
    render();
  }

  /* ---------- 改装 ---------- */
  function openSlot(uid, slot) {
    var inst = GameLogic.getGun(save, uid);
    if (!inst) return;
    var g = GameLogic.resolveGun(inst);
    var cur = inst[slot];
    var label = DATA.slotName(slot);
    var hint = slot === 'optic'
      ? '瞄具决定开镜倍率与准星，装上之后枪模会顶上一具镜。'
      : slot === 'stab'
        ? '稳定件降低后坐，枪上加托垫/制退器之类。'
        : '枪口件专门压制子弹散布（移动、连射时更明显），也会稍微影响后坐。';
    var html = '<h3>' + esc(g.name) + ' · ' + label + '</h3>' +
      '<p class="m-sub">' + hint + '</p>';

    if (cur) {
      var a = DATA.attMap[cur];
      html += '<div class="att-option" data-detach="' + slot + '">' +
        '<div><div class="att-name">' + esc(a.name) + '</div>' +
        '<div class="att-desc">' + esc(a.desc) + '</div></div>' +
        '<div class="att-right"><span class="badge" style="color:var(--amber)">卸下</span></div></div>';
    }

    var avail = DATA.attachments.filter(function (a) {
      return a.slot === slot && GameLogic.count(save.attachments, a.id) > 0;
    });
    if (!avail.length) {
      html += '<div class="page-hint" style="padding:12px 0">库存里没有可用的' + label + '。' +
        (slot === 'optic' ? '低档瞄具要棱镜碎片（打低阶周本裂隙守卫），高档要精密棱镜（打熔核巨像）。' : '') + '</div>';
    } else {
      html += avail.map(function (a) {
        var eff = [];
        if (a.spreadMul) eff.push('散布 ×' + a.spreadMul);
        if (a.recoilMul) eff.push('后坐 ×' + a.recoilMul);
        if (a.zoom) eff.push(a.zoom + '×');
        return '<div class="att-option" data-att="' + a.id + '">' +
          '<div><div class="att-name">' + esc(a.name) + '</div>' +
          '<div class="att-desc">' + esc(a.desc) + ' · ' + eff.join(' / ') + '</div></div>' +
          '<div class="att-right"><span class="owned">库存 <b>' + GameLogic.count(save.attachments, a.id) + '</b></span></div>' +
          '</div>';
      }).join('');
    }

    html += '<div class="modal-actions"><button class="btn" data-close="1">关闭</button></div>';
    var modal = openModal(html, uid);
    modal.addEventListener('click', function (e) {
      var det = e.target.closest('[data-detach]');
      if (det) {
        var r = GameLogic.detach(save, uid, det.getAttribute('data-detach'));
        if (!r.ok) { toast(r.msg, 'bad'); return; }
        persist(); Sound.ui(); closeModal(); toast(r.msg, 'good'); render();
        return;
      }
      var opt = e.target.closest('[data-att]');
      if (opt) {
        var rr = GameLogic.attach(save, uid, opt.getAttribute('data-att'));
        if (!rr.ok) { toast(rr.msg, 'bad'); return; }
        persist(); Sound.ui(); closeModal(); toast(rr.msg, 'good'); render();
      }
    });
  }

  /* ---------- 拆解 ---------- */
  function askSalvage(uid) {
    var inst = GameLogic.getGun(save, uid);
    if (!inst) return;
    var g = DATA.gunMap[inst.id];
    var back = GameLogic.salvageValue(inst.id, inst.q);
    var qb = DATA.qualityOf(inst.q);
    var rows = Object.keys(back).map(function (k) {
      var m = DATA.matMap[k];
      return '<div class="loot-item"><i class="sq" style="width:8px;height:8px;border-radius:2px;background:' +
        tierColor(m.tier) + '"></i>' + esc(m.name) + ' <b>+' + back[k] + '</b></div>';
    }).join('');

    var extra = '';
    ['optic', 'stab', 'muzzle'].forEach(function (s) {
      if (inst[s]) extra += '装了' + DATA.slotName(s) + '「' + DATA.attMap[inst[s]].name + '」，会退回配件库存。';
    });

    var m = openModal('<h3>拆解 ' + esc(g.name) + ' <span class="qbadge" style="color:' + qb.color + ';border-color:' + qb.color + '55">' + qb.name + '</span></h3>' +
      '<p class="m-sub">拆解只返还<strong>原材料</strong>（约四成，品质越高返还越多），不会退回半成品。' + extra + '此操作不可撤销。</p>' +
      '<div class="p-sec"><div class="p-sec-title">回收原材料</div><div class="loot-grid">' + (rows || '无') + '</div></div>' +
      '<div class="modal-actions"><button class="btn" data-close="1">取消</button>' +
      '<button class="btn danger" id="salvOk">确认拆解</button></div>');

    m.querySelector('#salvOk').onclick = function () {
      var r = GameLogic.salvageGun(save, uid);
      if (!r.ok) { toast(r.msg, 'bad'); closeModal(); return; }
      persist();
      Sound.craft();
      closeModal();
      var msg = '已拆解，回收 ' + Object.keys(r.back).map(function (k) { return DATA.matMap[k].name + '×' + r.back[k]; }).join('、');
      if (r.refunds.length) msg += '；配件退回：' + r.refunds.join('、');
      toast(msg, 'good');
      render();
    };
  }

  /* ============================================================
   * 模态
   * ============================================================ */
  function openModal(html, cls) {
    var root = $('modalRoot');
    root.innerHTML = '<div class="modal-mask"><div class="modal ' + (cls || '') + '">' + html + '</div></div>';
    var mask = root.querySelector('.modal-mask');
    mask.addEventListener('click', function (e) {
      if (e.target === mask) closeModal();
      if (e.target.closest('[data-close]')) closeModal();
    });
    return root.querySelector('.modal');
  }

  function closeModal() { $('modalRoot').innerHTML = ''; }

  function showInventory() {
    var mats = DATA.materials.map(function (m) {
      var n = GameLogic.count(save.materials, m.id);
      return '<div class="mat-row" title="' + esc(m.desc) + '">' +
        '<div class="mat-char" style="color:' + tierColor(m.tier) + '">' + m.char + '</div>' +
        '<div class="mat-name">' + esc(m.name) + (m.boss ? '<span class="mat-boss-tag">BOSS</span>' : '') + '</div>' +
        '<div class="mat-amt ' + (n ? '' : 'zero') + '">' + num(n) + '</div></div>';
    }).join('');
    var semis = DATA.semis.map(function (s) {
      var n = GameLogic.count(save.semis, s.id);
      return '<div class="mat-row" title="' + esc(s.desc) + '">' +
        '<div class="mat-char" style="color:' + tierColor(s.tier) + '">' + s.char + '</div>' +
        '<div class="mat-name">' + esc(s.name) + '</div>' +
        '<div class="mat-amt ' + (n ? '' : 'zero') + '">' + num(n) + '</div></div>';
    }).join('');

    openModal(
      '<h3>库存</h3>' +
      '<p class="m-sub">副本只产原材料；原材料在制造台做成半成品（要熔炉烧到指定温度），半成品再用来组装枪械、护甲和配件。</p>' +
      '<div class="inv-cols">' +
      '<div><div class="side-title"><span>原材料</span><b>' + countMatTotal() + '</b></div>' + mats + '</div>' +
      '<div><div class="side-title"><span>半成品</span><b>' + countSemiTotal() + '</b></div>' + semis + '</div>' +
      '</div>' +
      '<div class="inv-note">燃料：<b>' + num(save.coal || 0) + '</b> 块煤（熔炉用，去「燃料副本」刷）· ' +
      '熔炉 Lv.' + save.furnace.lvl + '（上限 ' + GameLogic.furnaceMax(save) + '°C）<br>' +
      '护甲：<b>' + save.armors.length + '</b> 件 · 身上 ' +
      '<b>' + Math.round(GameLogic.armorBonus(save).dr * 100) + '%</b> 减伤 / ' +
      '<b>' + Math.round(GameLogic.armorBonus(save).ctrl * 100) + '%</b> 抗控<br>' +
      '稀有度 <b style="color:var(--r1)">T1 普通</b> · <b style="color:var(--r2)">T2 精良</b> · ' +
      '<b style="color:var(--r3)">T3 稀有</b> · <b style="color:var(--r4)">T4 史诗</b> · <b style="color:var(--r5)">T5 传说</b>；' +
      '带 BOSS 标的只能从周本掉。</div>',
      'wide'
    );
  }

  /* ---------- 更新日志 ---------- */
  function showChangelog() {
    var list = DATA.changelog || [];
    var rows = list.map(function (c, i) {
      return '<div class="log-item' + (i === 0 ? ' latest' : '') + '">' +
        '<div class="log-head"><span class="log-v">' + c.v + '</span>' +
        '<span class="log-tag">' + c.tag + '</span>' +
        '<b class="log-title">' + esc(c.title) + '</b></div>' +
        '<ul class="log-list">' + c.items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' +
        '</div>';
    }).join('');

    openModal(
      '<h3>更新日志</h3>' +
      '<p class="m-sub">从新到旧 · 当前版本 ' + (list[0] ? list[0].v : '') + ' · 共 ' + list.length + ' 个版本</p>' +
      '<div class="m-body log-body">' + rows + '</div>' +
      '<div class="modal-actions"><button class="btn primary" data-close="1">知道了</button></div>',
      'wide');
  }

  function showHelp(first) {
    openModal(
      '<h3>' + (first ? '欢迎来到枪匠' : '玩法说明') + '</h3>' +
      '<p class="m-sub">这是一款靠「换枪」变强的 PVE 收集射击。<br>核心循环：刷副本拿原材料 → 做半成品 → 组装枪械 / 配件 → 拆掉旧枪回收材料。</p>' +
      '<div class="m-body">' +
      '<ul>' +
      '<li><b>副本</b>：波次防守，3~5 分钟一把。必须清空全部波次才掉材料，死亡只损失体力。</li>' +
      '<li><b>体力</b>：进本扣体力，体力归零自动进入第二天并回满；不刷本时也可以手动「结束今天」。</li>' +
      '<li><b>周本</b>：周六、周日开放两档。低阶「裂隙守卫」掉<b>棱镜碎片</b>（低档瞄具），高阶「熔核巨像」掉<b>精密棱镜</b>（高档瞄具）。</li>' +
      '<li><b>稀有度</b>：材料分 5 档。越稀有越难刷，但单件枪的需求量越少。</li>' +
      '<li><b>两把枪</b>：军械库可以同时装备主手和副手，副本里按 <kbd>1</kbd> <kbd>2</kbd> 切换、<kbd>Q</kbd> 快速互换。</li>' +
      '<li><b>品质</b>：每次组装随机出<b>粗糙 ×0.85</b> / <b>标准 ×1.0</b> / <b>精制 ×1.22</b> 三选一，只影响伤害（拆解返还也随品质变）。</li>' +
      '<li><b>首页</b>：启动后先进开始界面，<kbd>战斗</kbd> / <kbd>熔炼</kbd> / <kbd>组装枪械</kbd> 三张卡片各带插图和进入要求；随时点顶栏「首页」回来。</li>' +
      '<li><b>子弹散布</b>：移动、疾跑、连续开火都会变大，开镜会收束；枪口件专门压散布，稳定件压后坐。</li>' +
      '<li><b>熔炉</b>：半成品要在熔炉里烧，加煤升温、温度落在目标区间才成功，烧歪了整炉废掉；熔炉升级要先通关指定副本。</li>' +
      '<li><b>改装</b>：三槽位——瞄具、稳定件、枪口件，每档稀有度各有一件，装上后枪模会变化。</li>' +
      '<li><b>枪械个性</b>：每把枪除了数值，还带一个特性（枪卡上那条琥珀边的说明）——铁砧「压制」打同一目标越打越疼、长钉「开瓢」爆头 2.7 倍、碎骨「贴脸」4.5 格内 +45%、雷铸「深膛」穿透不衰减，换枪就是换打法。</li>' +
      '<li><b>熔炉难度</b>：半成品档位越高温度区间越窄（T1 ±120°C → T5 ±34°C），前期很好卡温，越往后越要盯着温度条加煤。</li>' +
      '<li><b>敌人</b>：普通杂兵之外，还有成群高速的<b>蚀虫</b>、血量厚实的<b>重装蛮兵</b>，以及会站在远处吐酸的<b>酸囊</b>（远程，记得躲）。</li>' +
      '<li><b>精英</b>：第二波起有概率刷出<b>精英</b>（更大、更硬、带一个技能），头顶有名字和血条；看到它起手（预警圈）就该闪开。</li>' +
      '<li><b>Boss 技能</b>：两个周本 Boss 各有两个技能（远程弹幕或范围控制），屏幕上方有血条与技能冷却条，先躲预警圈再打。</li>' +
      '<li><b>天赋</b>：通关副本攒经验，升级小幅提高<b>生命上限 / 移动速度 / 自动回血</b>（突袭页顶部能看到当前等级与加成）。</li>' +
      '<li><b>护甲</b>：每档两件护甲 + 一双鞋，同样用半成品组装、同样随机品质。护甲减伤害、抗控（减速/击退），鞋子加移速；军械库里穿上，旧件也能拆回原材料。</li>' +
      '<li><b>蓝图</b>：配方不是一开始就有的——先搞到配方里的任意一种半成品，这张图纸才会揭开。</li>' +
      '<li><b>解锁</b>：更高档的副本要先通关所有低一档的副本（进阶本要先通关同档基础本），周本同理；煤场不受限，随时能刷煤。</li>' +
      '<li><b>拆解</b>：旧枪拆掉返还约四成<b>原材料</b>，配件退回库存。</li>' +
      '<li><b>爆头</b>：准星抬高打中头顶那一段，伤害 <b>2.1 倍</b>；防御高的敌人尤其值得点头。</li>' +
      '<li><b>开镜</b>：右键抬枪进瞄具视野——<kbd>开镜时不画枪身</kbd>，只有机瞄的照门/准星柱、红点的镜片、棱镜的镜筒；散布收束到约 ×0.28，边跑边打会明显散开。</li>' +
      '<li><b>精英技能</b>：精英和 Boss 放技能前，地面会亮起<kbd>危险圈</kbd>——外圈是伤害范围、顺时针扫描一圈就是前摇（1.3~1.8 秒），扫满即落地。低等级副本的精英只会放控制技（减速、击退），出现率也更低。</li>' +
      '<li><b>危险区警示</b>：一旦你站进危险圈里，脚下会亮起一圈红光、屏幕四周泛红，正中间提示「⚠ 危险区域」——看到就赶紧走。</li>' +
      '<li><b>熔炉</b>：半成品要先在熔炉里烧——<b>加煤块升温</b>，把温度烧到该半成品的区间（行上写着 `620±70°C`）才能成功；<b>温度不对整炉烧废，原材料照扣</b>。温度会随时间回落，边烧边加煤。</li>' +
      '<li><b>熔炉升级</b>：等级越高上限温度越高（820→1720°C），高档半成品要更高温度才能烧。升级需要<b>通关指定的材料副本</b>并消耗煤块。</li>' +
      '<li><b>煤场</b>：突袭页的「燃料副本」只产煤块，不产原材料；越难的煤场一次给得越多（6~9 / 14~19 / 24~32）。</li>' +
      '<li><b>兑换码</b>：顶栏「兑换」输入兑换码，不区分大小写、空格和连字符都能省。' +
      '有的码可以反复兑换，有的只能用一次（会记在面板下方的兑换记录里）。</li>' +
      '<li><b>护甲套装</b>：同档的护甲 + 鞋各穿一件就触发套装，额外给减伤 / 抗控（军械库护甲区顶部会显示当前套装）。</li>' +
      '<li><b>枪械熟练度</b>：每把枪按击杀数单独升级（Lv.1~5），每级 +1.2% 伤害、特性强度 +5%；枪卡和结算面板都能看到进度。</li>' +
      '<li><b>击杀手感</b>：打死的瞬间准心下方会跳「击杀」，2.6 秒内连续击杀会显示「×N 连杀」，精英的字更亮。</li>' +
      '<li><b>灵敏度</b>：顶栏 ⚙ 里调鼠标灵敏度与开镜灵敏度倍率，随时可改。</li>' +
      '</ul>' +
      '<div class="p-sec"><div class="p-sec-title">操作</div>' +
      '<div class="keyrow"><span>移动 / 跳跃</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>空格</kbd></span></div>' +
      '<div class="keyrow"><span>疾跑 / 开镜</span><span><kbd>Shift</kbd> / <kbd>鼠标右键</kbd></span></div>' +      '<div class="keyrow"><span>射击 / 换弹</span><span><kbd>鼠标左键</kbd> / <kbd>R</kbd></span></div>' +
      '<div class="keyrow"><span>切换枪械</span><span><kbd>1</kbd> <kbd>2</kbd> / <kbd>Q</kbd></span></div>' +
      '<div class="keyrow"><span>暂停 / 设置</span><span><kbd>Esc</kbd> / 顶栏 <kbd>⚙</kbd></span></div>' +
      '</div></div>' +
      '<div class="modal-actions"><button class="btn primary" data-close="1">开始</button></div>'
    );
  }

  /* ---------- 兑换码 ---------- */
  function codeHistory() {
    var keys = Object.keys(save.codes || {});
    if (!keys.length) return '<p class="page-hint">还没用过兑换码。</p>';
    return keys.map(function (k) {
      var def = DATA.findCode(k);
      return '<div class="code-row"><span>' + esc(def ? def.name : k) +
        '<em>' + esc(k) + '</em></span><b>×' + save.codes[k] + '</b></div>';
    }).join('');
  }

  function showRedeem(prefill, auto) {
    var m = openModal(
      '<h3>兑换码</h3>' +
      '<p class="m-sub">不区分大小写，空格和连字符可以省掉。有些码是一次性的，有些可以反复兑换。</p>' +
      '<div class="m-body">' +
      '<div class="code-input-row">' +
      '<input id="codeInput" class="code-input" type="text" maxlength="24" placeholder="输入兑换码" value="' + esc(prefill || '') + '">' +
      '<button class="btn primary" id="codeOk">兑换</button>' +
      '</div>' +
      '<div id="codeMsg" class="code-msg"></div>' +
      '<div class="p-sec"><div class="p-sec-title">已兑换记录</div>' + codeHistory() + '</div>' +
      '<p class="page-hint">原型测试期可用码印在 README 的「兑换码」一节。</p>' +
      '</div>' +
      '<div class="modal-actions"><button class="btn" data-close="1">关闭</button></div>'
    );

    function submit() {
      var input = m.querySelector('#codeInput');
      var msg = m.querySelector('#codeMsg');
      var val = input ? input.value : '';
      var r = GameLogic.redeemCode(save, val);
      if (!r.ok) {
        if (msg) { msg.className = 'code-msg bad'; msg.textContent = r.msg; }
        Sound.dry();
        return;
      }
      persist();
      var parts = [];
      if (r.reward.mats) parts.push('每种原材料 +' + r.reward.mats);
      if (r.reward.semis) parts.push('每种半成品 +' + r.reward.semis);
      if (r.reward.atts) parts.push('每种配件 +' + r.reward.atts);
      if (r.reward.coal) parts.push('煤块 +' + r.reward.coal);
      if (r.reward.guns) parts.push('解锁 ' + r.reward.guns + ' 把新枪');
      if (msg) {
        msg.className = 'code-msg good';
        msg.textContent = r.msg + '：' + (parts.join(' · ') || '无');
      }
      Sound.craft();
      toast('已兑换 ' + r.def.name, 'good');
      render();
      if (document.getElementById('modalRoot')) {
        // 记录列表就地刷新
        var holder = m.querySelector('.p-sec');
        if (holder) holder.innerHTML = '<div class="p-sec-title">已兑换记录</div>' + codeHistory();
      }
    }

    var ok = m.querySelector('#codeOk');
    if (ok) ok.addEventListener('click', submit);
    var inp = m.querySelector('#codeInput');
    if (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
      setTimeout(function () { try { inp.focus(); } catch (err) { } }, 60);
    }
    if (auto) setTimeout(submit, 40);
  }

  function showSettings() {
    var s = loadSettings();
    var m = openModal(
      '<h3>设置</h3>' +
      '<p class="m-sub">灵敏度即时生效，战斗中也能调（Esc 暂停后回来改）。数值越大，同样的鼠标位移转得越多。</p>' +
      '<div class="m-body">' +
      '<div class="set-row">' +
      '<label for="setSens">鼠标灵敏度 <b id="setSensVal">' + s.sens.toFixed(2) + '</b></label>' +
      '<input type="range" id="setSens" min="0.2" max="3" step="0.05" value="' + s.sens + '">' +
      '</div>' +
      '<div class="set-row">' +
      '<label for="setAds">开镜灵敏度倍率 <b id="setAdsVal">' + s.adsSens.toFixed(2) + '</b></label>' +
      '<input type="range" id="setAds" min="0.2" max="1.2" step="0.05" value="' + s.adsSens + '">' +
      '</div>' +
      '<p class="page-hint">默认 1.00 / 0.75。每个副本都会保留该设置。</p>' +
      '</div>' +
      '<div class="modal-actions">' +
      '<button class="btn" id="setReset">恢复默认</button>' +
      '<button class="btn primary" data-close="1">完成</button>' +
      '</div>'
    );
    var sens = m.querySelector('#setSens');
    var ads = m.querySelector('#setAds');
    var v1 = m.querySelector('#setSensVal');
    var v2 = m.querySelector('#setAdsVal');
    function apply() {
      var o = { sens: parseFloat(sens.value), adsSens: parseFloat(ads.value) };
      if (!isFinite(o.sens)) o.sens = 1;
      if (!isFinite(o.adsSens)) o.adsSens = 0.75;
      v1.textContent = o.sens.toFixed(2);
      v2.textContent = o.adsSens.toFixed(2);
      saveSettings(o);
    }
    sens.oninput = apply;
    ads.oninput = apply;
    m.querySelector('#setReset').onclick = function () {
      sens.value = 1;
      ads.value = 0.75;
      apply();
      Sound.ui();
    };
  }

  /* ============================================================
   * 对外
   * ============================================================ */
  function render() {
    renderChrome();
    renderSidebar();
    renderPage();
    if (route === 'craft' && craftTab === 'semi') startFurnaceTick();
    else stopFurnaceTick();
  }

  return {
    boot: boot,
    render: render,
    getSave: function () { return save; },
    toast: toast
  };
})();
