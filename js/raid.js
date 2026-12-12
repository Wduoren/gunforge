/* ============================================================
 * GUNFORGE · 副本玩法
 * 波次防守、敌人 AI、射击手感、暂停/结算回调
 * ============================================================ */
var Raid = (function () {
  var el = {};
  var canvas = null;
  var renderer = null;
  var scene3d = null;
  var st = null;
  var raf = 0;
  var lastT = 0;
  var keys = {};
  var mouseDown = false;
  var onEnd = null;
  var listenersBound = false;

  /* ---------- 玩家设置（灵敏度，和 UI 共用同一个存档键） ---------- */
  var SETTINGS_KEY = 'gunforge.settings.v0.1';
  var DEFAULT_SETTINGS = { sens: 1, adsSens: 0.75 };
  function loadSettings() {
    var s = { sens: DEFAULT_SETTINGS.sens, adsSens: DEFAULT_SETTINGS.adsSens };
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o.sens === 'number' && isFinite(o.sens)) s.sens = clamp(o.sens, 0.2, 4);
        if (o && typeof o.adsSens === 'number' && isFinite(o.adsSens)) s.adsSens = clamp(o.adsSens, 0.1, 1.5);
      }
    } catch (e) { }
    return s;
  }
  var settings = loadSettings();

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

  /* ============================================================
   * 地图
   * ============================================================ */
  /* 地形：v0.8 起取消高低差 —— 整张图是平的。
     保留高度场（全 0）与 groundAt 取样接口，跳跃/重力逻辑仍复用同一套代码。 */
  function genHeights(w, h, map) {
    return new Float32Array(w * h);
  }

  function genMap(d) {
    var w = 30, h = 24;
    var map = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          map[y * w + x] = 2;
        }
      }
    }
    var obstacles = 26;
    for (var k = 0; k < obstacles; k++) {
      var bw = Math.random() < 0.55 ? 1 : 2;
      var bh = Math.random() < 0.55 ? 1 : 2;
      var bx = 2 + Math.floor(Math.random() * (w - 4 - bw));
      var by = 2 + Math.floor(Math.random() * (h - 4 - bh));
      // 中心区域留空，保证出生点周围开阔
      if (bx < w / 2 + 4 && bx + bw > w / 2 - 4 && by < h / 2 + 4 && by + bh > h / 2 - 4) continue;
      var tile = 1 + Math.floor(Math.random() * 3);
      for (var yy = by; yy < by + bh; yy++) {
        for (var xx = bx; xx < bx + bw; xx++) map[yy * w + xx] = tile;
      }
    }
    var heights = genHeights(w, h, map);
    return {
      map: map, heights: heights, w: w, h: h,
      spawn: { x: w / 2 + 0.5, y: h / 2 + 0.5, angle: 0 }
    };
  }

  /* 地形高度采样（双线性，单元格中心为采样点）→ 斜坡是连续的 */
  function groundAt(x, y) {
    var H = st.heights, w = st.mapW, hh = st.mapH;
    if (!H) return 0;
    var fx = x - 0.5, fy = y - 0.5;
    var x0 = Math.floor(fx), y0 = Math.floor(fy);
    var tx = fx - x0, ty = fy - y0;
    function g(cx, cy) {
      if (cx < 0) cx = 0; if (cy < 0) cy = 0;
      if (cx > w - 1) cx = w - 1; if (cy > hh - 1) cy = hh - 1;
      return H[cy * w + cx];
    }
    var a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
  }

  function solidCell(x, y) {
    var mx = Math.floor(x), my = Math.floor(y);
    if (mx < 0 || my < 0 || mx >= st.mapW || my >= st.mapH) return true;
    return !!st.map[my * st.mapW + mx];
  }

  function canWalk(x, y, r) {
    return !solidCell(x - r, y - r) && !solidCell(x + r, y - r) &&
      !solidCell(x - r, y + r) && !solidCell(x + r, y + r);
  }

  /* 能否踏上去：墙体不能穿，地形高差超过 STEP_UP 也过不去（要跳） */
  var STEP_UP = 0.55;
  function canStandAt(x, y, r, footZ) {
    if (!canWalk(x, y, r)) return false;
    var g = groundAt(x, y);
    if (g - footZ > STEP_UP) return false;
    return true;
  }

  function moveEntity(ent, dx, dy, r) {
    var moved = false;
    var foot = typeof ent.z === 'number' ? ent.z : 0;
    if (canStandAt(ent.x + dx, ent.y, r, foot)) { ent.x += dx; moved = true; }
    if (canStandAt(ent.x, ent.y + dy, r, foot)) { ent.y += dy; moved = true; }
    return moved;
  }

  /* 找刷怪点：优先"玩家看不见 + 距离够远"的空地，避免贴脸刷怪 */
  function findSpawnPoint(minD, maxD) {
    var px = st.player.x, py = st.player.y;
    var best = null, bestScore = -Infinity;
    for (var i = 0; i < 150; i++) {
      var x = rand(1.6, st.mapW - 1.6), y = rand(1.6, st.mapH - 1.6);
      if (!canWalk(x, y, 0.55)) continue;
      var d = dist(x, y, px, py);
      if (d < minD || d > maxD) continue;
      var visible = Engine.lineOfSight(st.map, st.mapW, st.mapH, px, py, x, y);
      var score = d + (visible ? 0 : 8);
      if (score > bestScore) { bestScore = score; best = { x: x, y: y }; }
    }
    if (best) return best;
    // 退化：放宽上界，但绝不低于最小距离的 80%
    for (var j = 0; j < 80; j++) {
      var x2 = rand(1.6, st.mapW - 1.6), y2 = rand(1.6, st.mapH - 1.6);
      if (!canWalk(x2, y2, 0.55)) continue;
      if (dist(x2, y2, px, py) < minD * 0.8) continue;
      return { x: x2, y: y2 };
    }
    return { x: st.mapW * 0.5, y: st.mapH * 0.5 };
  }

  /* 敌人卡死在墙角时不至于让整波清不掉：挪到玩家附近。
     优先挑玩家视线之外的位置（不会凭空出现在眼前），且不会贴脸刷新。 */
  function relocate(e) {
    var px = st.player.x, py = st.player.y, r = e.radius * 0.9;
    var fallback = null;
    for (var i = 0; i < 60; i++) {
      var a = rand(0, Math.PI * 2), dd = rand(8, 15);
      var x = px + Math.cos(a) * dd, y = py + Math.sin(a) * dd;
      if (x < 1.2 || y < 1.2 || x > st.mapW - 1.2 || y > st.mapH - 1.2) continue;
      if (!canWalk(x, y, r)) continue;
      if (!fallback) fallback = { x: x, y: y };
      if (!Engine.lineOfSight(st.map, st.mapW, st.mapH, px, py, x, y)) {
        e.x = x; e.y = y; return true;
      }
    }
    if (fallback) { e.x = fallback.x; e.y = fallback.y; return true; }
    return false;
  }

  /* ============================================================
   * 状态
   * ============================================================ */
  function buildState(dungeon, guns) {
    var gen = genMap(dungeon);
    var theme = Engine.buildTheme(dungeon.theme);
    var arr = Array.isArray(guns) ? guns : (guns ? [guns] : []);
    var list = arr.filter(function (g) { return !!g; });
    var slots = list.map(function (g) {
      return { gun: g, mag: g.mag, reloading: false, reloadT: 0, fireCD: 0, spreadHeat: 1 };
    });
    var first = slots[0];
    return {
      d: dungeon,
      map: gen.map, mapW: gen.w, mapH: gen.h,
      heights: gen.heights,
      theme: theme,
      player: {
        x: gen.spawn.x, y: gen.spawn.y, angle: -Math.PI / 2, pitch: 0, hp: DATA.playerHP,
        z: 0, vz: 0, grounded: true, eye: 0.52
      },
      talent: { lvl: 1, maxHp: DATA.playerHP, speedMul: 1, regen: 0 },
      slots: slots,
      slot: 0,
      gun: first.gun,
      mag: first.mag,
      reloading: false, reloadT: 0,
      fireCD: 0,
      spreadHeat: 1,
      ads: false,
      fov: 78,
      enemies: [],
      particles: [],
      dmgTexts: [],
      shots: [],
      telegraphs: [],
    alarm: 0,
      slowT: 0, slowMul: 1,
      elites: 0,
      skillLog: [],
      waveIndex: 0,
      spawnLeft: dungeon.waves[0],
      spawnTimer: 1.2,
      stallT: 0,
      phase: 'prep', phaseT: 2.4,
      time: 0,
      kills: 0,
      headshots: 0,
      bossAlive: false, bossKilled: false,
      paused: false, ended: false, locked: false,
      shake: { x: 0, y: 0 },
      shakeT: 0,
      flashT: 0,
      hitFlash: 0,
      bobPhase: 0,
      moving: false,
      recoilY: 0,
      recoilTilt: 0,
      reloadDip: 0,
      vial: 0
    };
  }

  /* ============================================================
   * 生命周期
   * ============================================================ */
  function start(dungeonId, guns, cb, opts) {
    var dungeon = DATA.dungeonMap[dungeonId];
    if (!dungeon) return;
    onEnd = cb || function () { };
    settings = loadSettings();
    var talent = (opts && opts.talent) || { lvl: 1, maxHp: DATA.playerHP, speedMul: 1, regen: 0 };
    var armorIn = (opts && opts.armor) || { dr: 0, ctrl: 0, spd: 0 };

    el.raid = $('raid');
    el.canvas = $('raidCanvas');
    el.canvasGl = $('raidGl');
    el.overlay = $('raidOverlay');
    el.hpFill = $('hpFill');
    el.hpNum = $('hpNum');
    el.wave = $('hudWave');
    el.timer = $('hudTimer');
    el.mag = $('hudMag');
    el.gun = $('hudGun');
    el.slots = $('hudSlots');
    el.bossBar = $('bossBar');
    el.bossName = $('bossName');
    el.bossFill = $('bossFill');
    el.bossSkill = $('bossSkill');
    el.ammo = document.querySelector('.hud-ammo');
    el.banner = $('waveBanner');
    el.vignette = $('vignette');
    el.crosshair = $('crosshair');
    el.hitmarker = $('hitmarker');
    el.tip = $('hudTip');

    canvas = el.canvas;
    if (!renderer) renderer = new Engine.Raycaster(canvas);
    renderer.W = 0; renderer.H = 0;
    // 真 3D：世界交给 three.js（engine3d.js），枪械/瞄具/暗角仍由 renderOverlay 画在 2D 层
    if (!scene3d && el.canvasGl && window.Scene3D && window.THREE && !/[?&]r=2d/.test(location.search)) {
      try {
        scene3d = new window.Scene3D(el.canvasGl);
      } catch (e) {
        scene3d = null;
        if (window.console) console.warn('3D 渲染器初始化失败，回退 2D：', e);
      }
    }
    if (scene3d) { scene3d.W = 0; scene3d.H = 0; }

    st = buildState(dungeon, guns);
    st.talent = {
      lvl: talent.lvl || 1,
      maxHp: talent.maxHp || DATA.playerHP,
      speedMul: talent.speedMul || 1,
      regen: talent.regen || 0
    };
    // 副本词缀：每局随机一条，风险与收益绑定
    st.affix = (opts && opts.affixObj) || DATA.rollAffix();
    st.maxAlive = Math.max(3, st.d.maxAlive + (st.affix.kind === 'alive' ? (st.affix.value || 0) : 0));
    // 枪械熟练度：{gunId: lvl}，用于小幅加伤与放大特性
    st.mastery = (opts && opts.mastery) || {};
    st.killsByGun = {};
    st.killMarkT = 0;
    st.streak = 0;
    st.streakT = 0;
    st.streakMax = 0;
    st.player.hp = st.talent.maxHp;
    // 护甲：减伤 / 抗控 / 鞋子的移速加成（鞋子加成叠在天赋上）
    st.armor = {
      dr: Math.max(0, Math.min(0.6, armorIn.dr || 0)),
      ctrl: Math.max(0, Math.min(0.75, armorIn.ctrl || 0)),
      spd: Math.max(0, Math.min(0.3, armorIn.spd || 0))
    };
    st.talent.speedMul = (st.talent.speedMul || 1) * (1 + st.armor.spd);
    st.slots.forEach(function (s) { if (!s.gun.art) s.gun.art = Engine.buildGunArt(s.gun, s.gun.optic, s.gun.stab, s.gun.muzzle); });
    var gun = st.gun;

    el.raid.classList.remove('hidden');
    el.overlay.classList.add('hidden');
    el.overlay.innerHTML = '';
    el.hpFill.style.width = '100%';
    el.hpNum.textContent = Math.ceil(st.player.hp);
    renderSlots();
    el.mag.textContent = st.mag;
    el.timer.textContent = '00:00';
    el.wave.textContent = '第 1 波';
    el.tip.textContent = 'WASD 移动 · 左键射击 · 右键开镜 · R 换弹 · 1/2 换枪 · Esc 暂停';
    var afx0 = st.affix || {};
    el.wave.textContent = '第 1 波 · 词缀 ' + (afx0.name || '—');
    banner('第 1 波 · ' + dungeon.name + ' · 词缀「' + (afx0.name || '—') + '」', false);

    bindEvents();
    Sound.resume();
    // 尝试锁定鼠标
    setTimeout(function () { if (st && !st.ended) requestLock(); }, 60);

    dbgSpawnFew();
    lastT = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function requestLock() {
    if (!canvas) return;
    try {
      var p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(function () { });
    } catch (e) { /* 无手势时忽略 */ }
  }

  /* 把当前枪的弹匣/换弹/热量写回自己的槽，供切枪后恢复 */
  function syncSlot() {
    if (!st || !st.slots) return;
    var s = st.slots[st.slot];
    if (!s) return;
    s.mag = st.mag;
    s.reloading = st.reloading;
    s.reloadT = st.reloadT;
    s.fireCD = st.fireCD;
    s.spreadHeat = st.spreadHeat;
  }

  function renderSlots() {
    if (!el.slots || !st) return;
    var html = '';
    for (var i = 0; i < st.slots.length; i++) {
      var s = st.slots[i];
      if (!s) continue;
      var q = s.gun.quality;
      html += '<span class="hud-slot' + (i === st.slot ? ' on' : '') + '">' +
        '<b>' + (i + 1) + '</b>' + s.gun.name +
        (q && q.id !== 'std' ? '<i style="color:' + q.color + '">' + q.name + '</i>' : '') +
        '</span>';
    }
    el.slots.innerHTML = html;
    if (el.gun) el.gun.textContent = st.gun.name;
  }

  function activateSlot(i) {
    if (!st || st.ended || !st.slots[i] || i === st.slot) return;
    if (st.reloading && st.reloadT > 0) { /* 换枪直接打断上弹 */ }
    syncSlot();
    var nx = st.slots[i];
    st.slot = i;
    st.gun = nx.gun;
    st.mag = nx.mag;
    st.reloading = false;
    st.reloadT = 0;
    st.fireCD = Math.max(st.fireCD, 0.4);   // 切枪硬直
    st.spreadHeat = nx.spreadHeat || 1;
    st.ads = false;
    st.reloadDip = 1;
    if (!st.gun.art) st.gun.art = Engine.buildGunArt(st.gun, st.gun.optic, st.gun.stab, st.gun.muzzle);
    Sound.ui();
    renderSlots();
    updateHUD();
  }

  function cycleSlot() {
    if (!st || st.slots.length < 2) return;
    activateSlot(st.slot === 0 ? 1 : 0);
  }

  function cleanup() {
    cancelAnimationFrame(raf);
    raf = 0;
    unbindEvents();
    document.exitPointerLock && document.exitPointerLock();
    if (el.raid) el.raid.classList.add('hidden');
    if (el.overlay) { el.overlay.classList.add('hidden'); el.overlay.innerHTML = ''; }
    st = null;
    onEnd = null;
  }

  function close() { cleanup(); }

  /* ============================================================
   * 事件
   * ============================================================ */
  function onKeyDown(e) {
    if (!st) return;
    keys[e.code] = true;
    if (e.code === 'KeyR') reload();
    if (e.code === 'Digit1') activateSlot(0);
    if (e.code === 'Digit2') activateSlot(1);
    if (e.code === 'KeyQ') cycleSlot();
    if (e.code === 'Escape') {
      if (!st.paused) pauseForLock();
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = true;
    if (e.code === 'Space') st.jumpQueued = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
  }
  function onKeyUp(e) {
    keys[e.code] = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = false;
  }

  function onMouseMove(e) {
    if (!st || st.paused || st.ended) return;
    if (document.pointerLockElement !== canvas) return;
    // 灵敏度：基础 0.0022 × 用户倍率，开镜再乘一个系数
    var k = settings.sens * (st.ads ? settings.adsSens : 1);
    var sens = 0.0022 * k;
    st.player.angle += e.movementX * sens;
    st.player.pitch = clamp(st.player.pitch - e.movementY * sens * 0.75, -0.34, 0.34);
  }

  function onMouseDown(e) {
    if (!st || st.paused || st.ended) return;
    if (e.button === 0) {
      mouseDown = true;
      if (!st.gun.auto) fire();
    } else if (e.button === 2) {
      st.ads = true;
    }
    if (document.pointerLockElement !== canvas) requestLock();
  }
  function onMouseUp(e) {
    if (!st) return;
    if (e.button === 0) mouseDown = false;
    if (e.button === 2) st.ads = false;
  }
  function onContext(e) { e.preventDefault(); }

  function onLockChange() {
    if (!st) return;
    if (document.pointerLockElement === canvas) {
      st.locked = true;
      if (st.paused) hideOverlay();
    } else {
      st.locked = false;
      if (!st.ended && !st.paused) pauseForLock();
    }
  }

  function onCanvasClick() {
    if (!st || st.ended) return;
    if (document.pointerLockElement !== canvas) requestLock();
  }

  function bindEvents() {
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContext);
    document.addEventListener('pointerlockchange', onLockChange);
    canvas.addEventListener('click', onCanvasClick);
  }

  function unbindEvents() {
    if (!listenersBound) return;
    listenersBound = false;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('contextmenu', onContext);
    document.removeEventListener('pointerlockchange', onLockChange);
    if (canvas) canvas.removeEventListener('click', onCanvasClick);
    keys = {};
    mouseDown = false;
  }

  function pauseForLock() {
    if (!st || st.ended) return;
    st.paused = true;
    mouseDown = false;
    el.overlay.innerHTML =
      '<div class="panel">' +
      '<h2>已暂停</h2>' +
      '<div class="p-sub">副本还在继续。恢复会自动锁定鼠标；放弃将直接离开，本次体力不退。</div>' +
      '<div class="p-actions">' +
      '<button class="btn" id="rdQuit">放弃并离开</button>' +
      '<button class="btn primary" id="rdResume">继续作战</button>' +
      '</div></div>';
    el.overlay.classList.remove('hidden');
    $('rdResume').onclick = function () { requestLock(); };
    $('rdQuit').onclick = function () { quit(); };
  }

  function hideOverlay() {
    st.paused = false;
    el.overlay.classList.add('hidden');
    el.overlay.innerHTML = '';
    lastT = performance.now();
  }

  function quit() {
    if (!st) return;
    st.ended = true;
    var summary = {
      success: false, aborted: true, dungeonId: st.d.id,
      kills: st.kills, time: st.time
    };
    finish(summary);
  }

  /* ============================================================
   * 主循环
   * ============================================================ */
  function loop(ts) {
    if (!st) return;
    var dt = Math.min(0.05, (ts - lastT) / 1000) || 0.016;
    lastT = ts;
    if (!st.paused && !st.ended) {
      st.time += dt;
      update(dt);
      render();
      updateHUD();
    }
    raf = requestAnimationFrame(loop);
  }

  /* ============================================================
   * 更新
   * ============================================================ */
  function update(dt) {
    updateWave(dt);
    updatePlayer(dt);
    updateEnemies(dt);
    updateShots(dt);
    updateTelegraphs(dt);
    // 击杀反馈 / 连杀计时
    if (st.killMarkT > 0) st.killMarkT = Math.max(0, st.killMarkT - dt);
    if (st.streakT > 0) {
      st.streakT = Math.max(0, st.streakT - dt);
      if (st.streakT === 0) st.streak = 0;
    }
    updateShooting(dt);
    updateWeapon(dt);
    updateFx(dt);
  }

  /* ---------- 技能预警圈 ---------- */
  function updateTelegraphs(dt) {
    for (var i = st.telegraphs.length - 1; i >= 0; i--) {
      var g = st.telegraphs[i];
      g.t += dt;
      if (g.t >= g.dur) st.telegraphs.splice(i, 1);
    }
    // 玩家是否站在某个危险区里 —— 站在里面时屏幕四周会亮一圈警示
    var alarm = 0;
    var p = st.player;
    for (var k = 0; k < st.telegraphs.length; k++) {
      var h = st.telegraphs[k];
      var d = Math.sqrt((p.x - h.x) * (p.x - h.x) + (p.y - h.y) * (p.y - h.y));
      if (d > h.r + 0.3) continue;
      var near = 1 - Math.min(1, d / (h.r + 0.3));
      var prog = Math.min(1, h.t / Math.max(0.01, h.dur));
      alarm = Math.max(alarm, 0.5 + 0.5 * Math.max(near, prog));
    }
    st.alarm = alarm;
  }

  function telegraph(x, y, r, dur, color, kind) {
    st.telegraphs.push({
      x: x, y: y, r: r, t: 0, dur: dur,
      color: color || '#ff7a3d',
      kind: kind || 'ranged'   // ranged = 伤害型（实心填充更浓），control = 控制型
    });
  }

  /* ---------- 敌方投射物 ---------- */
  function spawnShot(e) {
    var p = st.player;
    var d = Math.hypot(p.x - e.x, p.y - e.y);
    var dur = Math.max(0.28, d / (e.projSpeed || 10));
    st.shots.push({
      x0: e.x, y0: e.y, x1: p.x, y1: p.y,
      t: 0, dur: dur, dmg: e.dmg, radius: 1.15, h: 0.85, color: '#b6ff6a'
    });
    Sound.spit();
    sparks(e.x, e.y, 1.1, '#c8ff7a', 6);
  }

  function spawnSkillShot(e, sx, sy, tx, ty, dmg, radius, color, speed) {
    var d = Math.hypot(tx - sx, ty - sy);
    var dur = Math.max(0.22, d / (speed || 12));
    st.shots.push({
      x0: sx, y0: sy, x1: tx, y1: ty,
      t: 0, dur: dur, dmg: dmg, radius: radius || 1.15, h: 0.9, color: color || '#ff7a3d'
    });
  }

  function updateShots(dt) {
    var p = st.player;
    for (var i = st.shots.length - 1; i >= 0; i--) {
      var s = st.shots[i];
      s.t += dt;
      if (s.t >= s.dur) {
        // 落地：玩家还在落点半径内就吃伤害
        var near = Math.hypot(p.x - s.x1, p.y - s.y1) < (s.radius || 1.15);
        sparks(s.x1, s.y1, 0.9, s.color || '#b6ff6a', 10);
        if (near && st.phase !== 'ko' && !st.ended) {
          hurtPlayer(s.dmg);
          if (s.slowT) applySlow(s.slowMul, s.slowT);
          if (s.knock) knockPlayer(s.x1, s.y1, s.knock);
        }
        st.shots.splice(i, 1);
      }
    }
  }

  /* ---------- 控制效果 ---------- */
  function applySlow(mul, t) {
    if (!mul || mul >= 1) return;
    // 护甲抗控：ctrl 是 0~0.75 的减免比例，减速时间与强度都会被削
    var ctrl = (st.armor && st.armor.ctrl) || 0;
    var stronger = 1 - (1 - mul) * (1 - ctrl);
    st.slowMul = Math.min(st.slowMul || 1, stronger);
    st.slowT = Math.max(st.slowT || 0, t * (1 - ctrl * 0.8));
  }

  function knockPlayer(fromX, fromY, force) {
    var p = st.player;
    var ctrl = (st.armor && st.armor.ctrl) || 0;
    force = force * (1 - ctrl);
    var dx = p.x - fromX, dy = p.y - fromY;
    var d = Math.hypot(dx, dy) || 0.001;
    moveEntity(p, dx / d * force * 0.25, dy / d * force * 0.25, 0.3);
    st.shakeT = Math.min(0.8, (st.shakeT || 0) + 0.22);
  }

  /* ---------- 波次 ---------- */
  function updateWave(dt) {
    if (st.phase === 'prep') {
      st.phaseT -= dt;
      if (st.phaseT <= 0) {
        st.phase = 'combat';
        st.spawnTimer = 0.2;
        banner('');
      }
      return;
    }

    if (st.phase === 'break') {
      st.phaseT -= dt;
      if (st.phaseT <= 0) {
        st.waveIndex++;
        st.spawnLeft = st.d.waves[st.waveIndex];
        st.phase = 'prep';
        st.phaseT = 2.2;
        healPlayer(12);
        banner('第 ' + (st.waveIndex + 1) + ' 波', false);
      }
      return;
    }

    if (st.phase === 'bossIntro') {
      st.phaseT -= dt;
      if (st.phaseT <= 0) {
        spawnBoss();
        st.phase = 'combat';
        banner('');
      }
      return;
    }

    if (st.phase === 'victory' || st.phase === 'ko') {
      st.phaseT -= dt;
      if (st.phaseT <= 0) endRaid(st.phase === 'victory');
      return;
    }

    if (st.phase === 'combat') {
      // 生成敌人
      if (st.spawnLeft > 0) {
        st.spawnTimer -= dt;
        if (st.spawnTimer <= 0 && st.enemies.length < st.maxAlive) {
          spawnWaveEnemy();
          st.spawnLeft--;
          st.spawnTimer = Math.max(0.45, 1.15 - st.d.tier * 0.06) * rand(0.75, 1.25);
        }
      }
      var alive = 0;
      for (var i = 0; i < st.enemies.length; i++) if (!st.enemies[i].dead) alive++;
      // 防僵死：敌人刷完、场上还有活口，但连续 25 秒没有任何击杀 → 把所有残敌挪到玩家附近
      if (st.spawnLeft <= 0 && alive > 0) {
        st.stallT = (st.stallT || 0) + dt;
        if (st.stallT > 25) {
          st.stallT = 0;
          for (var j = 0; j < st.enemies.length; j++) {
            if (!st.enemies[j].dead) relocate(st.enemies[j]);
          }
        }
      } else {
        st.stallT = 0;
      }
      if (st.spawnLeft <= 0 && alive === 0) {
        if (st.d.boss && !st.bossKilled) {
          if (st.waveIndex >= st.d.waves.length - 1) {
            st.phase = 'bossIntro';
            st.phaseT = 2.6;
            banner(bossName() + ' · 苏醒', true);
            Sound.boss();
            return;
          }
        }
        if (st.waveIndex >= st.d.waves.length - 1) {
          st.phase = 'victory';
          st.phaseT = 1.8;
          banner('区域清空', false);
          Sound.win();
        } else {
          st.phase = 'break';
          st.phaseT = 3.4;
          banner('第 ' + (st.waveIndex + 1) + ' 波 · 清空', false);
        }
      }
    }
  }

  function spawnWaveEnemy() {
    var mix = st.d.mix;
    var r = Math.random(), acc = 0, type = 'crawler';
    for (var k in mix) { acc += mix[k]; if (r <= acc) { type = k; break; } }
    var pt = findSpawnPoint(11, 27);
    var e = addEnemy(type, pt.x, pt.y);
    // 精英：第 N 波之后按概率出现，场上数量有限；档位越低越少见
    var tier0 = (st.d && st.d.tier) || 1;
    var mul = (DATA.elite.chanceMulByTier || [])[tier0] || 1;
    var fromW = (DATA.elite.fromWaveByTier || {})[tier0] || DATA.elite.fromWave;
    var afx = st.affix || {};
    if (afx.kind === 'elite') mul *= 1 + (afx.value || 0);
    if (st.waveIndex + 1 >= fromW &&
      Math.random() < DATA.elite.chance * mul &&
      eliteCount() < DATA.elite.maxAlive) {
      makeElite(e);
    }
  }

  function eliteCount() {
    var n = 0;
    for (var i = 0; i < st.enemies.length; i++) if (!st.enemies[i].dead && st.enemies[i].elite) n++;
    return n;
  }

  /* 把一只普通敌人升级成精英：更大、更硬、带一个技能 */
  function makeElite(e) {
    var E = DATA.elite;
    // 低级副本（tier <= controlOnlyTier）的精英只会放控制技，别一上来就一发远程秒人
    var lowTier = st && st.d && st.d.tier <= E.controlOnlyTier;
    var pool = lowTier ? E.controlSkills : E.controlSkills.concat(E.rangedSkills);
    var sid = pool[Math.floor(Math.random() * pool.length)];
    var sk = DATA.skills[sid];
    e.elite = true;
    e.maxHp = Math.round(e.maxHp * E.hpMul);
    e.hp = e.maxHp;
    e.def += E.defAdd;
    e.dmg = Math.round(e.dmg * E.dmgMul);
    e.radius *= E.radiusMul;
    e.height = (e.height || 1.2) * E.sizeMul;
    e.name = '精英 · ' + DATA.enemies[e.type].name;
    e.skills = [{
      id: sid, name: sk.name, kind: sk.kind,
      cd: sk.cd * (E.cdMul || 1),
      t: rand(E.openCd[0], E.openCd[1])
    }];
    e.casting = null;
    e.castT = 0;
    e.castTarget = null;
    return e;
  }

  /* 敌人技能：冷却好就看距离/视线起手，前摇结束落技能 —— */
  function updateEnemySkills(e, dt, d) {
    if (!e.skills || !e.skills.length) return;
    var p = st.player;

    if (e.casting) {
      e.castT -= dt;
      if (e.castT <= 0) {
        castSkill(e, e.casting);
        e.casting = null;
      }
      return;
    }

    for (var i = 0; i < e.skills.length; i++) {
      var s = e.skills[i];
      s.t -= dt;
      if (s.t > 0) continue;
      var sk = DATA.skills[s.id];
      if (!sk) { s.t = 4; continue; }
      if (d > (sk.radius || 5) + 9) continue;                 // 太远先不放
      if (!Engine.lineOfSight(st.map, st.mapW, st.mapH, e.x, e.y, p.x, p.y)) continue;
      // 起手：脚下画预警圈，前摇结束才真正结算
      e.casting = s.id;
      e.castT = sk.charge || 0.6;
      e.castTarget = { x: p.x, y: p.y };
      s.t = sk.cd;                                            // 直接进冷却
      telegraph(p.x, p.y, sk.radius || 2, sk.charge || 0.6, sk.color, sk.kind);
      Sound.ui();
      return;
    }
  }

  function castSkill(e, id) {
    var sk = DATA.skills[id];
    if (!sk) return;
    var p = st.player;
    var tgt = e.castTarget || { x: p.x, y: p.y };
    e.castTarget = null;
    var dmg = Math.round(sk.dmg + (e.elite ? 4 : 0));

    if (id === 'nova') {
      // 熔核喷发：围着落点砸一圈弹
      var n = sk.count || 4;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
        var rr = rand(0.4, sk.radius || 2.2);
        spawnSkillShot(e, e.x, e.y, tgt.x + Math.cos(a) * rr, tgt.y + Math.sin(a) * rr,
          dmg, 1.3, sk.color, 11);
      }
      Sound.shoot('shotgun');
      return;
    }
    if (id === 'spitfan') {
      var cnt = sk.count || 3;
      var base = Math.atan2(tgt.y - e.y, tgt.x - e.x);
      for (var j = 0; j < cnt; j++) {
        var off = (j - (cnt - 1) / 2) * (sk.spread || 0.4);
        var dist = Math.hypot(tgt.x - e.x, tgt.y - e.y);
        spawnSkillShot(e, e.x, e.y,
          e.x + Math.cos(base + off) * dist, e.y + Math.sin(base + off) * dist,
          dmg, sk.radius || 1.6, sk.color, 13);
      }
      Sound.spit();
      return;
    }
    if (id === 'beam') {
      spawnSkillShot(e, e.x, e.y, tgt.x, tgt.y, dmg, sk.radius || 1.4, sk.color, sk.projSpeed || 17);
      Sound.shoot('dmr');
      return;
    }

    // 控制类：直接结算范围效果
    var dd = Math.hypot(p.x - tgt.x, p.y - tgt.y);
    telegraph(tgt.x, tgt.y, sk.radius || 3, 0.35, sk.color);
    if (id === 'charge') {
      // 蛮冲：把敌人推到玩家身边并撞一下
      var cd = Math.hypot(p.x - e.x, p.y - e.y) || 1;
      var nx = (p.x - e.x) / cd, ny = (p.y - e.y) / cd;
      moveEntity(e, nx * Math.min(6, cd - 1.2), ny * Math.min(6, cd - 1.2), e.radius * 0.7);
      dmg = Math.round(dmg * (dd < (sk.radius || 2) ? 1 : 0.5));
    }
    if (dd <= (sk.radius || 3)) {
      if (sk.dmg) hurtPlayer(Math.round(sk.dmg));
      applySlow(sk.slowMul, sk.slowT);
      if (sk.knock) knockPlayer(tgt.x, tgt.y, sk.knock);
      st.shakeT = Math.min(0.9, (st.shakeT || 0) + 0.3);
    }
    if (sk.kind === 'control') Sound.hurt();
  }

  function bossType() {
    return (st.d && st.d.bossType) || 'boss';
  }

  function bossName() {
    var b = DATA.enemies[bossType()];
    return b ? b.name : '首领';
  }

  function spawnBoss() {
    var pt = findSpawnPoint(13, 24);
    addEnemy(bossType(), pt.x, pt.y);
    if (st.enemies.length) {
      st.enemies[st.enemies.length - 1].height = Engine.heightOf[bossType()] || 2.8;
      st.bossAlive = true;
    }
  }

  /* 调试：?enemies=1 时立刻在玩家前方摆几只怪（截图 / 验 3D 精灵用） */
  function dbgSpawnFew() {
    if (!/(^|[?&])enemies=1/.test((typeof location !== 'undefined' && location.search) || '')) return;
    var pl = st.player;
    var kinds = ['crawler', 'trooper', 'rusher', 'brute', 'spitter'];
    for (var i = 0; i < kinds.length; i++) {
      var ang = pl.angle + (i - 2) * 0.22;
      var d = 4.6 + i * 1.35;
      addEnemy(kinds[i], pl.x + Math.cos(ang) * d, pl.y + Math.sin(ang) * d);
    }
  }

  function addEnemy(type, x, y) {
    var base = DATA.enemies[type];
    (st.seenEnemies || (st.seenEnemies = {}))[type] = 1;   // 图鉴：刷到过就算见过
    var tier = st.d.tier;
    var isBoss = type === 'boss' || type === 'warden';
    var hpMul = isBoss ? 1 : (1 + (tier - 1) * 0.55);
    var def = isBoss ? base.def : base.def + (tier - 1) * 4;
    var dmg = isBoss ? base.dmg : base.dmg * (1 + (tier - 1) * 0.1);
    var af = st.affix || {};
    var spdMul = af.kind === 'speed' ? 1 + (af.value || 0) : 1;
    var defAdd = af.kind === 'def' ? (af.value || 0) : 0;
    var esp = {
      type: type,
      x: x, y: y,
      hp: base.hp * hpMul,
      maxHp: base.hp * hpMul,
      speed: base.speed * (1 + (tier - 1) * 0.03) * spdMul,
      def: def + defAdd,
      dmg: dmg,
      radius: base.radius,
      height: Engine.heightOf[type],
      sprite: Engine.buildEnemy(type),
      frame: 0,
      animT: Math.random() * 3,
      flash: 0,
      fade: 0,
      attackCD: 0.6,
      fireCD: rand(0.9, 2.2),
      ranged: !!base.ranged,
      range: base.range || 0,
      fireRate: base.fireRate || 2.5,
      projSpeed: base.projSpeed || 10,
      dead: false,
      deadT: 0,
      wobble: Math.random() * 6.28,
      stuckT: 0,
      distToCam: 0,
      z: 0, vz: 0, grounded: true,
      elite: false,
      skills: (base.skills || []).map(function (id) {
        var sk = DATA.skills[id];
        return { id: id, name: sk ? sk.name : id, kind: sk ? sk.kind : 'ranged', cd: sk ? sk.cd : 8, t: rand(3, 6.5) };
      }),
      casting: null,
      castT: 0,
      castTarget: null,
      uid: (st.enemySeq = (st.enemySeq || 0) + 1)
    };
    st.enemies.push(esp);
    return esp;
  }

  /* ---------- 玩家 ---------- */
  function updatePlayer(dt) {
    var p = st.player;
    var fx = 0, fy = 0;
    if (keys['KeyW'] || keys['ArrowUp']) { fx += 1; }
    if (keys['KeyS'] || keys['ArrowDown']) { fx -= 1; }
    if (keys['KeyD'] || keys['ArrowRight']) { fy += 1; }
    if (keys['KeyA'] || keys['ArrowLeft']) { fy -= 1; }

    var len = Math.hypot(fx, fy);
    var speed = (keys.shift ? 4.5 : 3.15) * (st.talent.speedMul || 1);
    if (st.ads) speed *= 0.62;
    if (st.slowT > 0) {
      st.slowT -= dt;
      if (st.slowT <= 0) st.slowMul = 1;
    }
    if (st.slowT > 0) speed *= (st.slowMul || 0.5);
    var moving = len > 0;
    st.moving = moving;
    st.sprinting = moving && !!keys.shift && !st.ads;
    st.pitchAbs = Math.abs(p.pitch);
    // 架枪类特性：站定（不在移动、不在开镜走路）时间累计
    st.standT = moving ? 0 : (st.standT || 0) + dt;

    if (moving) {
      fx /= len; fy /= len;
      var dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
      var rightX = -dirY, rightY = dirX;
      var vx = (dirX * fx + rightX * fy) * speed * dt;
      var vy = (dirY * fx + rightY * fy) * speed * dt;
      moveEntity(p, vx, vy, 0.3);
      st.bobPhase += dt * (keys.shift ? 13 : 9);
    } else {
      st.bobPhase += dt * 2;
    }

    /* ---- 垂直方向：重力 / 跳 / 上下坡 ---- */
    var ground = groundAt(p.x, p.y);
    if (st.jumpQueued) {
      st.jumpQueued = false;
      if (p.grounded) {
        p.vz = 4.4;
        p.grounded = false;
        Sound.ui();
        for (var q = 0; q < 4; q++) {
          st.particles.push({
            x: p.x + rand(-.2, .2), y: p.y + rand(-.2, .2), z: p.z + 0.02,
            vx: rand(-1.4, 1.4), vy: rand(-1.4, 1.4), vz: rand(.4, 1.4),
            life: .45, maxLife: .45, color: st.theme.wall, size: .05
          });
        }
      }
    }
    if (!p.grounded) {
      p.vz -= 11.5 * dt;
      p.z += p.vz * dt;
      if (p.z <= ground) {
        // 落地
        var impact = Math.min(1, Math.max(0, -p.vz) / 6);
        if (impact > .25) {
          st.shakeT = Math.max(st.shakeT, .18 + impact * .35);
          Sound.hurt();
          for (var q2 = 0; q2 < 5; q2++) {
            st.particles.push({
              x: p.x + rand(-.25, .25), y: p.y + rand(-.25, .25), z: ground + 0.03,
              vx: rand(-1.8, 1.8), vy: rand(-1.8, 1.8), vz: rand(.2, 1),
              life: .4, maxLife: .4, color: st.theme.wall, size: .05
            });
          }
        }
        p.z = ground; p.vz = 0; p.grounded = true;
      }
    } else {
      // 贴着地形走：上坡直接抬、下坡超过 0.18 就开始掉
      if (ground > p.z) p.z = ground;
      else if (p.z - ground > 0.18) { p.grounded = false; p.vz = 0; }
      else p.z = ground;
    }
    st.airborne = !p.grounded;

    // 后坐恢复
    st.recoilY *= Math.pow(0.001, dt);
    st.recoilTilt *= Math.pow(0.001, dt);

    // 抖动衰减
    st.shakeT = Math.max(0, st.shakeT - dt * 3.5);
    st.shake.x = Math.sin(st.shakeT * 60) * st.shakeT * 9;
    st.shake.y = Math.cos(st.shakeT * 47) * st.shakeT * 6;

    // 天赋回血：只在没在挨打、没在倒地时缓慢回复
    if (st.talent.regen > 0 && st.phase !== 'ko' && !st.ended && p.hp < st.talent.maxHp) {
      p.hp = Math.min(st.talent.maxHp, p.hp + st.talent.regen * dt);
    }

    if (p.hp <= 0 && st.phase !== 'ko' && !st.ended) {
      st.phase = 'ko';
      st.phaseT = 1.6;
      Sound.lose();
      banner('信号中断', true);
    }
  }

  function healPlayer(n) {
    var max = (st.talent && st.talent.maxHp) || DATA.playerHP;
    st.player.hp = Math.min(max, st.player.hp + n);
  }

  function hurtPlayer(n) {
    if (st.ended || st.phase === 'ko') return;
    // 护甲减伤：armor.dr 是 0~0.6 的比例
    var dr = (st.armor && st.armor.dr) || 0;
    var real = Math.max(1, Math.round(n * (1 - dr)));
    st.lastHurt = { raw: n, real: real };
    st.player.hp -= real;
    st.hitFlash = 1;
    st.shakeT = 0.7;
    Sound.hurt();
    el.vignette.classList.remove('hurt');
    void el.vignette.offsetWidth;
    el.vignette.classList.add('hurt');
    if (st.player.hp <= 0) {
      st.player.hp = 0;
      st.phase = 'ko';
      st.phaseT = 1.5;
      Sound.lose();
      banner('信号中断', true);
      mouseDown = false;
    }
  }

  /* ---------- 敌人 ---------- */
  function updateEnemies(dt) {
    var p = st.player;
    for (var i = st.enemies.length - 1; i >= 0; i--) {
      var e = st.enemies[i];
      if (e.dead) {
        e.deadT += dt;
        e.fade = Math.max(0, 1 - e.deadT / 0.75);
        e.height = (Engine.heightOf[e.type] || 1.3) * Math.max(0.1, 1 - e.deadT / 0.75);
        if (e.deadT > 0.75) st.enemies.splice(i, 1);
        continue;
      }
      e.fade = Math.min(1, e.fade + dt * 3);
      e.flash = Math.max(0, e.flash - dt * 4);
      e.attackCD -= dt;
      if (e.ranged) e.fireCD -= dt;

      /* ---- 竖直方向：贴着地形走，遇到更高的台子会跳上去 ---- */
      var groundE = groundAt(e.x, e.y);
      if (e.grounded) {
        if (groundE > e.z + STEP_UP) {
          // 面前的台子太高：起跳
          e.vz = 3.6;
          e.grounded = false;
        } else if (groundE > e.z) {
          e.z = groundE;                 // 上坡 / 小台阶，直接踩上去
        } else if (e.z - groundE > 0.16) {
          e.grounded = false; e.vz = 0;  // 走出台子边缘 → 掉下去
        } else {
          e.z = groundE;
        }
      }
      if (!e.grounded) {
        e.vz -= 11.5 * dt;
        e.z += e.vz * dt;
        if (e.z <= groundE) { e.z = groundE; e.vz = 0; e.grounded = true; }
      }

      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 0.001;
      e.distToCam = d;

      var contact = e.radius + 0.62;

      // 技能：冷却好就起手；起手期间原地不动
      updateEnemySkills(e, dt, d);
      var casting = !!e.casting;

      // 远程敌人（酸囊）：拉开 4.5 格以上、进射程就站定吐酸
      var wantMove = !casting;
      if (e.ranged && !casting) {
        var keepMin = 4.5;
        if (d < keepMin) {
          var away = Math.atan2(-dy, -dx) + Math.sin(st.time * 2 + e.wobble) * 0.4;
          moveEntity(e, Math.cos(away) * e.speed * dt, Math.sin(away) * e.speed * dt, e.radius * 0.8);
          e.animT += dt * 1.6;
          wantMove = false;
        } else if (d <= e.range) {
          if (e.fireCD <= 0 && Engine.lineOfSight(st.map, st.mapW, st.mapH, e.x, e.y, p.x, p.y)) {
            spawnShot(e);
            e.fireCD = e.fireRate;
          }
          e.animT += dt * 0.9;
          wantMove = false;
        }
      }

      if (wantMove && d > contact) {
        var wob = Math.sin(st.time * 1.3 + e.wobble) * 0.25;
        var ang = Math.atan2(dy, dx) + wob;
        var sp = e.speed * dt;
        // 被挡住时沿同一侧持续绕墙（而不是原地左右抖），绕一会儿自然能绕过墙角
        if (e.sideT > 0) {
          e.sideT -= dt;
          ang += (e.sideDir || 1) * Math.PI * 0.5;
        }
        var px0 = e.x, py0 = e.y;
        // 前面是高台就先起跳（跳起来才能踩上去）
        if (e.grounded) {
          var aheadH = groundAt(e.x + Math.cos(ang) * 0.9, e.y + Math.sin(ang) * 0.9);
          if (aheadH - e.z > STEP_UP) { e.vz = 4.0; e.grounded = false; }
        }
        var moved = moveEntity(e, Math.cos(ang) * sp, Math.sin(ang) * sp, e.radius * 0.8);
        e.progMove = (e.progMove || 0) + Math.hypot(e.x - px0, e.y - py0);
        if (!moved && !(e.sideT > 0)) {
          e.sideDir = Math.random() < 0.5 ? 1 : -1;
          e.sideT = rand(0.7, 1.3);
        }
        // 进度看门狗：每 0.6s 结算实际位移，几乎没动就累计卡住时长，超过阈值直接挪位
        e.progT = (e.progT || 0) + dt;
        if (e.progT >= 0.6) {
          var want = e.speed * 0.6 * 0.35;
          if (e.progMove < want) e.stuckT = (e.stuckT || 0) + 0.6;
          else e.stuckT = Math.max(0, (e.stuckT || 0) - 0.9);
          e.progT = 0;
          e.progMove = 0;
          if (e.stuckT > 2.4) {
            // 卡太久：挪到玩家附近，保证这一波一定能被清掉
            relocate(e);
            e.stuckT = 0;
            e.sideT = 0;
          }
        }
        e.animT += dt * (1.4 + e.speed * 0.35);
      } else if (!e.ranged && d <= contact && !casting) {
        if (e.attackCD <= 0) {
          e.attackCD = (e.type === 'boss' || e.type === 'warden') ? 1.35 : 1.0;
          hurtPlayer(e.dmg);
        }
        e.animT += dt * 1.2;
      }
      e.frame = Math.floor(e.animT * 4) % e.sprite.frames.length;

      // 敌人分离
      for (var j = i - 1; j >= 0; j--) {
        var o = st.enemies[j];
        if (o.dead) continue;
        var ox = e.x - o.x, oy = e.y - o.y;
        var od = Math.hypot(ox, oy);
        var minD = (e.radius + o.radius) * 0.85;
        if (od > 0.0001 && od < minD) {
          var push = (minD - od) * 0.5;
          var nx = ox / od, ny = oy / od;
          moveEntity(e, nx * push, ny * push, e.radius * 0.7);
          moveEntity(o, -nx * push, -ny * push, o.radius * 0.7);
        }
      }
    }
  }

  /* ---------- 射击 ---------- */
  function updateShooting(dt) {
    st.fireCD = Math.max(0, st.fireCD - dt);
    st.flashT = Math.max(0, st.flashT - dt * 14);
    st.hitFlash = Math.max(0, st.hitFlash - dt * 6);
    st.spreadHeat = Math.max(1, st.spreadHeat - dt * 2.2);

    if (mouseDown && st.gun.auto) fire();
    if (st.reloading) {
      st.reloadT -= dt;
      st.reloadDip = 90 * Math.sin(Math.PI * clamp(1 - st.reloadT / st.gun.reload, 0, 1));
      if (st.reloadT <= 0) {
        st.reloading = false;
        st.reloadDip = 0;
        st.mag = st.gun.mag;
        syncSlot();
      }
    } else {
      st.reloadDip *= Math.pow(0.002, dt);
    }
  }

  function currentSpread() {
    var g = st.gun;
    var perk = g.perk || {};
    // 基础散布 × 开镜收束 × 连射膨胀 × 位移惩罚 × 腾空惩罚
    var deg = g.spread * (st.ads ? 0.28 : 1);
    if (perk.kind === 'heat') {
      // 泼水：越打越收（不膨胀）
      deg *= Math.max(0.72, 1 - Math.max(0, st.spreadHeat - 1) * (perk.value || 0.3));
    } else {
      deg *= 0.72 + st.spreadHeat * 0.28;              // 1.0 → 1.45
    }
    if (perk.kind === 'steady') deg *= perk.value || 0.88;
    if (perk.kind === 'still' && st.standT >= (perk.still || 0.7)) deg *= 0.75;
    if (st.moving) deg *= st.sprinting ? 2.0 : 1.5;
    if (st.airborne) deg *= 1.7;                     // 空中开枪更飘
    if (st.ads && st.moving) deg *= 0.8;             // 开镜移动的额外惩罚被收束抵消一部分
    if (st.pitchAbs > 0.22) deg *= 1.1;              // 大幅抬枪时略散
    return deg;
  }

  /* 纯函数：给一个特性 + 命中上下文，算伤害倍率（便于单测） */
  function perkMultiplier(perk, ctx) {
    if (!perk) return 1;
    var since = ctx.since == null ? 99 : ctx.since;
    switch (perk.kind) {
      case 'cadence': return since <= (perk.window || 0.85) ? 1 + perk.value : 1;
      case 'first': return since >= (perk.gap || 1.6) ? 1 + perk.value : 1;
      case 'near': return ctx.dist <= (perk.range || 4.5) ? 1 + perk.value : 1;
      case 'stack': return 1 + perk.value * Math.max(0, (ctx.stack || 1) - 1);
      case 'mark': return 1 + perk.value * Math.max(0, (ctx.mark || 1) - 1);
      default: return 1;
    }
  }

  /* 枪械个性：算出这一发的伤害倍率，并更新叠层状态 */
  function perkMul(e, h) {
    var perk = st.gun.perk;
    if (!perk) return 1;
    var p = st.perk || (st.perk = {});
    if (perk.kind === 'stack') {
      if (p.stackTarget === e.uid) p.stack = Math.min(perk.max || 5, (p.stack || 0) + 1);
      else { p.stackTarget = e.uid; p.stack = 1; }
    }
    if (perk.kind === 'mark') {
      p.mark = Math.min(perk.max || 6, (p.mark || 0) + 1);
      p.markT = st.time;
    }
    var lvl = (st.mastery && st.mastery[st.gun.id]) || 1;
    var pScale = 1 + (lvl - 1) * (DATA.mastery.perkPerLevel || 0);
    var perkS = { kind: perk.kind, value: perk.value * pScale, window: perk.window, gap: perk.gap, range: perk.range, max: perk.max };
    return perkMultiplier(perkS, { since: st.shotGap, dist: h.dist, stack: p.stack, mark: p.mark });
  }

  function fire() {
    var g = st.gun;
    if (st.ended || st.paused || st.phase === 'ko') return;
    if (st.reloading) return;
    if (st.fireCD > 0) return;
    if (st.mag <= 0) {
      Sound.dry();
      st.fireCD = 0.25;
      startReload();
      return;
    }
    st.mag--;
    syncSlot();
    st.fireCD = 60 / g.rpm;
    Sound.shoot(g.style);
    st.flashT = 1;
    st.recoilY = Math.min(90, st.recoilY + 26 + g.recoil * 2.6);
    st.recoilTilt = Math.min(0.09, st.recoilTilt + 0.006 * g.recoil);
    st.shakeT = Math.min(0.5, st.shakeT + 0.16 + g.recoil * 0.008);
    st.spreadHeat = Math.min(2.6, st.spreadHeat + g.recoil * 0.035 + (g.style === 'shotgun' ? 0.35 : 0.08));
    // 特性用的开火时间戳（cadence / first 判定「距上一发多久」）
    if (!st.perk) st.perk = {};
    st.shotGap = st.perk.lastFire == null ? 99 : st.time - st.perk.lastFire;
    st.perk.lastFire = st.time;
    if (st.perk.markT != null && st.time - st.perk.markT > 4) st.perk.mark = 0;

    var baseAng = st.player.angle;
    var spreadRad = currentSpread() * Math.PI / 180;
    for (var i = 0; i < g.pellets; i++) {
      var a = baseAng + (Math.random() - 0.5) * spreadRad;
      pellet(g, a);
    }
    if (st.mag <= 0) startReload();
    updateCrosshair();
  }

  // 准星在 hitDist 处指向的世界高度（1.0 = 一个身高单位）。
  // 推导：engine.project 里 y = horizon + unit*0.5 - h*unit，horizon = H*0.5 + pitch*H*0.9，
  //       unit = H/dist → 屏幕中心（y = H*0.5）对应 h = 0.5 + 0.9 * pitch * dist。
  /* 准星射线在 hitDist 处的世界高度：camZ + 0.9*pitch*dist
     （engine 的 project 里 y = horizon + unit*(camZ - z)，屏幕中心对应的 z 就是 camZ） */
  function aimHeight(pitch, dist, who) {
    var pl = who || (st && st.player) || { z: 0, eye: 0.5 };
    return (pl.z || 0) + (pl.eye || 0.5) + 0.9 * pitch * dist;
  }

  function pellet(g, ang) {
    var p = st.player;
    var wallDist = Engine.castDistance(st.map, st.mapW, st.mapH, p.x, p.y, ang, 60);
    var dx = Math.cos(ang), dy = Math.sin(ang);
    var hits = [];

    for (var i = 0; i < st.enemies.length; i++) {
      var e = st.enemies[i];
      if (e.dead) continue;
      var ox = e.x - p.x, oy = e.y - p.y;
      var t = ox * dx + oy * dy;
      if (t <= 0.1) continue;

      // 横向判定：用精灵实际画到的宽度（alpha 包围盒），而不是碰撞半径
      var art = e.sprite;
      var eH = e.height || 1.2;
      var hb = art && art.hit;
      var worldW = art ? eH * art.aspect : eH * 0.75;
      var halfW = (hb ? hb.wFrac : 0.9) * worldW * 0.5;
      // 垂直于射线的有符号偏移
      var perp = ox * -dy + oy * dx;
      var offC = hb ? (hb.centerXFrac - 0.5) * worldW : 0;
      var dPerp = Math.abs(perp - offC);
      if (dPerp > halfW) continue;
      var hitDist = t - Math.sqrt(Math.max(0, halfW * halfW - dPerp * dPerp));
      if (hitDist > wallDist) continue;

      // 纵向判定：同样用可视上下边（叠加敌人脚下的地形高度），头顶再按 head 比例切出头带
      var ez = e.z || 0;
      var visTop = ez + (hb ? eH * (1 - hb.topFrac) : eH);
      var visBot = ez + (hb ? eH * (1 - hb.bottomFrac) : 0);
      var aimH = aimHeight(p.pitch, hitDist);
      if (aimH > visTop || aimH < visBot) continue;
      var headFrac = (DATA.enemies[e.type] && DATA.enemies[e.type].head) || 0.25;
      var head = aimH >= visTop - (visTop - visBot) * headFrac;

      hits.push({ e: e, dist: hitDist, head: head });
    }

    hits.sort(function (a, b) { return a.dist - b.dist; });
    var pierce = g.pierce;
    var perk = g.perk;
    for (var k = 0; k < hits.length; k++) {
      var h = hits[k];
      h.index = k;
      var dmg = g.dmg;
      var mLvl = (st.mastery && st.mastery[g.id]) || 1;
      if (mLvl > 1) dmg *= 1 + (mLvl - 1) * (DATA.mastery.dmgPerLevel || 0);
      if (g.style === 'shotgun') {
        if (h.dist > 12) dmg *= 0.4;
        else if (h.dist > 7) dmg *= 0.68;
      }
      // 穿透衰减：穿过一个目标 -15%，「深膛」特性不衰减
      if (k > 0 && !(perk && perk.kind === 'pen')) dmg *= Math.pow(0.85, k);
      dmg *= perkMul(h.e, h);
      applyDamage(h.e, dmg, h.dist, h.head);
      if (pierce <= 0) break;
      pierce--;
    }
    if (!hits.length) {
      // 打墙火花
      if (wallDist < 40) {
        var wx = p.x + dx * wallDist * 0.98;
        var wy = p.y + dy * wallDist * 0.98;
        sparks(wx, wy, 0.55 + Math.random() * 0.4, '#ffd08a', 3);
      }
    }
  }

  var HEAD_MULT = 2.1;

  function applyDamage(e, dmg, hitDist, head) {
    var pm = (st.gun.perk && st.gun.perk.kind === 'head') ? st.gun.perk.value : HEAD_MULT;
    var real = Math.max(3, dmg * (head ? pm : 1) * (1 - Math.min(90, e.def) / 100));
    e.hp -= real;
    e.flash = 0.85;
    st.dmgTexts.push({
      x: e.x + rand(-0.2, 0.2), y: e.y + rand(-0.2, 0.2),
      z: e.z || 0,
      h: (head ? 1.4 : 1.1) + Math.random() * 0.3,
      text: (head ? '爆头 ' : '') + Math.round(real),
      life: head ? 0.95 : 0.75, maxLife: head ? 0.95 : 0.75,
      color: head ? '#ff9a5a' : (e.type === 'boss' || e.type === 'warden') ? '#ffb9a8' : '#ffd27a',
      size: head ? 0.56 : 0.42
    });
    sparks(e.x - Math.cos(st.player.angle) * 0.2, e.y - Math.sin(st.player.angle) * 0.2,
      head ? 1.0 : 0.8, '#ff9a5a', head ? 8 : 4);
    if (head) {
      st.headshots = (st.headshots || 0) + 1;
      Sound.headshot();
      st.hitFlash = Math.max(st.hitFlash, 1);
      st.shakeT = Math.min(0.6, st.shakeT + 0.1);
    } else {
      Sound.hit();
      st.hitFlash = Math.max(st.hitFlash, 0.7);
    }

    if (e.hp <= 0) {
      e.hp = 0;
      e.dead = true;
      e.deadT = 0;
      st.kills++;
      st.killsByGun[st.gun.id] = (st.killsByGun[st.gun.id] || 0) + 1;
      st.killMarkT = 0.34;
      st.lastKillElite = !!e.elite;
      st.streak = (st.streakT > 0) ? (st.streak + 1) : 1;
      st.streakT = 2.6;
      if (st.streak > (st.streakMax || 0)) st.streakMax = st.streak;
      st.stallT = 0;
      if (e.elite) st.elites = (st.elites || 0) + 1;
      Sound.kill();
      sparks(e.x, e.y, 0.7, '#ffbf6a', 12);
      if (e.type === 'boss' || e.type === 'warden') {
        st.bossKilled = true;
        st.bossAlive = false;
        st.phase = 'victory';
        st.phaseT = 2.2;
        banner(bossName() + ' 倒下', true);
        Sound.win();
        st.shakeT = 1;
      }
    }
  }

  function startReload() {
    if (st.reloading || st.ended) return;
    if (st.mag >= st.gun.mag) return;
    st.reloading = true;
    st.reloadT = st.gun.reload;
    Sound.reload();
  }
  function reload() { startReload(); }

  /* ---------- 视觉状态 ---------- */
  function updateWeapon(dt) {
    var target = st.ads ? 1 : 0;
    var zoom = st.gun.adsZoom || 1.25;
    var targetFov = st.ads ? Math.max(28, 78 / zoom) : 78;
    st.fov += (targetFov - st.fov) * Math.min(1, dt * 12);
  }

  function updateFx(dt) {
    for (var i = st.particles.length - 1; i >= 0; i--) {
      var q = st.particles[i];
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.h += q.vh * dt;
      q.vh -= 2.6 * dt;
      q.life -= dt;
      if (q.life <= 0) st.particles.splice(i, 1);
    }
    for (var j = st.dmgTexts.length - 1; j >= 0; j--) {
      var d = st.dmgTexts[j];
      d.life -= dt;
      d.h += dt * 0.9;
      if (d.life <= 0) st.dmgTexts.splice(j, 1);
    }
  }

  function sparks(x, y, h, color, n) {
    for (var i = 0; i < n; i++) {
      st.particles.push({
        x: x, y: y, h: h,
        vx: rand(-1.4, 1.4), vy: rand(-1.4, 1.4), vh: rand(0.4, 2.2),
        size: rand(0.04, 0.09),
        color: color,
        life: rand(0.25, 0.55), maxLife: 0.55
      });
    }
  }

  /* ---------- HUD ---------- */
  function banner(text, small) {
    if (!el.banner) return;
    if (!text) { el.banner.classList.remove('on'); return; }
    el.banner.textContent = text;
    el.banner.classList.toggle('small', !!small);
    el.banner.classList.add('on');
    clearTimeout(banner._t);
    banner._t = setTimeout(function () { el.banner.classList.remove('on'); }, 1600);
  }

  function updateCrosshair() {
    var gap = 4 + currentSpread() * 3.2;
    var arms = el.crosshair.querySelectorAll('.ch');
    if (arms.length < 4) return;
    arms[0].style.transform = 'translateY(' + (-gap) + 'px)';
    arms[1].style.transform = 'translateY(' + gap + 'px)';
    arms[2].style.transform = 'translateX(' + (-gap) + 'px)';
    arms[3].style.transform = 'translateX(' + gap + 'px)';
    // 开镜时准星交给瞄具（机瞄柱尖 / 红点 / 镜筒十字）自己画，避免两套准心打架
    el.crosshair.style.opacity = st.ads ? '0' : '1';
  }

  function updateHUD() {
    if (!el.killPop) el.killPop = $('killPop');
    if (el.killPop) {
      var on = st.killMarkT > 0;
      el.killPop.className = 'killpop' + (on ? ' on' : '') + (st.lastKillElite ? ' elite' : '');
      if (on) el.killPop.innerHTML = '<b>击杀</b>' + (st.streak >= 2 ? '<i>×' + st.streak + ' 连杀</i>' : '');
    }
    var p = st.player;
    var maxHp = (st.talent && st.talent.maxHp) || DATA.playerHP;
    var pct = Math.max(0, p.hp / maxHp * 100);
    el.hpFill.style.width = pct + '%';
    el.hpNum.textContent = Math.ceil(Math.max(0, p.hp));

    var alive = 0;
    for (var i = 0; i < st.enemies.length; i++) if (!st.enemies[i].dead) alive++;
    var waveNo = Math.min(st.waveIndex + 1, st.d.waves.length);
    var afxTxt = st.affix && st.affix.name ? ' · ' + st.affix.name : '';
    if (st.phase === 'prep' || st.phase === 'break') {
      el.wave.textContent = '第 ' + waveNo + ' 波 · 准备' + afxTxt;
    } else if (st.phase === 'bossIntro') {
      el.wave.textContent = bossName() + ' · 苏醒';
    } else if (st.phase === 'victory') {
      el.wave.textContent = '已完成';
    } else if (st.phase === 'ko') {
      el.wave.textContent = '信号中断';
    } else {
      var left = st.spawnLeft + alive;
      el.wave.textContent = (st.d.boss && st.bossAlive ? 'BOSS · ' : '第 ' + waveNo + ' 波 · ') + '剩余 ' + left;
    }

    var t = Math.floor(st.time);
    el.timer.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    el.mag.textContent = st.mag;
    if (el.gun) {
      var q = st.gun.quality;
      el.gun.textContent = st.gun.name;
      if (q && q.id !== 'std') {
        el.gun.innerHTML = st.gun.name + ' <i style="color:' + q.color + ';font-size:11px">' + q.name + '</i>';
      }
    }
    el.ammo.classList.toggle('empty', st.mag === 0);
    el.hitmarker.classList.toggle('on', st.hitFlash > 0.35);

    // BOSS 血条（只有 Boss 在场时出现）
    if (el.bossBar) {
      var boss = null;
      for (var bi = 0; bi < st.enemies.length; bi++) {
        var be = st.enemies[bi];
        if (!be.dead && (be.type === 'boss' || be.type === 'warden')) { boss = be; break; }
      }
      if (boss) {
        el.bossBar.classList.remove('hidden');
        el.bossName.textContent = bossName();
        var bpct = Math.max(0, Math.min(100, boss.hp / (boss.maxHp || 1) * 100));
        el.bossFill.style.width = bpct + '%';
        var sk = boss.skills && boss.skills[0];
        if (sk) {
          var sdef = DATA.skills[sk.id] || {};
          if (boss.casting) { el.bossSkill.textContent = '起手 · ' + sk.name; }
          else {
            var skLeft = Math.max(0, sk.t || 0);
            el.bossSkill.textContent = sdef.kind === 'control'
              ? sk.name + '（控制） · ' + skLeft.toFixed(1) + 's'
              : sk.name + '（远程） · ' + skLeft.toFixed(1) + 's';
          }
        } else {
          el.bossSkill.textContent = '';
        }
      } else {
        el.bossBar.classList.add('hidden');
      }
    }

    updateCrosshair();
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var p = st.player;
    var bobX = Math.sin(st.bobPhase) * (st.moving ? 6 : 1.6);
    var bobY = Math.abs(Math.cos(st.bobPhase)) * (st.moving ? 6 : 1.5);
    var spreadScale = st.ads ? 0.92 : 1;

    var scene = {
      player: p,
      map: st.map, mapW: st.mapW, mapH: st.mapH,
      heights: st.heights,
      theme: st.theme,
      fov: st.fov,
      enemies: st.enemies,
      shots: st.shots,
      telegraphs: st.telegraphs,
      alarm: st.alarm || 0,
      particles: st.particles,
      dmgTexts: st.dmgTexts,
      shake: st.shake,
      ads: st.ads,
      adsOptic: st.gun.optic || null,
      weapon: {
        art: st.gun.art,
        ads: st.ads,
        recoilY: st.recoilY,
        reloadDip: st.reloadDip,
        swayX: bobX * 0.9 + st.shake.x * 2,
        bobY: bobY,
        tilt: st.recoilTilt * 0.5,
        flashT: st.flashT
      }
    };
    if (scene3d) {
      scene3d.render(scene);
      renderer.renderOverlay(scene);
    } else {
      renderer.render(scene);
    }
    st.renderer = renderer;
  }

  /* ---------- 结束 ---------- */
  function endRaid(success) {
    if (!st || st.ended) return;
    st.ended = true;
    var summary = {
      success: success, aborted: false,
      dungeonId: st.d.id,
      kills: st.kills,
      headshots: st.headshots || 0,
      elites: st.elites || 0,
      bossKilled: !!st.bossKilled,
      affix: st.affix || null,
      killsByGun: st.killsByGun || {},
    seenEnemies: Object.keys(st.seenEnemies || {}),
      streakMax: st.streakMax || 0,
      time: st.time
    };
    finish(summary);
  }

  function finish(summary) {
    mouseDown = false;
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
    cancelAnimationFrame(raf);
    var cb = onEnd;
    var s = st;
    // 保留最后一帧，交给 UI 盖结果面板
    if (s) {
      s.ended = true;
      s.paused = true;
    }
    if (cb) cb(summary);
  }

  return {
    start: start,
    close: close,
    isActive: function () { return !!st; },
    _state: function () { return st; },
    _aimHeight: aimHeight,
    _perkMultiplier: perkMultiplier,
    _currentSpread: currentSpread,
    _applyDamage: applyDamage,
    _groundAt: groundAt
  };
})();
