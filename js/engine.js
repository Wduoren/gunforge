/* ============================================================
 * GUNFORGE · 第一人称射线渲染引擎
 * 纯 Canvas2D：DDA 光线投射 + 公告板敌人 + 程序化枪械视图
 * ============================================================ */
var Engine = (function () {

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function poly(g, pts, fill) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
  }

  function grad(g, x0, y0, x1, y1, stops) {
    var gr = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    return gr;
  }

  /* ============================================================
   * 墙面贴图
   * ============================================================ */
  function makeWallTexture(theme, variant) {
    var size = 64;
    var c = makeCanvas(size, size);
    var g = c.getContext('2d');
    var base = variant === 0 ? theme.wall : variant === 1 ? theme.wall2 : theme.wall3;
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);

    // 旧化噪点
    for (var i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(255,255,255,' + rnd(0.01, 0.05).toFixed(3) + ')';
      var s = rnd(1, 3);
      g.fillRect(rnd(0, size), rnd(0, size), s, s);
    }
    for (i = 0; i < 150; i++) {
      g.fillStyle = 'rgba(0,0,0,' + rnd(0.03, 0.13).toFixed(3) + ')';
      g.fillRect(rnd(0, size), rnd(0, size), rnd(1, 4), rnd(1, 4));
    }

    if (variant === 0) {
      // 混凝土板：横缝 + 铆钉
      g.strokeStyle = 'rgba(0,0,0,.35)';
      g.lineWidth = 2;
      [0, 21, 43].forEach(function (y) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke();
      });
      g.strokeStyle = 'rgba(255,255,255,.06)';
      g.lineWidth = 1;
      [2, 23, 45].forEach(function (y) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke();
      });
      for (var r = 0; r < 4; r++) {
        for (var k = 0; k < 4; k++) {
          var x = 6 + r * 16, y = 7 + k * 21;
          g.fillStyle = 'rgba(0,0,0,.35)';
          g.fillRect(x, y, 2, 2);
          g.fillStyle = 'rgba(255,255,255,.12)';
          g.fillRect(x, y - 1, 1, 1);
        }
      }
    } else if (variant === 1) {
      // 竖向管道 / 加强筋
      for (var v = 0; v < 4; v++) {
        var px = v * 16 + 2;
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(px, 0, 10, size);
        g.fillStyle = 'rgba(255,255,255,.07)';
        g.fillRect(px + 1, 0, 2, size);
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.fillRect(px + 9, 0, 1, size);
      }
      g.fillStyle = 'rgba(0,0,0,.3)';
      g.fillRect(0, 30, size, 3);
      g.fillStyle = 'rgba(255,255,255,.05)';
      g.fillRect(0, 28, size, 1);
    } else {
      // 警示条 / 灯带
      g.save();
      g.globalAlpha = 0.55;
      g.fillStyle = theme.accent;
      g.fillRect(0, 10, size, 3);
      g.fillRect(0, 54, size, 2);
      g.restore();
      g.globalAlpha = 0.16;
      g.fillStyle = theme.accent;
      g.fillRect(0, 12, size, 8);
      g.globalAlpha = 1;
      // 斜纹
      g.strokeStyle = 'rgba(0,0,0,.25)';
      g.lineWidth = 4;
      for (var d = -size; d < size * 2; d += 16) {
        g.beginPath(); g.moveTo(d, size); g.lineTo(d + size, 0); g.stroke();
      }
    }

    // 底部积灰
    var gr = g.createLinearGradient(0, size * 0.6, 0, size);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);

    return c;
  }

  var themeCache = {};
  function buildTheme(theme) {
    var key = theme.wall + '|' + theme.accent;
    if (themeCache[key]) return themeCache[key];
    var built = {
      walls: [makeWallTexture(theme, 0), makeWallTexture(theme, 1), makeWallTexture(theme, 2)],
      floor: theme.floor,
      fog: theme.fog,
      accent: theme.accent,
      wall: theme.wall
    };
    themeCache[key] = built;
    return built;
  }

  /* ============================================================
   * 敌人精灵（程序化绘制）
   * ============================================================ */
  function eyeGlow(g, x, y, r, color) {
    var gr = g.createRadialGradient(x, y, 0, x, y, r * 3);
    gr.addColorStop(0, color);
    gr.addColorStop(0.35, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r * 3, 0, 6.3); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, r * 0.55, 0, 6.3); g.fill();
  }

  function drawShadow(g, cx, cy, rx) {
    var gr = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
    gr.addColorStop(0, 'rgba(0,0,0,.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(cx, cy, rx, rx * 0.22, 0, 0, 6.3); g.fill();
  }

  function drawCrawler(g, t, C, W, H) {
    var cx = W / 2, ground = H - 6;
    drawShadow(g, cx, ground, 30);
    var bob = Math.sin(t * 2) * 1.5;
    var bodyY = 92 + bob;

    // 腿
    var hips = [[-20, -8], [-8, -14], [10, -12], [22, -6]];
    g.lineCap = 'round';
    for (var i = 0; i < hips.length; i++) {
      var swing = Math.sin(t + i * 1.7) * 6;
      var hx = cx + hips[i][0], hy = bodyY + 6;
      var kx = hx + (i < 2 ? -6 : 6) + swing * 0.5;
      var ky = hy + 14;
      var fx = kx + swing;
      var fy = ground - 2;
      g.strokeStyle = C.metal;
      g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.08)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(kx, ky); g.stroke();
    }

    // 躯干
    g.fillStyle = C.color;
    g.beginPath();
    g.ellipse(cx, bodyY, 27, 19, 0, 0, 6.3);
    g.fill();
    // 背甲片
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(cx, bodyY + 5, 24, 12, 0, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.1)';
    g.lineWidth = 1;
    for (var k = -2; k <= 2; k++) {
      g.beginPath();
      g.arc(cx, bodyY, 26, Math.PI * 0.15 + k * 0.28, Math.PI * 0.45 + k * 0.28);
      g.stroke();
    }
    // 背刺
    g.fillStyle = C.metal;
    for (var s = 0; s < 5; s++) {
      var px = cx - 20 + s * 10;
      poly(g, [[px, bodyY - 12], [px + 5, bodyY - 22 - (s % 2) * 3], [px + 8, bodyY - 11]], C.metal);
    }
    // 头
    g.fillStyle = '#2b2018';
    g.beginPath(); g.ellipse(cx + 1, bodyY - 15, 14, 11, 0, 0, 6.3); g.fill();
    g.fillStyle = C.metal;
    g.beginPath(); g.ellipse(cx + 1, bodyY - 18, 12, 7, 0, Math.PI, 0); g.fill();
    // 下颚
    g.fillStyle = 'rgba(0,0,0,.7)';
    g.beginPath(); g.ellipse(cx + 1, bodyY - 9, 9, 4, 0, 0, 6.3); g.fill();
    g.fillStyle = '#d8cfc2';
    for (var th = 0; th < 4; th++) {
      g.fillRect(cx - 6 + th * 4, bodyY - 12, 1.5, 4);
    }
    // 眼
    eyeGlow(g, cx - 3, bodyY - 18, 2.4, '#ff5a3c');
    eyeGlow(g, cx + 6, bodyY - 18, 2.4, '#ff5a3c');
  }

  function drawTrooper(g, t, C, W, H) {
    var cx = W / 2, ground = H - 6;
    drawShadow(g, cx, ground, 26);
    var step = Math.sin(t);
    var bob = Math.abs(Math.sin(t)) * 2;

    // 腿
    g.strokeStyle = C.metal;
    g.lineCap = 'round';
    g.lineWidth = 8;
    g.beginPath(); g.moveTo(cx - 9, 92 + bob); g.lineTo(cx - 9 + step * 5, ground - 4); g.stroke();
    g.beginPath(); g.moveTo(cx + 9, 92 + bob); g.lineTo(cx + 9 - step * 5, ground - 4); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 9, 96); g.lineTo(cx - 9 + step * 5, ground - 4); g.stroke();
    g.beginPath(); g.moveTo(cx + 9, 96); g.lineTo(cx + 9 - step * 5, ground - 4); g.stroke();

    // 躯干
    g.fillStyle = C.color;
    rr(g, cx - 21, 48 + bob, 42, 48, 9); g.fill();
    g.fillStyle = 'rgba(0,0,0,.3)';
    rr(g, cx - 21, 68 + bob, 42, 28, 7); g.fill();
    // 胸甲高光
    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 1.4;
    rr(g, cx - 15, 54 + bob, 30, 26, 5); g.stroke();

    // 肩甲
    g.fillStyle = C.metal;
    rr(g, cx - 31, 50 + bob, 16, 24, 6); g.fill();
    rr(g, cx + 15, 50 + bob, 16, 24, 6); g.fill();

    // 手臂 + 武器
    g.strokeStyle = C.metal;
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(cx + 26, 58 + bob); g.lineTo(cx + 32, 80 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx - 26, 58 + bob); g.lineTo(cx - 20, 84 + bob); g.stroke();
    // 长刀
    g.fillStyle = '#cfd6dd';
    poly(g, [[cx - 22, 84 + bob], [cx - 44, 74 + bob], [cx - 22, 78 + bob]], '#cfd6dd');
    g.fillStyle = 'rgba(0,0,0,.4)';
    poly(g, [[cx - 22, 84 + bob], [cx - 34, 79 + bob], [cx - 22, 81 + bob]], 'rgba(0,0,0,.4)');

    // 头盔
    g.fillStyle = '#2b333c';
    rr(g, cx - 13, 24 + bob, 26, 26, 8); g.fill();
    g.fillStyle = C.color;
    rr(g, cx - 12, 26 + bob, 24, 20, 7); g.fill();
    // 面罩
    g.fillStyle = '#0b0f13';
    rr(g, cx - 10, 36 + bob, 20, 7, 2); g.fill();
    g.fillStyle = '#ff4a3c';
    g.fillRect(cx - 8, 39 + bob, 16, 2);
    var gr = g.createRadialGradient(cx, 40 + bob, 0, cx, 40 + bob, 14);
    gr.addColorStop(0, 'rgba(255,74,60,.55)');
    gr.addColorStop(1, 'rgba(255,74,60,0)');
    g.fillStyle = gr;
    g.fillRect(cx - 16, 30 + bob, 32, 22);

    // 背包
    g.fillStyle = 'rgba(0,0,0,.35)';
    rr(g, cx + 12, 62 + bob, 9, 20, 3); g.fill();
  }

  function drawRusher(g, t, C, W, H) {
    var cx = W / 2, ground = H - 6;
    drawShadow(g, cx, ground, 22);
    var step = Math.sin(t * 1.6);
    var bob = Math.sin(t * 1.6) * 2;
    var lean = 4;

    // 腿
    g.strokeStyle = C.metal;
    g.lineCap = 'round';
    g.lineWidth = 5.5;
    g.beginPath(); g.moveTo(cx - 7, 92); g.lineTo(cx - 10 + step * 8, ground - 3); g.stroke();
    g.beginPath(); g.moveTo(cx + 7, 92); g.lineTo(cx + 10 - step * 8, ground - 3); g.stroke();

    // 躯干（前倾）
    g.save();
    g.translate(cx + lean * 0.25, 0);
    g.rotate(0.08);
    g.fillStyle = C.color;
    poly(g, [[-15, 52 + bob], [15, 50 + bob], [19, 92], [-11, 94]], C.color);
    g.fillStyle = 'rgba(0,0,0,.32)';
    poly(g, [[-6, 55 + bob], [15, 52 + bob], [18, 88], [2, 90]], 'rgba(0,0,0,.32)');
    g.restore();

    // 手臂刀
    g.strokeStyle = C.metal;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(cx + 12, 62 + bob); g.lineTo(cx + 30, 74 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx - 12, 62 + bob); g.lineTo(cx - 26, 80 + bob); g.stroke();
    g.fillStyle = '#b9c4ce';
    poly(g, [[cx + 30, 74 + bob], [cx + 52, 60 + bob], [cx + 32, 70 + bob]], '#b9c4ce');
    poly(g, [[cx - 26, 80 + bob], [cx - 46, 94 + bob], [cx - 28, 86 + bob]], '#b9c4ce');
    g.fillStyle = 'rgba(255,90,60,.5)';
    poly(g, [[cx + 34, 72 + bob], [cx + 50, 61 + bob], [cx + 38, 69 + bob]], 'rgba(255,90,60,.5)');

    // 头
    g.fillStyle = '#241a16';
    g.beginPath(); g.ellipse(cx + 2 + lean * 0.4, 42 + bob, 11, 12, 0, 0, 6.3); g.fill();
    g.fillStyle = C.metal;
    g.beginPath(); g.ellipse(cx + 2 + lean * 0.4, 39 + bob, 11, 8, 0, Math.PI, 0); g.fill();
    eyeGlow(g, cx + 4 + lean * 0.4, 44 + bob, 2.4, '#ff6a3a');
    // 口部尖牙
    g.fillStyle = '#e8dccb';
    for (var i = 0; i < 3; i++) g.fillRect(cx - 4 + i * 4, 51 + bob, 1.6, 3);
  }

  /* 裂隙守卫：低阶周本 Boss。瘦高、独眼、双臂带刃，胸口一块晶体核心 */
  function drawWarden(g, t, C, W, H) {
    var cx = W / 2, ground = H - 7;
    drawShadow(g, cx, ground, 44);
    var bob = Math.sin(t * 1.2) * 2.4;

    // 腿
    g.strokeStyle = C.metal;
    g.lineCap = 'round';
    g.lineWidth = 14;
    g.beginPath(); g.moveTo(cx - 20, 132 + bob); g.lineTo(cx - 26, ground - 3); g.stroke();
    g.beginPath(); g.moveTo(cx + 20, 132 + bob); g.lineTo(cx + 26, ground - 3); g.stroke();
    g.fillStyle = '#1a2220';
    rr(g, cx - 36, ground - 12, 20, 10, 4); g.fill();
    rr(g, cx + 16, ground - 12, 20, 10, 4); g.fill();

    // 胯 + 躯干（瘦高）
    g.fillStyle = C.color;
    poly(g, [[cx - 26, 60 + bob], [cx + 26, 60 + bob], [cx + 20, 134 + bob], [cx - 20, 134 + bob]], C.color);
    // 胸甲
    g.fillStyle = C.metal;
    poly(g, [[cx - 22, 66 + bob], [cx + 22, 66 + bob], [cx + 16, 108 + bob], [cx - 16, 108 + bob]], C.metal);
    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 18, 82 + bob); g.lineTo(cx + 18, 82 + bob); g.stroke();

    // 胸口晶体核心
    var core = g.createRadialGradient(cx, 94 + bob, 2, cx, 94 + bob, 18);
    core.addColorStop(0, '#dcfff4');
    core.addColorStop(0.35, '#4fd6b4');
    core.addColorStop(1, 'rgba(20,60,50,0)');
    g.fillStyle = core;
    g.beginPath(); g.ellipse(cx, 94 + bob, 17, 15, 0, 0, 6.3); g.fill();
    g.fillStyle = '#0e1a17';
    g.beginPath(); g.ellipse(cx, 94 + bob, 6, 5, 0, 0, 6.3); g.fill();

    // 肩甲
    g.fillStyle = C.metal;
    rr(g, cx - 52, 62 + bob, 24, 26, 9); g.fill();
    rr(g, cx + 28, 62 + bob, 24, 26, 9); g.fill();

    // 双臂 + 刃
    g.strokeStyle = C.color;
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(cx - 44, 76 + bob); g.lineTo(cx - 54, 112 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx + 44, 76 + bob); g.lineTo(cx + 54, 112 + bob); g.stroke();
    g.fillStyle = 'rgba(190,230,255,.55)';
    poly(g, [[cx - 56, 106 + bob], [cx - 68, 138 + bob], [cx - 50, 134 + bob]], 'rgba(190,230,255,.5)');
    poly(g, [[cx + 56, 106 + bob], [cx + 68, 138 + bob], [cx + 50, 134 + bob]], 'rgba(190,230,255,.5)');

    // 细长脖子 + 头
    g.strokeStyle = C.metal;
    g.lineWidth = 8;
    g.beginPath(); g.moveTo(cx, 62 + bob); g.lineTo(cx, 40 + bob); g.stroke();
    g.fillStyle = '#1d2624';
    rr(g, cx - 16, 16 + bob, 32, 26, 10); g.fill();
    g.fillStyle = C.color;
    rr(g, cx - 13, 20 + bob, 26, 16, 8); g.fill();
    // 独眼
    eyeGlow(g, cx, 28 + bob, 4.2, '#5cffd0');
    // 头冠
    g.fillStyle = C.metal;
    poly(g, [[cx - 12, 18 + bob], [cx, 2 + bob], [cx + 12, 18 + bob]], C.metal);
    // 悬垂缆线
    g.strokeStyle = 'rgba(90,214,192,.5)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(cx - 14, 104 + bob);
    g.quadraticCurveTo(cx - 8, 124 + bob, cx - 4, 132 + bob);
    g.stroke();
  }

  function drawBoss(g, t, C, W, H) {
    var cx = W / 2, ground = H - 8;
    drawShadow(g, cx, ground, 52);
    var bob = Math.sin(t) * 3;

    // 腿
    g.strokeStyle = C.metal;
    g.lineCap = 'round';
    g.lineWidth = 18;
    g.beginPath(); g.moveTo(cx - 26, 148 + bob); g.lineTo(cx - 34, ground - 4); g.stroke();
    g.beginPath(); g.moveTo(cx + 26, 148 + bob); g.lineTo(cx + 34, ground - 4); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.07)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx - 32, 150); g.lineTo(cx - 38, ground - 8); g.stroke();

    // 躯干
    g.fillStyle = C.color;
    rr(g, cx - 52, 70 + bob, 104, 86, 20); g.fill();
    g.fillStyle = 'rgba(0,0,0,.32)';
    rr(g, cx - 44, 100 + bob, 88, 52, 16); g.fill();
    // 护甲板
    g.fillStyle = C.metal;
    rr(g, cx - 58, 66 + bob, 30, 52, 10); g.fill();
    rr(g, cx + 28, 66 + bob, 30, 52, 10); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.13)';
    g.lineWidth = 2;
    rr(g, cx - 36, 76 + bob, 72, 44, 10); g.stroke();

    // 熔核
    var coreY = 118 + bob;
    var cg = g.createRadialGradient(cx, coreY, 0, cx, coreY, 34);
    cg.addColorStop(0, '#fff2cf');
    cg.addColorStop(0.25, '#ffb02e');
    cg.addColorStop(0.6, 'rgba(255,90,30,.75)');
    cg.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = cg;
    g.beginPath(); g.arc(cx, coreY, 34, 0, 6.3); g.fill();
    g.fillStyle = '#2a1512';
    g.beginPath(); g.arc(cx, coreY, 15, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(255,170,60,.9)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, coreY, 15, 0, 6.3); g.stroke();
    // 裂痕光
    g.strokeStyle = 'rgba(255,140,60,.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx - 14, coreY - 26); g.lineTo(cx - 6, coreY - 10); g.lineTo(cx - 12, coreY + 2);
    g.stroke();

    // 手臂
    g.strokeStyle = C.metal;
    g.lineWidth = 16;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx - 52, 80 + bob); g.lineTo(cx - 74, 126 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx + 52, 80 + bob); g.lineTo(cx + 74, 126 + bob); g.stroke();
    // 拳
    g.fillStyle = C.color;
    g.beginPath(); g.arc(cx - 76, 134 + bob, 15, 0, 6.3); g.fill();
    g.beginPath(); g.arc(cx + 76, 134 + bob, 15, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(255,120,50,.75)';
    g.fillRect(cx - 88, 130 + bob, 6, 3);
    g.fillRect(cx + 82, 130 + bob, 6, 3);

    // 头
    g.fillStyle = '#241a1c';
    g.beginPath(); g.ellipse(cx, 52 + bob, 26, 24, 0, 0, 6.3); g.fill();
    g.fillStyle = C.metal;
    rr(g, cx - 30, 32 + bob, 60, 24, 9); g.fill();
    // 角
    g.fillStyle = C.metal;
    poly(g, [[cx - 28, 38 + bob], [cx - 48, 14 + bob], [cx - 22, 30 + bob]], C.metal);
    poly(g, [[cx + 28, 38 + bob], [cx + 48, 14 + bob], [cx + 22, 30 + bob]], C.metal);
    // 眼
    eyeGlow(g, cx - 10, 50 + bob, 3.2, '#ff4a2a');
    eyeGlow(g, cx + 10, 50 + bob, 3.2, '#ff4a2a');
    g.fillStyle = 'rgba(0,0,0,.6)';
    rr(g, cx - 16, 60 + bob, 32, 5, 2); g.fill();
  }

  /* 蚀虫：矮、快、成群。一个大复眼 + 六条细腿 */
  function drawSwarm(g, t, C, W, H) {
    var cx = W / 2, ground = H - 4;
    drawShadow(g, cx, ground, 20);
    var bob = Math.sin(t * 2.6) * 1.6;
    var bodyY = 58 + bob;

    // 六条细腿
    g.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      var side = i < 3 ? -1 : 1;
      var idx = i % 3;
      var swing = Math.sin(t * 2.6 + i * 1.1) * 5;
      var hx = cx + side * 8;
      var hy = bodyY + 6 + idx * 3;
      g.strokeStyle = i % 2 ? C.metal : 'rgba(0,0,0,.55)';
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(hx, hy);
      g.lineTo(hx + side * (10 + idx * 2) + swing, hy + 8);
      g.lineTo(hx + side * (16 + idx * 4) + swing, ground - 1);
      g.stroke();
    }

    // 身体
    g.fillStyle = C.color;
    g.beginPath(); g.ellipse(cx, bodyY, 17, 13, 0, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.beginPath(); g.ellipse(cx, bodyY + 5, 14, 7, 0, 0, 6.3); g.fill();
    // 背刺
    g.fillStyle = C.metal;
    for (var s = -1; s <= 1; s++) {
      poly(g, [[cx + s * 8, bodyY - 9], [cx + s * 8 + 2, bodyY - 20], [cx + s * 8 + 5, bodyY - 8]], C.metal);
    }
    // 大复眼
    var eg = g.createRadialGradient(cx + 3, bodyY - 6, 1, cx + 3, bodyY - 6, 11);
    eg.addColorStop(0, '#ffe6a8');
    eg.addColorStop(0.4, '#ff7a3c');
    eg.addColorStop(1, 'rgba(120,30,10,.15)');
    g.fillStyle = eg;
    g.beginPath(); g.ellipse(cx + 3, bodyY - 6, 9, 8, 0, 0, 6.3); g.fill();
    g.fillStyle = '#1a0e08';
    g.beginPath(); g.ellipse(cx + 3, bodyY - 6, 3.4, 3.4, 0, 0, 6.3); g.fill();
    // 口器
    g.fillStyle = '#e8dccb';
    for (var th = 0; th < 3; th++) g.fillRect(cx - 3 + th * 3, bodyY + 6, 1.4, 3.4);
  }

  /* 重装蛮兵：慢、厚、带一面推盾 */
  function drawBrute(g, t, C, W, H) {
    var cx = W / 2, ground = H - 5;
    drawShadow(g, cx, ground, 40);
    var step = Math.sin(t * 0.9);
    var bob = Math.abs(Math.sin(t * 0.9)) * 2.2;

    // 粗腿
    g.lineCap = 'round';
    g.strokeStyle = C.metal;
    g.lineWidth = 15;
    g.beginPath(); g.moveTo(cx - 15, 108 + bob); g.lineTo(cx - 18 + step * 4, ground - 2); g.stroke();
    g.beginPath(); g.moveTo(cx + 15, 108 + bob); g.lineTo(cx + 18 - step * 4, ground - 2); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.4)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - 17, 112); g.lineTo(cx - 21 + step * 4, ground - 6); g.stroke();

    // 躯干：上宽下窄
    g.fillStyle = C.color;
    poly(g, [[cx - 34, 42 + bob], [cx + 34, 42 + bob], [cx + 26, 112 + bob], [cx - 26, 112 + bob]], C.color);
    g.fillStyle = 'rgba(0,0,0,.3)';
    poly(g, [[cx - 2, 44 + bob], [cx + 34, 44 + bob], [cx + 26, 110 + bob], [cx - 4, 110 + bob]], 'rgba(0,0,0,.3)');
    // 胸甲焊缝
    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 28, 58 + bob); g.lineTo(cx + 28, 58 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx - 24, 78 + bob); g.lineTo(cx + 24, 78 + bob); g.stroke();

    // 肩甲
    g.fillStyle = C.metal;
    rr(g, cx - 52, 44 + bob, 26, 30, 10); g.fill();
    rr(g, cx + 26, 44 + bob, 26, 30, 10); g.fill();

    // 推盾
    g.fillStyle = '#242c35';
    rr(g, cx - 66, 52 + bob, 22, 66, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.1)';
    rr(g, cx - 63, 58 + bob, 16, 50, 4); g.fill();
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.fillRect(cx - 62, 70 + bob, 14, 3);

    // 手臂
    g.strokeStyle = C.metal;
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + 40, 56 + bob); g.lineTo(cx + 52, 92 + bob); g.stroke();

    // 头（陷在肩里）
    g.fillStyle = '#20262d';
    rr(g, cx - 15, 22 + bob, 30, 26, 9); g.fill();
    g.fillStyle = C.color;
    rr(g, cx - 13, 26 + bob, 26, 16, 7); g.fill();
    g.fillStyle = '#0b0f13';
    rr(g, cx - 11, 33 + bob, 22, 7, 2); g.fill();
    eyeGlow(g, cx - 5, 36 + bob, 2, '#ff7a3c');
    eyeGlow(g, cx + 5, 36 + bob, 2, '#ff7a3c');
    // 呼吸管
    g.strokeStyle = C.metal;
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx + 12, 30 + bob); g.lineTo(cx + 26, 20 + bob); g.stroke();
  }

  /* 酸囊：远程，鼓背 + 细长脖子 */
  function drawSpitter(g, t, C, W, H) {
    var cx = W / 2, ground = H - 4;
    drawShadow(g, cx, ground, 26);
    var bob = Math.sin(t * 1.5) * 2;
    var bodyY = 86 + bob;

    // 后腿 / 前肢
    g.lineCap = 'round';
    g.strokeStyle = C.metal;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(cx - 10, bodyY + 8); g.lineTo(cx - 20, bodyY + 26); g.lineTo(cx - 22, ground - 2); g.stroke();
    g.beginPath(); g.moveTo(cx + 10, bodyY + 8); g.lineTo(cx + 20, bodyY + 26); g.lineTo(cx + 22, ground - 2); g.stroke();
    g.strokeStyle = C.color;
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx - 12, 56 + bob); g.lineTo(cx - 26, 78 + bob); g.lineTo(cx - 24, 94 + bob); g.stroke();
    g.beginPath(); g.moveTo(cx + 12, 56 + bob); g.lineTo(cx + 26, 78 + bob); g.lineTo(cx + 24, 94 + bob); g.stroke();

    // 鼓起的酸囊（背）
    var sg = g.createRadialGradient(cx - 6, bodyY - 12, 4, cx - 2, bodyY - 6, 30);
    sg.addColorStop(0, 'rgba(200,255,120,.95)');
    sg.addColorStop(0.45, 'rgba(140,200,60,.85)');
    sg.addColorStop(1, 'rgba(50,80,20,.85)');
    g.fillStyle = sg;
    g.beginPath(); g.ellipse(cx - 2, bodyY - 6, 24, 21, -0.15, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(20,30,10,.5)';
    g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(cx - 2, bodyY - 6, 24, 21, -0.15, 0, 6.3); g.stroke();
    // 囊内气泡
    g.fillStyle = 'rgba(230,255,180,.5)';
    for (var b = 0; b < 4; b++) {
      g.beginPath();
      g.arc(cx - 12 + b * 8, bodyY - 12 + (b % 2) * 10, 2.4, 0, 6.3);
      g.fill();
    }

    // 身体
    g.fillStyle = C.color;
    g.beginPath(); g.ellipse(cx, bodyY + 10, 20, 15, 0, 0, 6.3); g.fill();
    // 细脖子
    g.strokeStyle = C.color;
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + 2, bodyY - 2); g.lineTo(cx + 6, 44 + bob); g.stroke();
    // 头
    g.fillStyle = C.metal;
    g.beginPath(); g.ellipse(cx + 7, 38 + bob, 12, 10, 0.2, 0, 6.3); g.fill();
    eyeGlow(g, cx + 4, 36 + bob, 1.8, '#c8ff5a');
    eyeGlow(g, cx + 12, 36 + bob, 1.8, '#c8ff5a');
    // 滴酸
    g.fillStyle = 'rgba(170,230,80,.75)';
    g.fillRect(cx + 8, 48 + bob, 2, 5);
    g.fillRect(cx + 12, 52 + bob, 1.6, 4);
  }

  var enemyCache = {};
  var enemySize = { swarm: [76, 92], brute: [118, 136], spitter: [96, 120], warden: [150, 180], boss: [170, 200] };

  /* 量出精灵真正画到的范围（含透明留白的图会让命中判定"打空也算中"）。
   * 返回归一化后的可视框，raid.js 用它算受击/爆头区间。 */
  function measureBounds(canvas) {
    try {
      var g = canvas.getContext('2d');
      var W = canvas.width, H = canvas.height;
      var d = g.getImageData(0, 0, W, H).data;
      var x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          if (d[(y * W + x) * 4 + 3] > 10) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < 0 || y1 < 0) return null;
      return {
        topFrac: y0 / H, bottomFrac: (y1 + 1) / H,
        wFrac: (x1 - x0 + 1) / W,
        centerXFrac: (x0 + x1 + 1) / 2 / W
      };
    } catch (err) { return null; }
  }

  function buildEnemy(type) {
    if (enemyCache[type]) return enemyCache[type];
    var C = DATA.enemies[type];
    var isBoss = type === 'boss' || type === 'warden';
    var size = enemySize[type] || [96, 128];
    var W = isBoss ? size[0] : size[0];
    var H = isBoss ? size[1] : size[1];
    var frames = isBoss ? 2 : 4;
    var draw = type === 'crawler' ? drawCrawler : type === 'trooper' ? drawTrooper :
      type === 'rusher' ? drawRusher : type === 'swarm' ? drawSwarm :
        type === 'brute' ? drawBrute : type === 'spitter' ? drawSpitter :
          type === 'warden' ? drawWarden : drawBoss;
    var out = {
      frames: [], flash: [], aspect: W / H, w: W, h: H,
      height: type === 'boss' ? 2.75 : type === 'warden' ? 2.2 : 0
    };
    for (var i = 0; i < frames; i++) {
      var c = makeCanvas(W, H);
      var g = c.getContext('2d');
      draw(g, (i / frames) * Math.PI * 2, C, W, H);
      out.frames.push(c);
      var f = makeCanvas(W, H);
      var fg = f.getContext('2d');
      fg.drawImage(c, 0, 0);
      fg.globalCompositeOperation = 'source-atop';
      fg.fillStyle = '#fff';
      fg.fillRect(0, 0, W, H);
      out.flash.push(f);
    }
    if (!isBoss) out.height = 0;
    out.hit = measureBounds(out.frames[0]) ||
      { topFrac: 0.04, bottomFrac: 0.98, wFrac: 0.92, centerXFrac: 0.5 };
    enemyCache[type] = out;
    return out;
  }

  var heightOf = {
    crawler: 1.0, trooper: 1.45, rusher: 1.2, boss: 2.8,
    swarm: 0.75, brute: 1.7, spitter: 1.3, warden: 2.2
  };

  /* ============================================================
   * 枪械视图（预渲染）
   * ============================================================ */
  function drawOptic(g, x, y, big, accent) {
    if (big) {
      g.fillStyle = '#14181d';
      rr(g, x, y, 150, 34, 8); g.fill();
      g.fillStyle = '#20262e';
      rr(g, x, y, 150, 26, 8); g.fill();
      // 镜片
      var gr = g.createRadialGradient(x + 18, y + 14, 2, x + 18, y + 14, 22);
      gr.addColorStop(0, 'rgba(120,230,255,.9)');
      gr.addColorStop(0.5, 'rgba(40,90,120,.85)');
      gr.addColorStop(1, 'rgba(10,14,18,.95)');
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(x + 18, y + 15, 13, 16, 0, 0, 6.3); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.25)';
      g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(x + 18, y + 15, 13, 16, 0, 0, 6.3); g.stroke();
      // 调节环
      g.fillStyle = '#0e1216';
      rr(g, x + 62, y + 4, 20, 26, 4); g.fill();
      rr(g, x + 108, y + 4, 14, 26, 4); g.fill();
      // 支架
      g.fillStyle = '#191f26';
      g.fillRect(x + 30, y + 32, 10, 12);
      g.fillRect(x + 112, y + 32, 10, 12);
    } else {
      g.fillStyle = '#151a20';
      rr(g, x, y, 54, 22, 5); g.fill();
      g.fillStyle = '#232b34';
      rr(g, x + 4, y + 3, 46, 12, 4); g.fill();
      var gr2 = g.createRadialGradient(x + 30, y + 10, 1, x + 30, y + 10, 11);
      gr2.addColorStop(0, 'rgba(120,230,255,.95)');
      gr2.addColorStop(0.45, 'rgba(30,90,120,.8)');
      gr2.addColorStop(1, 'rgba(8,12,16,.9)');
      g.fillStyle = gr2;
      g.beginPath(); g.ellipse(x + 30, y + 10, 9, 10, 0, 0, 6.3); g.fill();
      g.strokeStyle = accent;
      g.globalAlpha = 0.55;
      g.lineWidth = 1;
      g.beginPath(); g.ellipse(x + 30, y + 10, 9, 10, 0, 0, 6.3); g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = '#10151a';
      g.fillRect(x + 12, y + 20, 8, 8);
      g.fillRect(x + 44, y + 20, 8, 8);
    }
  }

  function drawMuzzleDevice(g, x, y, w, h, accent) {
    g.fillStyle = '#1b2129';
    rr(g, x, y, w, h, 3); g.fill();
    g.fillStyle = '#2b333d';
    for (var i = 0; i < 3; i++) g.fillRect(x + 5 + i * 7, y + 3, 3, h - 6);
    g.fillStyle = accent;
    g.globalAlpha = 0.5;
    g.fillRect(x + 2, y + h / 2 - 1, w - 4, 2);
    g.globalAlpha = 1;
  }

  // 手套 + 小臂；dir 控制小臂倾斜方向（-1 左，1 右），默认略微向右下
  function drawGlove(g, x, y, scale, dir) {
    var d = dir === undefined ? -0.2 : dir;
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);

    // 小臂 / 袖子：从手腕一直延伸到画布外，避免"枪浮在空中"
    var armLen = 168;
    var armTop = 8;
    var armW = 34;
    var sleeve = grad(g, 0, 0, d * 90, armLen, [
      [0, '#2b343e'], [0.45, '#1c242c'], [1, '#0e1318']
    ]);
    g.fillStyle = sleeve;
    g.beginPath();
    g.moveTo(-armW * 0.44, armTop);
    g.quadraticCurveTo(-armW * 0.52 + d * 60, armLen * 0.5, -armW * 0.46 + d * 92, armLen);
    g.lineTo(armW * 0.66 + d * 92, armLen);
    g.quadraticCurveTo(armW * 0.6 + d * 55, armLen * 0.46, armW * 0.52, armTop);
    g.closePath();
    g.fill();
    // 袖子轮廓高光
    g.strokeStyle = 'rgba(170,200,230,.16)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-armW * 0.42, armTop + 2);
    g.quadraticCurveTo(-armW * 0.5 + d * 60, armLen * 0.5, -armW * 0.44 + d * 92, armLen - 2);
    g.stroke();
    // 袖口收口
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath();
    g.ellipse(d * 20, armTop + 6, armW * 0.5, 7, 0, 0, 6.3);
    g.fill();

    // 手套本体
    var gloveGrad = grad(g, -18, -14, 18, 34, [
      [0, '#39434e'], [0.5, '#2a333c'], [1, '#1b2229']
    ]);
    g.fillStyle = gloveGrad;
    rr(g, -18, -14, 36, 46, 12); g.fill();
    g.fillStyle = 'rgba(150,180,210,.18)';
    rr(g, -16, -12, 30, 12, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.lineWidth = 1.4;
    for (var i = 0; i < 3; i++) {
      g.beginPath(); g.moveTo(-14, 6 + i * 8); g.lineTo(14, 4 + i * 8); g.stroke();
    }
    // 指节高光
    g.strokeStyle = 'rgba(180,205,230,.2)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-15, -10); g.lineTo(13, -12); g.stroke();
    g.restore();
  }

  var gunCache = {};
  function buildGunArt(gun, optic, stab, muzzleAtt) {
    var key = gun.id + '|' + (optic || '-') + '|' + (stab || '-') + '|' + (muzzleAtt || '-');
    if (gunCache[key]) return gunCache[key];

    var W = 640, H = 430;
    var c = makeCanvas(W, H);
    var g = c.getContext('2d');
    var accent = gun.trim || DATA.rarityColor(gun.tier);
    var muzzle = { x: 160, y: 240 };
    var metal = function (x0, y0, x1, y1) {
      return grad(g, x0, y0, x1, y1, [
        [0, '#4d5b6e'], [0.3, '#364252'], [0.58, '#252e3a'], [1, '#141b23']
      ]);
    };
    var dark = '#0c1014';

    g.lineJoin = 'round';

    function bodyHighlight(pts) {
      g.strokeStyle = 'rgba(215,235,255,.3)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
    }

    // 瞄具锚点：ADS 时把该点对齐屏幕中心
    var sight = { x: 360, y: 200 };
    function putOptic(x, y, big) {
      drawOptic(g, x, y, big, accent);
      sight = big ? { x: x + 18, y: y + 15 } : { x: x + 30, y: y + 10 };
    }

    if (gun.style === 'pistol') {
      muzzle = { x: 150, y: 236 };
      // 枪管
      g.fillStyle = dark;
      rr(g, 150, 226, 80, 22, 3); g.fill();
      if (stab) drawMuzzleDevice(g, 138, 224, 22, 26, accent);
      // 套筒
      g.fillStyle = metal(200, 205, 200, 268);
      rr(g, 196, 206, 250, 54, 8); g.fill();
      g.fillStyle = 'rgba(0,0,0,.35)';
      rr(g, 196, 240, 250, 18, 6); g.fill();
      bodyHighlight([[206, 210], [436, 210]]);
      // 防滑纹
      g.strokeStyle = 'rgba(0,0,0,.4)';
      g.lineWidth = 2;
      for (var i = 0; i < 6; i++) {
        g.beginPath(); g.moveTo(392 + i * 8, 216); g.lineTo(386 + i * 8, 250); g.stroke();
      }
      // 套筒座
      g.fillStyle = '#232a33';
      rr(g, 206, 258, 210, 26, 6); g.fill();
      // 握把
      g.fillStyle = metal(330, 280, 400, 400);
      poly(g, [[330, 282], [420, 282], [396, 404], [330, 404]], metal(330, 280, 400, 400));
      g.fillStyle = 'rgba(0,0,0,.28)';
      poly(g, [[342, 292], [360, 292], [350, 398], [336, 398]], 'rgba(0,0,0,.28)');
      // 扳机护圈
      g.strokeStyle = '#2b323b';
      g.lineWidth = 7;
      g.beginPath(); g.arc(330, 288, 24, -0.2, 1.4); g.stroke();
      // 扳机
      g.fillStyle = '#151a1f';
      g.fillRect(330, 288, 6, 18);
      // 准星
      g.fillStyle = '#0e1216';
      g.fillRect(216, 200, 8, 8);
      g.fillRect(420, 200, 8, 8);
      g.fillStyle = accent;
      g.fillRect(218, 202, 4, 3);
      if (optic) putOptic(300, 178, optic === 'prism4');
      else sight = { x: 404, y: 200 };
      drawGlove(g, 354, 360, 1.0, -0.5);
      drawGlove(g, 300, 286, 0.72, 0.3);
    } else if (gun.style === 'smg') {
      muzzle = { x: 112, y: 232 };
      // 枪管
      g.fillStyle = dark;
      rr(g, 118, 222, 90, 18, 3); g.fill();
      if (stab) drawMuzzleDevice(g, 104, 218, 22, 26, accent);
      // 机匣
      g.fillStyle = metal(180, 196, 480, 290);
      rr(g, 180, 200, 280, 72, 10); g.fill();
      bodyHighlight([[192, 206], [450, 206]]);
      g.fillStyle = 'rgba(0,0,0,.28)';
      rr(g, 184, 246, 272, 20, 8); g.fill();
      // 护木
      g.fillStyle = '#232a33';
      rr(g, 118, 208, 120, 44, 8); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.08)';
      g.lineWidth = 1;
      for (var s = 0; s < 4; s++) g.strokeRect(130 + s * 26, 214, 18, 32);
      // 弹匣
      g.fillStyle = metal(300, 270, 350, 380);
      poly(g, [[304, 270], [352, 270], [344, 366], [300, 374]], metal(300, 270, 350, 380));
      g.fillStyle = 'rgba(0,0,0,.3)';
      g.fillRect(312, 286, 26, 60);
      // 握把
      g.fillStyle = '#1d242c';
      poly(g, [[388, 270], [430, 270], [424, 352], [392, 352]], '#1d242c');
      // 枪托
      g.fillStyle = '#1b222a';
      rr(g, 448, 208, 100, 30, 6); g.fill();
      rr(g, 540, 196, 24, 60, 6); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.1)';
      g.strokeRect(456, 213, 84, 18);
      // 顶部导轨
      g.fillStyle = '#0f1418';
      g.fillRect(230, 192, 180, 10);
      if (optic) putOptic(300, 158, optic === 'prism4');
      else {
        g.fillStyle = '#0e1216';
        g.fillRect(236, 184, 7, 10); g.fillRect(396, 184, 7, 10);
        sight = { x: 396, y: 184 };
      }
      drawGlove(g, 404, 312, 1.0, -0.45);
      drawGlove(g, 300, 300, 0.7, 0.35);
    } else if (gun.style === 'shotgun') {
      muzzle = { x: 120, y: 206 };
      // 枪管
      g.fillStyle = metal(120, 190, 380, 230);
      rr(g, 120, 190, 280, 26, 5); g.fill();
      if (stab) drawMuzzleDevice(g, 104, 186, 24, 30, accent);
      // 弹管
      g.fillStyle = '#1d232b';
      rr(g, 150, 218, 230, 18, 6); g.fill();
      // 护木
      g.fillStyle = '#3a3026';
      rr(g, 196, 228, 118, 40, 8); g.fill();
      g.fillStyle = 'rgba(0,0,0,.25)';
      for (var r = 0; r < 3; r++) g.fillRect(206, 236 + r * 9, 98, 2);
      // 机匣
      g.fillStyle = metal(370, 186, 500, 270);
      rr(g, 366, 190, 134, 74, 8); g.fill();
      bodyHighlight([[376, 196], [490, 196]]);
      g.fillStyle = 'rgba(0,0,0,.3)';
      rr(g, 372, 228, 120, 14, 5); g.fill();
      // 弹仓口
      g.fillStyle = '#0d1116';
      g.fillRect(390, 236, 60, 8);
      // 枪托
      g.fillStyle = '#3a3026';
      poly(g, [[498, 196], [592, 214], [592, 300], [498, 266]], '#3a3026');
      g.fillStyle = 'rgba(255,255,255,.07)';
      poly(g, [[498, 200], [586, 218], [586, 236], [498, 220]], 'rgba(255,255,255,.07)');
      // 握把
      g.fillStyle = '#241c15';
      poly(g, [[430, 264], [470, 264], [462, 342], [428, 338]], '#241c15');
      // 顶部
      g.fillStyle = '#0f1418';
      g.fillRect(380, 182, 110, 9);
      if (optic) putOptic(396, 150, optic === 'prism4');
      else sight = { x: 470, y: 182 };
      drawGlove(g, 442, 300, 1.0, -0.4);
      drawGlove(g, 250, 262, 0.9, 0.4);
    } else if (gun.style === 'rifle') {
      muzzle = { x: 108, y: 218 };
      // 枪管
      g.fillStyle = dark;
      rr(g, 110, 208, 130, 20, 3); g.fill();
      if (stab) drawMuzzleDevice(g, 96, 204, 24, 28, accent);
      // 护木
      g.fillStyle = metal(210, 196, 400, 264);
      rr(g, 214, 196, 180, 58, 10); g.fill();
      g.fillStyle = 'rgba(0,0,0,.25)';
      rr(g, 218, 232, 172, 16, 6); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.09)';
      g.lineWidth = 1;
      for (var h = 0; h < 5; h++) g.strokeRect(228 + h * 32, 204, 22, 22);
      // 机匣
      g.fillStyle = metal(380, 190, 540, 276);
      rr(g, 380, 194, 150, 76, 9); g.fill();
      bodyHighlight([[392, 200], [520, 200]]);
      g.fillStyle = 'rgba(0,0,0,.25)';
      rr(g, 386, 240, 136, 22, 7); g.fill();
      // 抛壳口
      g.fillStyle = '#0b0f13';
      rr(g, 414, 208, 54, 16, 3); g.fill();
      // 弹匣
      g.fillStyle = metal(430, 266, 490, 372);
      poly(g, [[432, 266], [492, 266], [480, 366], [438, 372]], metal(430, 266, 490, 372));
      g.fillStyle = 'rgba(0,0,0,.32)';
      g.fillRect(442, 280, 34, 62);
      // 握把
      g.fillStyle = '#1a2128';
      poly(g, [[388, 266], [432, 266], [426, 348], [390, 344]], '#1a2128');
      // 枪托
      g.fillStyle = '#20272f';
      rr(g, 522, 202, 74, 46, 8); g.fill();
      rr(g, 584, 190, 22, 76, 6); g.fill();
      g.fillStyle = 'rgba(255,255,255,.08)';
      rr(g, 530, 208, 58, 10, 4); g.fill();
      // 导轨 + 瞄具
      g.fillStyle = '#0f1418';
      g.fillRect(370, 186, 170, 10);
      if (optic) putOptic(404, 154, optic === 'prism4');
      else sight = { x: 500, y: 186 };
      drawGlove(g, 408, 310, 1.0, -0.4);
      drawGlove(g, 300, 280, 0.85, 0.35);
    } else if (gun.style === 'dmr') {
      muzzle = { x: 96, y: 214 };
      // 长枪管
      g.fillStyle = dark;
      rr(g, 100, 204, 240, 18, 3); g.fill();
      if (stab) drawMuzzleDevice(g, 86, 200, 24, 26, accent);
      // 护木
      g.fillStyle = metal(230, 190, 410, 254);
      rr(g, 236, 192, 170, 56, 10); g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)';
      for (var q = 0; q < 4; q++) g.fillRect(248 + q * 36, 200, 24, 6);
      // 机匣
      g.fillStyle = metal(390, 188, 550, 272);
      rr(g, 392, 190, 152, 76, 9); g.fill();
      // 弹匣
      g.fillStyle = '#1c232b';
      poly(g, [[440, 264], [500, 264], [492, 344], [448, 348]], '#1c232b');
      // 握把
      g.fillStyle = '#171d24';
      poly(g, [[396, 264], [440, 264], [434, 346], [398, 342]], '#171d24');
      // 枪托
      g.fillStyle = '#222a33';
      rr(g, 532, 196, 92, 36, 8); g.fill();
      rr(g, 604, 208, 18, 60, 6); g.fill();
      g.fillStyle = 'rgba(0,0,0,.25)';
      poly(g, [[540, 232], [604, 240], [604, 258], [540, 250]], 'rgba(0,0,0,.25)');
      // 大镜
      g.fillStyle = '#0f1418';
      g.fillRect(378, 184, 170, 10);
      if (optic) {
        putOptic(382, 140, true);
      } else {
        // 机瞄
        g.fillStyle = '#0e1216';
        g.fillRect(392, 172, 8, 14);
        g.fillRect(520, 170, 6, 16);
        sight = { x: 520, y: 172 };
      }
      drawGlove(g, 412, 306, 1.0, -0.4);
      drawGlove(g, 320, 282, 0.85, 0.35);
    } else if (gun.style === 'rail') {
      muzzle = { x: 92, y: 226 };
      // 导轨炮身
      g.fillStyle = '#1a2028';
      rr(g, 150, 188, 360, 92, 12); g.fill();
      var bodyGrad = grad(g, 150, 180, 150, 280, [[0, '#3a4552'], [0.5, '#242c36'], [1, '#12171d']]);
      g.fillStyle = bodyGrad;
      poly(g, [[170, 196], [492, 188], [510, 250], [480, 280], [190, 280], [150, 246]], bodyGrad);
      // 能量槽
      g.strokeStyle = 'rgba(120,230,225,.85)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(210, 260); g.lineTo(430, 254); g.stroke();
      g.strokeStyle = 'rgba(120,230,225,.18)';
      g.lineWidth = 10;
      g.beginPath(); g.moveTo(210, 260); g.lineTo(430, 254); g.stroke();
      // 线圈
      for (var co = 0; co < 4; co++) {
        var x0 = 250 + co * 46;
        g.strokeStyle = 'rgba(70,214,208,.55)';
        g.lineWidth = 5;
        g.beginPath(); g.ellipse(x0, 222, 8, 32, 0, 0, 6.3); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.16)';
        g.lineWidth = 1.5;
        g.beginPath(); g.ellipse(x0, 222, 8, 32, 0, 0, 6.3); g.stroke();
      }
      // 枪管
      g.fillStyle = '#0d1216';
      rr(g, 96, 214, 90, 22, 4); g.fill();
      g.fillStyle = '#2b333d';
      rr(g, 96, 208, 26, 34, 4); g.fill();
      if (stab) drawMuzzleDevice(g, 74, 204, 30, 40, accent);
      // 握把
      g.fillStyle = '#141a20';
      poly(g, [[392, 272], [440, 272], [432, 372], [392, 366]], '#141a20');
      // 枪托
      g.fillStyle = '#1b232b';
      rr(g, 496, 200, 96, 44, 8); g.fill();
      rr(g, 586, 216, 18, 56, 5); g.fill();
      // 导轨 + 瞄具
      g.fillStyle = '#0f1418';
      g.fillRect(250, 182, 250, 10);
      if (optic) putOptic(320, 146, optic === 'prism4');
      else sight = { x: 470, y: 182 };
      // 散热灯
      g.fillStyle = 'rgba(70,214,208,.55)';
      for (var li = 0; li < 3; li++) g.fillRect(470, 216 + li * 14, 18, 4);
      drawGlove(g, 410, 322, 1.05, -0.4);
      drawGlove(g, 300, 292, 0.85, 0.35);
    } else if (gun.style === 'lmg') {
      muzzle = { x: 104, y: 212 };
      // 枪管
      g.fillStyle = dark;
      rr(g, 108, 204, 130, 16, 3); g.fill();
      if (stab) drawMuzzleDevice(g, 90, 200, 24, 26, accent);
      // 散热护罩
      g.fillStyle = metal(150, 188, 380, 246);
      rr(g, 148, 190, 214, 48, 8); g.fill();
      bodyHighlight([[158, 196], [350, 196]]);
      g.fillStyle = 'rgba(0,0,0,.45)';
      for (var vv = 0; vv < 5; vv++) g.fillRect(176 + vv * 34, 200, 20, 12);
      // 方箱机匣
      g.fillStyle = metal(336, 182, 530, 290);
      rr(g, 336, 184, 196, 98, 8); g.fill();
      bodyHighlight([[348, 190], [520, 190]]);
      g.fillStyle = 'rgba(0,0,0,.32)';
      rr(g, 342, 238, 184, 20, 5); g.fill();
      // 弹链入口
      g.fillStyle = '#1a2027';
      rr(g, 356, 232, 56, 28, 4); g.fill();
      // 弹鼓
      var drum = g.createRadialGradient(300, 318, 6, 300, 318, 62);
      drum.addColorStop(0, '#3b4552');
      drum.addColorStop(1, '#141a20');
      g.fillStyle = drum;
      g.beginPath(); g.arc(298, 318, 60, 0, 6.3); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.12)';
      g.lineWidth = 2;
      g.beginPath(); g.arc(298, 318, 46, 0, 6.3); g.stroke();
      g.fillStyle = '#0e1216';
      g.beginPath(); g.arc(298, 318, 12, 0, 6.3); g.fill();
      // 握把
      g.fillStyle = '#1a2129';
      poly(g, [[452, 280], [498, 280], [490, 366], [454, 362]], '#1a2129');
      // 折叠两脚架
      g.strokeStyle = '#242c35';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(196, 240); g.lineTo(168, 330); g.stroke();
      g.beginPath(); g.moveTo(196, 240); g.lineTo(222, 330); g.stroke();
      // 枪托
      g.fillStyle = '#1f272f';
      rr(g, 526, 194, 88, 36, 6); g.fill();
      rr(g, 606, 206, 16, 58, 5); g.fill();
      // 提把导轨
      g.fillStyle = '#0f1418';
      g.fillRect(300, 176, 220, 10);
      if (optic) putOptic(348, 142, optic === 'prism4');
      else {
        g.fillStyle = '#0e1216';
        g.fillRect(360, 164, 7, 12); g.fillRect(472, 164, 6, 12);
        sight = { x: 472, y: 166 };
      }
      drawGlove(g, 422, 330, 1.02, -0.42);
      drawGlove(g, 330, 296, 0.8, 0.36);
    } else if (gun.style === 'sniper') {
      muzzle = { x: 90, y: 208 };
      // 超长枪管
      g.fillStyle = dark;
      rr(g, 94, 200, 300, 14, 3); g.fill();
      g.fillStyle = 'rgba(255,255,255,.07)';
      g.fillRect(94, 202, 298, 3);
      if (stab) drawMuzzleDevice(g, 72, 196, 26, 24, accent);
      // 护木
      g.fillStyle = metal(200, 186, 400, 244);
      rr(g, 198, 190, 200, 44, 9); g.fill();
      g.fillStyle = 'rgba(0,0,0,.34)';
      for (var ns = 0; ns < 5; ns++) g.fillRect(214 + ns * 36, 198, 22, 8);
      // 机匣
      g.fillStyle = metal(386, 184, 552, 268);
      rr(g, 388, 186, 164, 80, 8); g.fill();
      bodyHighlight([[398, 192], [544, 192]]);
      g.fillStyle = 'rgba(0,0,0,.3)';
      rr(g, 394, 232, 152, 22, 5); g.fill();
      // 拉栓
      g.strokeStyle = '#2b333d';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(520, 226); g.lineTo(552, 252); g.stroke();
      g.fillStyle = '#39434e';
      g.beginPath(); g.arc(556, 256, 9, 0, 6.3); g.fill();
      // 枪托 + 托腮板
      g.fillStyle = '#232b33';
      poly(g, [[548, 196], [636, 214], [636, 306], [548, 266]], '#232b33');
      g.fillStyle = 'rgba(255,255,255,.08)';
      rr(g, 556, 214, 60, 12, 4); g.fill();
      // 弹仓
      g.fillStyle = '#141a20';
      rr(g, 404, 262, 72, 16, 4); g.fill();
      // 两脚架
      g.strokeStyle = '#242c35';
      g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(252, 238); g.lineTo(226, 330); g.stroke();
      g.beginPath(); g.moveTo(252, 238); g.lineTo(278, 330); g.stroke();
      // 顶部导轨 + 瞄具
      g.fillStyle = '#0f1418';
      g.fillRect(330, 178, 200, 10);
      if (optic) putOptic(390, 132, optic === 'prism4');
      else {
        g.fillStyle = '#0e1216';
        g.fillRect(404, 162, 8, 16); g.fillRect(498, 160, 6, 18);
        sight = { x: 500, y: 162 };
      }
      drawGlove(g, 424, 320, 1.0, -0.4);
      drawGlove(g, 318, 288, 0.85, 0.35);
    }

    // 枪口件：画在枪管最前端，并把枪口点外移（火光照在件的前端）
    if (muzzleAtt) {
      var mx0 = muzzle.x, my0 = muzzle.y;
      var kind = muzzleAtt;
      var len = kind === 'cork' ? 20 : kind === 'comp' ? 30 : kind === 'harmon' ? 60 : 44;
      var th = kind === 'harmon' ? 22 : kind === 'gyrobarrel' ? 18 : kind === 'heavybarrel' ? 15 : 13;
      g.save();
      // 管身
      g.fillStyle = grad(g, mx0 - len, 0, mx0 + 4, 0, [
        [0, '#5a6a7e'], [0.35, '#3b4757'], [1, '#1b232c']
      ]);
      rr(g, mx0 - len, my0 - th, len + 4, th * 2, kind === 'harmon' ? 8 : 4);
      g.fill();
      // 细节
      if (kind === 'cork') {
        g.fillStyle = 'rgba(0,0,0,.42)';
        for (var mi = 0; mi < 3; mi++) g.fillRect(mx0 - len + 3 + mi * 5, my0 - th + 2, 2, th * 2 - 4);
      } else if (kind === 'comp') {
        g.fillStyle = 'rgba(0,0,0,.55)';
        g.fillRect(mx0 - len + 6, my0 - th + 4, 8, 5);
        g.fillRect(mx0 - len + 6, my0 + th - 9, 8, 5);
        g.fillStyle = 'rgba(255,255,255,.1)';
        g.fillRect(mx0 - len + 6, my0 - 1, 10, 2);
      } else if (kind === 'heavybarrel') {
        g.fillStyle = 'rgba(0,0,0,.4)';
        for (mi = 0; mi < 5; mi++) g.fillRect(mx0 - len + 4 + mi * 7, my0 - th, 2, th * 2);
      } else if (kind === 'harmon') {
        g.fillStyle = 'rgba(0,0,0,.45)';
        for (mi = 0; mi < 4; mi++) g.fillRect(mx0 - len + 10 + mi * 11, my0 - th + 3, 3, th * 2 - 6);
      } else if (kind === 'gyrobarrel') {
        for (mi = 0; mi < 3; mi++) {
          g.strokeStyle = 'rgba(120,240,255,' + (0.55 - mi * 0.12) + ')';
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(mx0 - 8 - mi * 11, my0, 4, th - 1, 0, 0, 6.3);
          g.stroke();
        }
      }
      g.restore();
      muzzle = { x: mx0 - len, y: my0 };
    }

    // 伪透视：枪口端纵向收窄，读作"枪口朝画面深处指"，避免扁平侧视图
    var bore = 246;
    function perspFactor(x) {
      var t = Math.min(1, Math.max(0, (x - 86) / 420));
      return 0.55 + 0.45 * (t * t * (3 - 2 * t));
    }
    var pc = makeCanvas(W, H);
    var pg = pc.getContext('2d');
    for (var sx = 0; sx < W; sx++) {
      var f = perspFactor(sx);
      pg.drawImage(c, sx, 0, 1, H, sx, bore * (1 - f), 1, H * f);
    }
    c = pc;
    g = pg;
    muzzle = { x: muzzle.x, y: bore + (muzzle.y - bore) * perspFactor(muzzle.x) };
    sight = { x: sight.x, y: bore + (sight.y - bore) * perspFactor(sight.x) };

    // 明暗后处理（只作用于枪身像素，避免矩形雾面）
    g.globalCompositeOperation = 'source-atop';
    var sh = g.createLinearGradient(0, 150, 0, 420);
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(0.45, 'rgba(0,0,0,.02)');
    sh.addColorStop(1, 'rgba(0,0,0,.34)');
    g.fillStyle = sh;
    g.fillRect(0, 0, W, H);
    // 边缘压暗，强化体积
    var vg = g.createRadialGradient(W * 0.42, H * 0.46, 90, W * 0.42, H * 0.46, 400);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.16)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    // 描边：黑色剪影向外扩 2px，让枪从场景里跳出来
    var sil = makeCanvas(W, H);
    var sg = sil.getContext('2d');
    sg.drawImage(c, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = 'rgba(0,0,0,.85)';
    sg.fillRect(0, 0, W, H);
    var oc = makeCanvas(W, H);
    var og = oc.getContext('2d');
    var OFF = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]];
    for (var oi = 0; oi < OFF.length; oi++) og.drawImage(sil, OFF[oi][0], OFF[oi][1]);
    og.drawImage(c, 0, 0);

    var art = { canvas: oc, muzzle: muzzle, sight: sight, w: W, h: H };

    /* 开镜专用图：把「枪管一侧」朝瞄具压缩，营造枪口指向屏幕深处的透视收束。
       腰射仍用完整侧视图，开镜用这张。 */
    var adsC = makeCanvas(W, H);
    var ag2 = adsC.getContext('2d');
    var px0 = sight.x, squash = 0.5;
    for (var ac = 0; ac < W; ac++) {
      var dxA = ac - px0;
      if (dxA < 0) {
        var tA = Math.min(1, -dxA / Math.max(1, px0));
        var destX = px0 + dxA * (1 - (1 - squash) * (0.30 + 0.70 * tA));
        ag2.drawImage(oc, ac, 0, 1, H, destX, 0, 1, H);
      }
    }
    ag2.drawImage(oc, px0, 0, W - px0, H, px0, 0, W - px0, H);
    art.ads = adsC;

    gunCache[key] = art;
    return art;
  }

  /* ============================================================
   * 射线工具
   * ============================================================ */
  function castDistance(map, mw, mh, x, y, ang, maxDist) {
    var dx = Math.cos(ang), dy = Math.sin(ang);
    var mapX = Math.floor(x), mapY = Math.floor(y);
    var deltaX = Math.abs(1 / dx), deltaY = Math.abs(1 / dy);
    var stepX, stepY, sideX, sideY;
    if (dx < 0) { stepX = -1; sideX = (x - mapX) * deltaX; }
    else { stepX = 1; sideX = (mapX + 1 - x) * deltaX; }
    if (dy < 0) { stepY = -1; sideY = (y - mapY) * deltaY; }
    else { stepY = 1; sideY = (mapY + 1 - y) * deltaY; }
    var side = 0, dist = 0, guard = 0;
    while (guard++ < 128 && dist < maxDist) {
      if (sideX < sideY) { dist = sideX; sideX += deltaX; mapX += stepX; side = 0; }
      else { dist = sideY; sideY += deltaY; mapY += stepY; side = 1; }
      if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) return dist;
      if (map[mapY * mw + mapX]) return (side === 0 ? sideX - deltaX : sideY - deltaY);
    }
    return maxDist;
  }

  function lineOfSight(map, mw, mh, x0, y0, x1, y1) {
    var ang = Math.atan2(y1 - y0, x1 - x0);
    var d = Math.hypot(x1 - x0, y1 - y0);
    return castDistance(map, mw, mh, x0, y0, ang, d) >= d - 0.02;
  }

  /* ============================================================
   * 渲染器
   * ============================================================ */
  function Raycaster(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.W = 0; this.H = 0;
    this.depth = null;
    this.cam = null;
  }

  Raycaster.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    var W = Math.round(Math.min(1280, window.innerWidth * dpr));
    var H = Math.round(W * window.innerHeight / Math.max(1, window.innerWidth));
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.canvas.width = W;
    this.canvas.height = H;
    this.depth = new Float32Array(W);
    this.ctx = this.canvas.getContext('2d', { alpha: true });
    this.ctx.imageSmoothingEnabled = false;
  };

  Raycaster.prototype.project = function (scene, wx, wy, zWorld) {
    if (!this.cam) return null;
    var cam = this.cam;
    var sx = wx - cam.x, sy = wy - cam.y;
    var invDet = 1 / (cam.planeX * cam.dirY - cam.dirX * cam.planeY);
    var tx = invDet * (cam.dirY * sx - cam.dirX * sy);
    var ty = invDet * (-cam.planeY * sx + cam.planeX * sy);
    if (ty <= 0.12) return null;
    var unit = this.H / ty;
    return {
      x: this.W / 2 * (1 + tx / ty),
      y: cam.horizon + unit * (cam.z - (zWorld || 0)),
      unit: unit, ty: ty
    };
  };

  /* 地形高度双线性采样（与 raid.js 里的 groundAt 同一套口径） */
  function heightAt(scene, x, y) {
    var H2 = scene.heights, w = scene.mapW, h = scene.mapH;
    if (!H2) return 0;
    var fx = x - 0.5, fy = y - 0.5;
    var x0 = Math.floor(fx), y0 = Math.floor(fy);
    var tx = fx - x0, ty = fy - y0;
    function g(cx, cy) {
      if (cx < 0) cx = 0; if (cy < 0) cy = 0;
      if (cx > w - 1) cx = w - 1; if (cy > h - 1) cy = h - 1;
      return H2[cy * w + cx];
    }
    var a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
  }
  var WALL_H = 1.5;

  Raycaster.prototype.render = function (scene) {
    this.resize();
    var ctx = this.ctx, W = this.W, H = this.H;
    var p = scene.player;
    var sh = scene.shake || { x: 0, y: 0 };
    var dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
    var tanHalf = Math.tan((scene.fov || 78) * Math.PI / 360);
    var planeX = -dirY * tanHalf, planeY = dirX * tanHalf;
    var horizon = H * 0.5 + p.pitch * H * 0.9 + sh.y;
    // scene.theme 可以是原始主题（副本 theme）也可以已经 buildTheme 过，两者都接受
    var theme = scene.theme;
    if (!theme || !theme.walls) {
      theme = buildTheme(theme || { wall: '#2a2f38', floor: '#14171c', fog: '#0b0e12', accent: '#ffb02e' });
      scene.theme = theme;
    }

    this.cam = { x: p.x, y: p.y, dirX: dirX, dirY: dirY, planeX: planeX, planeY: planeY, tanHalf: tanHalf, horizon: horizon, z: (p.z || 0) + (p.eye || 0.52) };

    // --- 天空 / 天花板
    var cg = ctx.createLinearGradient(0, 0, 0, horizon);
    cg.addColorStop(0, '#05070a');
    cg.addColorStop(0.65, theme.fog);
    cg.addColorStop(1, theme.wall);
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, W, Math.max(0, horizon));

    // --- 地面（先用主题色兜底，随后按地形高度逐列分带覆盖）
    ctx.fillStyle = theme.floor;
    ctx.fillRect(0, Math.max(0, horizon), W, H - Math.max(0, horizon));

    // 地平线微光
    ctx.fillStyle = 'rgba(255,255,255,.035)';
    ctx.fillRect(0, horizon - 1, W, 2);

    // --- 墙体
    var map = scene.map, mw = scene.mapW, mh = scene.mapH;
    var depth = this.depth;
    var posX = p.x, posY = p.y;
    var texW = 64;
    var heights = scene.heights;
    var camZ = this.cam.z;
    var bandN = 8;
    // 地面基色（按地形高度做明暗：高处提亮、洼地压暗，坡度就看得出来了）
    var flR = 20, flG = 23, flB = 28;
    var mfl = /^#?([0-9a-f]{6})$/i.exec(theme.floor || '');
    if (mfl) {
      flR = parseInt(mfl[1].slice(0, 2), 16);
      flG = parseInt(mfl[1].slice(2, 4), 16);
      flB = parseInt(mfl[1].slice(4, 6), 16);
    }
    function shadeCol(t) {
      var r, g, b;
      if (t >= 0) {
        r = Math.round(flR + (255 - flR) * t);
        g = Math.round(flG + (255 - flG) * t);
        b = Math.round(flB + (255 - flB) * t);
      } else {
        r = Math.round(flR * (1 + t));
        g = Math.round(flG * (1 + t));
        b = Math.round(flB * (1 + t));
      }
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    for (var x = 0; x < W; x++) {
      var camX = (2 * x) / W - 1;
      var rdx = dirX + planeX * camX;
      var rdy = dirY + planeY * camX;
      var mapX = Math.floor(posX), mapY = Math.floor(posY);
      var deltaX = (rdx === 0) ? 1e30 : Math.abs(1 / rdx);
      var deltaY = (rdy === 0) ? 1e30 : Math.abs(1 / rdy);
      var stepX, stepY, sideX, sideY;
      if (rdx < 0) { stepX = -1; sideX = (posX - mapX) * deltaX; }
      else { stepX = 1; sideX = (mapX + 1 - posX) * deltaX; }
      if (rdy < 0) { stepY = -1; sideY = (posY - mapY) * deltaY; }
      else { stepY = 1; sideY = (mapY + 1 - posY) * deltaY; }

      var side = 0, tile = 0, guard = 0;
      while (guard++ < 96) {
        if (sideX < sideY) { sideX += deltaX; mapX += stepX; side = 0; }
        else { sideY += deltaY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) { tile = 1; break; }
        var cell = map[mapY * mw + mapX];
        if (cell) { tile = cell; break; }
      }

      var perp = side === 0 ? (sideX - deltaX) : (sideY - deltaY);
      if (perp < 0.02) perp = 0.02;
      depth[x] = perp;

      /* ---- 地形：把这一列从远到近切 8 段，每段按采样到的地面高度定 y ---- */
      if (heights) {
        var dNear = Math.max(0.4, perp * 0.05);
        var yPrev = null, hPrev = null;
        for (var b = 1; b <= bandN; b++) {
          var tb = b / bandN;
          var dd = perp * Math.pow(dNear / perp, tb);      // 几何级数：近处细分
          var wx = posX + rdx * dd, wy = posY + rdy * dd;
          var gh = heightAt(scene, wx, wy);
          var yy = horizon + (H / dd) * (camZ - gh);
          if (yPrev !== null && yy > yPrev + 0.6) {
            // 只有「高度跳变 + 屏幕上出现明显竖直落差」才当成崖面，斜坡不会被误判
            var riser = hPrev !== null && (gh - hPrev) > 0.30 && (yy - yPrev) > 3;
            // 亮度只跟地形高度走（远近的明暗交给上层雾渐变，避免出现横向分层）
            var lite = 0.10 + gh * 0.5;
            ctx.fillStyle = riser
              ? shadeCol(-0.42)
              : shadeCol(Math.max(-0.45, Math.min(0.42, lite)));
            var yTop = yPrev - 0.5, yBot = Math.min(H, yy) + 0.5;
            ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
            if (riser) {
              // 崖顶压一条亮边，台阶感更清楚
              ctx.fillStyle = shadeCol(0.4);
              ctx.fillRect(x, yPrev, 1, 1.5);
            }
          }
          yPrev = yy; hPrev = gh;
          if (yy >= H) break;
        }
      }

      var wallBase = heights ? heightAt(scene, mapX + 0.5, mapY + 0.5) : 0;
      var wallTop = wallBase + WALL_H;
      var unit = H / perp;
      var lineH = WALL_H * unit;
      var y0 = horizon + unit * (camZ - wallTop);

      var wallX = side === 0 ? posY + perp * rdy : posX + perp * rdx;
      wallX -= Math.floor(wallX);
      var tex = theme.walls[(tile - 1) % theme.walls.length] || theme.walls[0];
      var texX = Math.floor(wallX * texW);
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) texX = texW - 1 - texX;
      if (texX < 0) texX = 0; if (texX >= texW) texX = texW - 1;

      ctx.drawImage(tex, texX, 0, 1, 64, x, y0, 1, lineH);

      var fog = Math.min(0.86, perp * 0.052);
      var shade = fog + (side === 1 ? 0.13 : 0);
      if (shade > 0.94) shade = 0.94;
      ctx.fillStyle = 'rgba(4,6,9,' + shade.toFixed(3) + ')';
      ctx.fillRect(x, y0, 1, lineH + 1);
    }

    // --- 距离雾：贴着地面往上压一层，让远处地形自然变暗
    var fg2 = ctx.createLinearGradient(0, horizon, 0, H);
    fg2.addColorStop(0, theme.fog);
    fg2.addColorStop(0.42, 'rgba(12,16,21,0.20)');
    fg2.addColorStop(1, 'rgba(5,7,10,0.30)');
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = fg2;
    ctx.fillRect(0, Math.max(0, horizon), W, H - Math.max(0, horizon));
    ctx.globalAlpha = 1;

    // --- 敌人
    this.renderTelegraphs(scene);
    this.renderEnemies(scene);
    // --- 敌方投射物（酸液弹 / 技能弹）
    this.renderShots(scene);

    // --- 粒子与飘字
    this.renderParticles(scene);
    this.renderDamageText(scene);

    // --- 覆盖层（枪械 / 瞄具 / 危险区警示 / 暗角）：3D 模式下由 renderOverlay 画在 2D 层上
    this.renderOverlay(scene);
  };

  /* 2D 覆盖层：枪械、瞄具、危险区警示、暗角。3D 渲染器只负责世界，这一层单独画在最上面。 */
  Raycaster.prototype.renderOverlay = function (scene) {
    this.resize();
    var ctx = this.ctx, W = this.W, H = this.H;

    // --- 枪械
    this.renderWeapon(scene);

    // --- 瞄具叠加
    this.renderScope(scene);

    // --- 站在危险区里：脚下一圈警示光环
    this.renderAlarm(scene);

    // --- 暗角
    if (!scene.ads || !scene.adsOptic) {
      var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
  };

  Raycaster.prototype.renderEnemies = function (scene) {
    var ctx = this.ctx, W = this.W, depth = this.depth;
    var list = scene.enemies.slice().sort(function (a, b) {
      return b.distToCam - a.distToCam;
    });
    var cam = this.cam;

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var pr = this.project(scene, e.x, e.y, e.z || 0);
      if (!pr) continue;
      var ty = pr.ty;
      if (ty > 60) continue;
      var unit = pr.unit;
      var heightPx = (e.height || 1.3) * unit;
      var widthPx = heightPx * (e.sprite ? e.sprite.aspect : 0.75);
      var feet = pr.y;
      var top = feet - heightPx;
      var left = pr.x - widthPx / 2;

      var sprite = e.sprite;
      var frame = sprite.frames[e.frame % sprite.frames.length];
      var x0 = Math.max(0, Math.floor(left));
      var x1 = Math.min(W - 1, Math.ceil(left + widthPx));
      var alpha = e.fade === undefined ? 1 : e.fade;
      if (alpha <= 0.02) continue;

      ctx.globalAlpha = alpha;
      for (var x = x0; x <= x1; x++) {
        if (depth[x] <= ty) continue;
        var u = (x + 0.5 - left) / widthPx;
        var sx = Math.floor(u * sprite.w);
        if (sx < 0) sx = 0; if (sx >= sprite.w) sx = sprite.w - 1;
        ctx.drawImage(frame, sx, 0, 1, sprite.h, x, top, 1, heightPx);
      }

      // 命中闪白
      if (e.flash > 0.01) {
        var fc = sprite.flash[e.frame % sprite.flash.length];
        ctx.globalAlpha = Math.min(0.85, e.flash);
        for (x = x0; x <= x1; x++) {
          if (depth[x] <= ty) continue;
          var u2 = (x + 0.5 - left) / widthPx;
          var sx2 = Math.floor(u2 * sprite.w);
          if (sx2 < 0) sx2 = 0; if (sx2 >= sprite.w) sx2 = sprite.w - 1;
          ctx.drawImage(fc, sx2, 0, 1, sprite.h, x, top, 1, heightPx);
        }
      }

      // 精英/Boss 名字与浮动血条（只在画得出来的时候画）
      var big = e.elite || e.type === 'boss' || e.type === 'warden';
      if (big && alpha >= 1) {
        ctx.globalAlpha = 1;
        var hb2 = (e.sprite && e.sprite.hit) || null;
        var topFrac = hb2 ? hb2.topFrac : 0.02;
        var cxFrac = hb2 ? hb2.centerXFrac : 0.5;
        // 精灵图四周有透明留白：血条贴到"真正画出来的头顶"，而不是画布顶端
        var visTopY = top + heightPx * topFrac;
        var cx2 = pr.x + (cxFrac - 0.5) * widthPx;
        var nameTxt = e.name || (e.type === 'boss' ? '熔核巨像' : e.type === 'warden' ? '裂隙守卫' : '精英');
        var barW = Math.min(200, Math.max(70, widthPx * 0.92));
        var barX = cx2 - barW / 2;
        var barY = visTopY - (e.type === 'boss' || e.type === 'warden' ? 26 : 18);
        var hpv = typeof e.hp === 'number' ? e.hp : 1;
        var maxv = typeof e.maxHp === 'number' && e.maxHp > 0 ? e.maxHp : Math.max(1, hpv);
        var pct = Math.max(0, Math.min(1, hpv / maxv));
        if (!isFinite(pct)) pct = 1;
        ctx.font = 'bold ' + Math.max(10, W * 0.0095) + 'px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.fillText(nameTxt, cx2 + 1, barY - 3);
        ctx.fillStyle = e.elite ? '#ffd27a' : 'rgba(255,120,90,.95)';
        ctx.fillText(nameTxt, cx2, barY - 4);

        ctx.fillStyle = 'rgba(6,9,12,.78)';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 8);
        ctx.fillStyle = pct > 0.5 ? (e.elite ? '#ffc35a' : '#ff6f5c')
          : pct > 0.22 ? '#ffb02e' : '#ff4a4a';
        ctx.fillRect(barX, barY, barW * pct, 6);
        // 技能冷却小格：起手时闪烁，冷却中按比例填充
        if (e.skills && e.skills.length) {
          var sk = DATA.skills[e.skills[0].id];
          var cdp = e.casting ? 1 : 1 - Math.max(0, Math.min(1, e.skills[0].t / (sk ? sk.cd : 8)));
          ctx.fillStyle = 'rgba(255,255,255,.12)';
          ctx.fillRect(barX, barY + 8, barW, 2);
          ctx.fillStyle = e.casting ? '#ff5d6c' : 'rgba(122,208,255,.9)';
          ctx.fillRect(barX, barY + 8, barW * cdp, 2);
        }
      }
      ctx.globalAlpha = 1;
    }
  };

  /* 技能预警圈：贴地面画的椭圆警示区，中心越亮代表快落地了 */
  Raycaster.prototype.renderTelegraphs = function (scene) {
    var ctx = this.ctx, W = this.W, depth = this.depth;
    var list = scene.telegraphs || [];
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      var t = Math.max(0, Math.min(1, g.t / g.dur));
      var gz = scene.heights ? heightAt(scene, g.x, g.y) : 0;
      var pr = this.project(scene, g.x, g.y, gz);
      if (!pr) continue;
      var rx = (g.r || 2) * pr.unit * 0.55;
      var ry = rx * 0.42;
      var col = Math.floor(pr.x);
      // 圈心被墙挡住就不画（避免预警圈穿墙浮在空中）
      if (col >= 0 && col < W && g.dur) {
        var dNear = depth[col];
        for (var k = -1; k <= 1; k++) {
          var cc = col + k * Math.max(4, Math.floor(rx * 0.6));
          if (cc >= 0 && cc < W && depth[cc] > 0 && depth[cc] < dNear) dNear = depth[cc];
        }
        if (dNear > 0 && dNear < pr.ty - 0.4) continue;
      }
      var isRanged = g.kind !== 'control';
      // 危险区：中心留空、越靠边越浓（径向渐变做，压成椭圆）—— 既能看清地面，也一眼看出边界
      var base = g.color || '#ff7a3d';
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.scale(1, ry / Math.max(0.001, rx));
      var grd = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      grd.addColorStop(0, isRanged ? 'rgba(255,122,61,0.05)' : 'rgba(140,160,255,0.05)');
      grd.addColorStop(0.72, isRanged ? 'rgba(255,122,61,0.10)' : 'rgba(140,160,255,0.09)');
      grd.addColorStop(1, isRanged
        ? 'rgba(255,110,60,' + (0.26 + t * 0.34) + ')'
        : 'rgba(150,150,255,' + (0.22 + t * 0.28) + ')');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, 6.3);
      ctx.fill();
      ctx.restore();
      // 外圈：真正的伤害半径
      ctx.globalAlpha = 0.55 + t * 0.4;
      ctx.strokeStyle = base;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(pr.x, pr.y, rx, ry, 0, 0, 6.3);
      ctx.stroke();
      // 扫描弧：从 12 点顺时针扫满一圈 = 前摇结束、技能落地
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(pr.x, pr.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, t) * 6.283);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  Raycaster.prototype.renderShots = function (scene) {
    var ctx = this.ctx, W = this.W, depth = this.depth;
    var list = scene.shots || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var t = Math.max(0, Math.min(1, s.t / s.dur));
      var wx = s.x0 + (s.x1 - s.x0) * t;
      var wy = s.y0 + (s.y1 - s.y0) * t;
      var arc = Math.sin(t * Math.PI) * 0.45; // 抛物线：酸液是抛过来的
      var base = scene.heights ? heightAt(scene, wx, wy) : 0;
      var pr = this.project(scene, wx, wy, base + (s.h || 1.1) + arc);
      if (!pr) continue;
      var col = Math.floor(pr.x);
      if (col >= 0 && col < W && depth[col] < pr.ty) continue; // 墙后不画
      var r = Math.max(2.2, Math.min(15 * (s.size || 1), 0.1 * pr.unit * (s.size || 1)));
      var gr = ctx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, r * 2.0);
      gr.addColorStop(0, '#f4ffc8');
      gr.addColorStop(0.32, s.color || '#b6ff6a');
      gr.addColorStop(1, 'rgba(70,120,20,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 2.0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#fbffe8';
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 0.55, 0, 6.3); ctx.fill();
    }
  };

  Raycaster.prototype.renderParticles = function (scene) {
    var ctx = this.ctx;
    var ps = scene.particles || [];
    for (var i = 0; i < ps.length; i++) {
      var q = ps[i];
      var pr = this.project(scene, q.x, q.y, (q.z || 0) + (q.h || 0.9));
      if (!pr) continue;
      var s = Math.max(1, (q.size || 0.07) * pr.unit);
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life / q.maxLife));
      ctx.fillStyle = q.color;
      ctx.fillRect(pr.x - s / 2, pr.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  };

  Raycaster.prototype.renderDamageText = function (scene) {
    var ctx = this.ctx;
    var ds = scene.dmgTexts || [];
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      var pr = this.project(scene, d.x, d.y, (d.z || 0) + d.h);
      if (!pr) continue;
      var a = Math.max(0, Math.min(1, d.life / d.maxLife));
      var size = Math.max(12, Math.min(30, (d.size || 0.5) * pr.unit));
      ctx.globalAlpha = a;
      ctx.font = '800 ' + size + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = d.color || '#ffd27a';
      ctx.fillText(d.text, pr.x, pr.y);
    }
    ctx.globalAlpha = 1;
  };

  var OPTIC_KIND = { holo: 'reflex', reddot: 'reflex', prism2: 'tube2', prism4: 'tube' };
  /* 瞄具类别：iron=机械瞄具 / reflex=红点全息 / tube2=2 倍镜 / tube=4 倍镜 */
  function opticKind(id) {
    if (!id || id === 'ironclad') return 'iron';
    return OPTIC_KIND[id] || 'reflex';
  }

  function roundRect(ctx, x, y, w, h, r) {
    if (r > h / 2) r = h / 2;
    if (r > w / 2) r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ---------- 开镜视野：只画瞄具，不画枪身（v0.9） ---------- */
  Raycaster.prototype.renderSightPicture = function (w, ctx, kind, s0) {
    var W = this.W, H = this.H;
    var k = H / 900;
    var cx = W * 0.5 + (w.swayX || 0) * 0.30;
    var cy = H * 0.5 + (w.bobY || 0) * 0.26 + (w.recoilY || 0) * 0.22 + (w.reloadDip || 0) * 0.85;

    if (kind === 'iron') {
      var bodyTop = cy + 104 * k;
      // 机匣 / 护木的上半截：从画面底部升起来的一块梯形剪影
      ctx.fillStyle = '#12181f';
      ctx.beginPath();
      ctx.moveTo(cx - 132 * k, H);
      ctx.lineTo(cx - 96 * k, bodyTop + 16 * k);
      ctx.lineTo(cx + 96 * k, bodyTop + 16 * k);
      ctx.lineTo(cx + 132 * k, H);
      ctx.closePath();
      ctx.fill();
      // 顶面高光，给个厚度感
      ctx.fillStyle = 'rgba(150,178,204,.20)';
      ctx.fillRect(cx - 96 * k, bodyTop + 15 * k, 192 * k, 1.6 * k);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(cx - 96 * k, bodyTop + 17 * k, 192 * k, 2.4 * k);

      // 后照门：两块耳 + 中间缺口（缺口就是瞄准基准）
      var earW = 26 * k, earH = 40 * k, gap = 26 * k, earY = bodyTop + 16 * k - earH;
      ctx.fillStyle = '#0e141a';
      ctx.fillRect(cx - gap * 0.5 - earW, earY, earW, earH);
      ctx.fillRect(cx + gap * 0.5, earY, earW, earH);
      ctx.fillStyle = 'rgba(170,198,224,.16)';
      ctx.fillRect(cx - gap * 0.5 - earW, earY, earW, 1.4 * k);
      ctx.fillRect(cx + gap * 0.5, earY, earW, 1.4 * k);

      // 前准星柱：柱尖正好落在准心上，柱脚接进机匣
      var postW = 4.4 * k, postTop = cy, postBot = bodyTop + 24 * k;
      ctx.fillStyle = '#1b232c';
      ctx.fillRect(cx - postW * 0.5, postTop, postW, postBot - postTop);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(cx + postW * 0.5 - 1.2 * k, postTop, 1.2 * k, postBot - postTop);
      // 柱尖胡萝卜点
      ctx.fillStyle = 'rgba(255,186,74,.95)';
      ctx.beginPath();
      ctx.arc(cx, postTop + 1.2 * k, 1.9 * k, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,186,74,.18)';
      ctx.beginPath();
      ctx.arc(cx, postTop + 1.2 * k, 6.5 * k, 0, 6.3);
      ctx.fill();
      return;
    }

    // 红点 / 全息：镜框 + 镜片 + 红点
    var frameW = 176 * k, frameH = 152 * k;
    var fx = cx - frameW * 0.5, fy = cy - frameH * 0.5;
    // 支架
    ctx.fillStyle = '#12181f';
    ctx.beginPath();
    ctx.moveTo(cx - 92 * k, H);
    ctx.lineTo(cx - 44 * k, fy + frameH * 0.88);
    ctx.lineTo(cx + 44 * k, fy + frameH * 0.88);
    ctx.lineTo(cx + 92 * k, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(150,178,204,.14)';
    ctx.fillRect(cx - 44 * k, fy + frameH * 0.88, 88 * k, 1.4 * k);
    // 镜框（挖洞）
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, fx, fy, frameW, frameH, 18 * k);
    ctx.arc(cx, cy, frameH * 0.40, 0, 6.283, true);
    ctx.fillStyle = '#0d1319';
    ctx.fill('evenodd');
    ctx.restore();
    // 框内一圈亮边
    ctx.strokeStyle = 'rgba(168,198,224,.22)';
    ctx.lineWidth = 1.4 * k;
    ctx.beginPath();
    ctx.arc(cx, cy, frameH * 0.40, 0, 6.283);
    ctx.stroke();
    // 镜片：淡淡的镀膜反光
    var lg = ctx.createRadialGradient(cx - 22 * k, cy - 26 * k, 4 * k, cx, cy, frameH * 0.40);
    lg.addColorStop(0, 'rgba(120,190,220,.15)');
    lg.addColorStop(0.55, 'rgba(40,80,110,.10)');
    lg.addColorStop(1, 'rgba(8,14,20,.34)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(cx, cy, frameH * 0.40, 0, 6.283);
    ctx.fill();
    // 红点 + 光晕
    ctx.fillStyle = 'rgba(255,70,50,.16)';
    ctx.beginPath(); ctx.arc(cx, cy, 10 * k, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,86,62,.96)';
    ctx.beginPath(); ctx.arc(cx, cy, 2.3 * k, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,214,190,.9)';
    ctx.beginPath(); ctx.arc(cx, cy, 0.9 * k, 0, 6.3); ctx.fill();
  };

  Raycaster.prototype.renderWeapon = function (scene) {
    var w = scene.weapon;
    if (!w || !w.art) return;
    var ctx = this.ctx, W = this.W, H = this.H;
    var art = w.art;
    var ads = !!w.ads;
    var s0 = H / 700;

    /* ---------- 开镜：不画枪械模型，只画「瞄具视野」 ---------- */
    if (ads) {
      var kind = opticKind(scene.adsOptic);
      w.muzzleX = W * 0.5;
      w.muzzleY = H * 0.70;
      if (kind === 'tube') {
        w.muzzleY = H * 0.74;
        this._flash(w, ctx, W, H, s0 * 0.7);
        return;
      }
      this.renderSightPicture(w, ctx, kind, s0);
      return;
    }

    /* ---------- 腰射：侧视图，枪身压在右下角 ---------- */
    var s = s0 * 0.9;
    var sway = w.swayX || 0, bob = w.bobY || 0, rec = w.recoilY || 0, dip = w.reloadDip || 0;
    var ang = (w.tilt || 0) + 0.33;
    var mx = W * 0.5 + W * 0.03 + sway;
    var my = H * 0.77 + bob + rec + dip;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    ctx.scale(s, s);
    ctx.drawImage(art.canvas, -art.muzzle.x, -art.muzzle.y);
    ctx.restore();

    w.muzzleX = mx; w.muzzleY = my;
    this._flash(w, ctx, W, H, s);
  };

  /* 第一人称开镜视角：枪身后段 + 瞄具，全部程序化绘制（侧视图在开镜时读不出来） */
  /* 开镜时的第一人称持枪视角（参考 PUBG 的机瞄手感）：
     枪身从右下角伸进画面、向左上收拢到准星下方；
     机瞄 = 后照门光圈 + 前准星柱（柱尖就是准心），红点 = 镜框 + 镜片 + 中心红点。
     枪身、弹匣、握把上的手都按透视摆放，避免"一根方木对着屏幕"。 */
  Raycaster.prototype.renderAdsRig = function (scene, w, kind, s0) {
    var ctx = this.ctx, W = this.W, H = this.H;
    var cx = W / 2, cy = H / 2;
    var swayX = (w.swayX || 0) * 0.5, swayYaw = (w.swayX || 0) * 0.02;
    var bob = (w.bobY || 0) * 0.4;
    var rec = (w.recoilY || 0) * 0.34, dip = (w.reloadDip || 0) * 1.0;
    var ox = swayX, oy = bob + rec + dip;
    var s = s0;

    var topY = cy + 56 * s + oy;          // 机匣顶面（准星下方）
    var ax = cx + 2 * s + ox;             // 顶面左端（几乎贴着准星）
    var bx = cx + 152 * s + ox;           // 顶面右端
    var botL = W * 0.50 + ox * 1.2;
    var botR = W * 1.08 + ox * 1.2;
    var baseY = H + 10;

    /* --- 环境压暗 + 投影，让枪"沉"在画面右下角 --- */
    var sh = ctx.createLinearGradient(0, topY - 40 * s, 0, H);
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(0.55, 'rgba(0,0,0,.30)');
    sh.addColorStop(1, 'rgba(0,0,0,.62)');
    ctx.fillStyle = sh;
    ctx.fillRect(0, topY - 40 * s, W, H - topY + 40 * s);

    /* --- 枪身：一个从右下角伸进来、向左上收拢的楔形（只画枪的后半段） --- */
    var bodyG = ctx.createLinearGradient(0, topY, 0, H);
    bodyG.addColorStop(0, '#3a4856');
    bodyG.addColorStop(0.35, '#25303b');
    bodyG.addColorStop(1, '#0b1116');
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.moveTo(botL, baseY);
    ctx.lineTo(ax, topY + 16 * s);
    ctx.lineTo(bx, topY);
    ctx.lineTo(botR, baseY);
    ctx.closePath();
    ctx.fill();

    /* --- 顶面高光带：机匣上沿的金属反光，宽度随透视变窄 --- */
    var stripG = ctx.createLinearGradient(ax, topY, bx, topY);
    stripG.addColorStop(0, 'rgba(186,212,238,.30)');
    stripG.addColorStop(1, 'rgba(186,212,238,.10)');
    ctx.fillStyle = stripG;
    ctx.beginPath();
    ctx.moveTo(ax, topY + 16 * s);
    ctx.lineTo(bx, topY);
    ctx.lineTo(bx + 10 * s, topY + 13 * s);
    ctx.lineTo(ax + 26 * s, topY + 32 * s);
    ctx.closePath();
    ctx.fill();

    /* --- 机匣分缝 + 散热槽 --- */
    ctx.strokeStyle = 'rgba(6,10,15,.55)';
    ctx.lineWidth = Math.max(1, 1.6 * s);
    ctx.beginPath();
    ctx.moveTo(ax + 18 * s, topY + 34 * s);
    ctx.lineTo(bx - 6 * s, topY + 16 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(6,10,15,.35)';
    for (var gi = 0; gi < 3; gi++) {
      var gy = topY + (76 + gi * 56) * s;
      var kk = (gy - topY) / (baseY - topY);
      var lx = ax + (botL - ax) * kk, rx2 = bx + (botR - bx) * kk;
      ctx.beginPath();
      ctx.moveTo(lx + 34 * s, gy);
      ctx.lineTo(rx2 - 26 * s, gy - 10 * s);
      ctx.stroke();
    }

    /* --- 弹匣：从枪身下缘探出来一截（左下角） --- */
    ctx.save();
    ctx.translate(cx + 34 * s + ox, topY + 104 * s);
    ctx.rotate(0.12 + swayYaw);
    var magG = ctx.createLinearGradient(0, 0, 18 * s, 120 * s);
    magG.addColorStop(0, '#26313d');
    magG.addColorStop(1, '#080d12');
    ctx.fillStyle = magG;
    roundRect(ctx, -34 * s, 0, 50 * s, 118 * s, 8 * s);
    ctx.fill();
    ctx.restore();

    /* --- 手：只在画面最底边露出一截手套，避免"漂浮的方块" --- */
    var hx2 = cx + 96 * s + ox, hy2 = H - 26 * s;
    var gloveG = ctx.createLinearGradient(hx2 - 60 * s, hy2, hx2 + 60 * s, H);
    gloveG.addColorStop(0, '#44515f');
    gloveG.addColorStop(1, '#1b232b');
    ctx.fillStyle = gloveG;
    roundRect(ctx, hx2 - 62 * s, hy2 - 26 * s, 124 * s, 80 * s, 30 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,15,20,.5)';
    ctx.lineWidth = Math.max(1, 1.2 * s);
    for (var fi = 0; fi < 2; fi++) {
      ctx.beginPath();
      ctx.moveTo(hx2 - 44 * s, hy2 + 2 * s + fi * 16 * s);
      ctx.lineTo(hx2 + 40 * s, hy2 - 6 * s + fi * 16 * s);
      ctx.stroke();
    }

    if (kind === 'iron') {
      /* --- 机瞄：后照门光圈 + 前准星柱，柱尖就是准心 --- */
      var postW = 9 * s, postTop = cy + oy, postBase = topY + 6 * s;
      ctx.fillStyle = '#0a0f14';
      ctx.fillRect(cx - postW / 2 + ox, postTop, postW, postBase - postTop);
      ctx.fillStyle = 'rgba(232,242,252,.95)';
      ctx.fillRect(cx - postW / 2 + ox, postTop, postW, 7 * s);
      // 准星护耳
      ctx.fillStyle = '#0a0f14';
      ctx.beginPath();
      ctx.moveTo(cx - 30 * s + ox, postBase + 10 * s);
      ctx.lineTo(cx - 12 * s + ox, postBase);
      ctx.lineTo(cx - 12 * s + ox, postBase + 16 * s);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 30 * s + ox, postBase + 10 * s);
      ctx.lineTo(cx + 12 * s + ox, postBase);
      ctx.lineTo(cx + 12 * s + ox, postBase + 16 * s);
      ctx.closePath();
      ctx.fill();
      // 后照门光圈（缺口朝下，柱尖露在圈里）
      ctx.strokeStyle = 'rgba(4,8,12,.97)';
      ctx.lineWidth = 8 * s;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + 2 * s + oy, 31 * s, Math.PI * 1.12, Math.PI * 1.88, true);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,182,214,.22)';
      ctx.lineWidth = Math.max(1, 1.3 * s);
      ctx.beginPath();
      ctx.arc(cx + ox, cy + 2 * s + oy, 27 * s, Math.PI * 1.14, Math.PI * 1.86, true);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,196,90,.95)';
      ctx.beginPath();
      ctx.arc(cx + ox, cy + 3 * s + oy, 2.4 * s, 0, 6.3);
      ctx.fill();
    } else {
      /* --- 红点 / 全息：透视镜框 + 镜片 + 中心红点 --- */
      var hw = 122 * s, hh = 108 * s;
      var hx = cx - hw / 2 + ox, hy = cy - hh / 2 + oy;
      // 镜座
      ctx.fillStyle = '#121a22';
      ctx.beginPath();
      ctx.moveTo(hx + 16 * s, hy + hh);
      ctx.lineTo(hx + hw - 16 * s, hy + hh);
      ctx.lineTo(hx + hw + 12 * s, topY + 10 * s);
      ctx.lineTo(hx - 12 * s, topY + 10 * s);
      ctx.closePath();
      ctx.fill();
      // 镜框（外黑内亮）
      ctx.fillStyle = '#0a0f14';
      roundRect(ctx, hx, hy, hw, hh, 18 * s);
      ctx.fill();
      var lens = ctx.createRadialGradient(cx + ox, cy + oy, 3 * s, cx + ox, cy + oy, hw * 0.44);
      lens.addColorStop(0, 'rgba(160,214,246,.26)');
      lens.addColorStop(0.7, 'rgba(88,148,200,.12)');
      lens.addColorStop(1, 'rgba(14,22,30,.62)');
      ctx.fillStyle = lens;
      roundRect(ctx, hx + 10 * s, hy + 10 * s, hw - 20 * s, hh - 20 * s, 12 * s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,192,228,.30)';
      ctx.lineWidth = Math.max(1, 1.4 * s);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,80,60,.16)';
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, 10 * s, 0, 6.3); ctx.fill();
      ctx.fillStyle = 'rgba(255,72,52,.96)';
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, 2.6 * s, 0, 6.3); ctx.fill();
    }

    w.muzzleX = cx + ox;
    w.muzzleY = cy - 66 * s + oy;
    this._flash(w, ctx, W, H, s * 0.5);
  };

  // 枪口火焰
  Raycaster.prototype._flash = function (w, ctx, W, H, s) {
    if (!(w.flashT > 0)) return;
    var f = w.flashT, mx = w.muzzleX, my = w.muzzleY;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var rad = 110 * s * (0.6 + f);
    var g = ctx.createRadialGradient(mx, my, 0, mx, my, rad);
    g.addColorStop(0, 'rgba(255,235,180,' + (0.9 * f) + ')');
    g.addColorStop(0.35, 'rgba(255,160,40,' + (0.45 * f) + ')');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, rad, 0, 6.3);
    ctx.fill();

    // 星芒
    ctx.globalAlpha = f;
    ctx.fillStyle = '#fff3cf';
    var r = 24 * s;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a2 = i * Math.PI / 4;
      var rr2 = i % 2 === 0 ? r : r * 0.42;
      var px = mx + Math.cos(a2) * rr2;
      var py = my + Math.sin(a2) * rr2;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  /* 玩家站在技能危险区里：脚下一圈脉冲光环 + 屏幕边缘泛红 + 一行提示。
     alarm 由 raid.js 每帧算好（0 = 安全，1 = 站在正中间/快落地）。 */
  Raycaster.prototype.renderAlarm = function (scene) {
    var a = scene.alarm || 0;
    if (a <= 0.01) return;
    var cv = this.canvas, ctx = this.ctx;
    var W = cv.width, H = cv.height;
    var t = Date.now() / 1000;
    var pulse = 0.5 + 0.5 * Math.sin(t * 9);
    var k = a * (0.72 + 0.28 * pulse);

    // 边缘泛红
    var vg = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.30, W / 2, H * 0.52, Math.max(W, H) * 0.68);
    vg.addColorStop(0, 'rgba(255,70,60,0)');
    vg.addColorStop(1, 'rgba(255,58,48,' + (0.26 * k).toFixed(3) + ')');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // 脚下一圈光环（第一人称：脚在画面最下方，所以是个压扁的椭圆弧）
    var cx = W / 2, cy = H * 0.965;
    var rx = W * 0.315 + pulse * 12, ry = H * 0.118 + pulse * 4;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,92,78,' + (0.85 * k).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, 6.283);
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(255,70,58,' + (0.18 * k).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, 6.283);
    ctx.stroke();
    ctx.restore();

    // 提示文字
    ctx.save();
    ctx.globalAlpha = 0.55 + 0.45 * k;
    ctx.fillStyle = '#ff8a7a';
    ctx.font = '600 ' + Math.round(H * 0.019) + 'px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ 危险区域', W / 2, H * 0.795);
    ctx.restore();
  };

  Raycaster.prototype.renderScope = function (scene) {
    if (!scene.ads || !scene.adsOptic) return;
    var ctx = this.ctx, W = this.W, H = this.H;
    var cx = W / 2, cy = H / 2;
    var optic = scene.adsOptic;
    var kind = opticKind(optic);

    if (kind === 'tube' || kind === 'tube2') {
      var R = Math.min(W, H) * (kind === 'tube' ? 0.40 : 0.455);
      // 整屏涂黑，再挖出镜筒圆（even-odd 反向圆弧），避免留下正方形亮角
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(cx, cy, R, 0, Math.PI * 2, true);
      ctx.fillStyle = '#000';
      ctx.globalAlpha = kind === 'tube' ? 1 : 0.9;
      ctx.fill('evenodd');
      ctx.restore();

      ctx.strokeStyle = 'rgba(0,0,0,.9)';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(cx, cy, R + 5, 0, 6.3); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,220,255,.16)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, 6.3); ctx.stroke();

      ctx.strokeStyle = 'rgba(0,0,0,.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - R, cy); ctx.lineTo(cx - 18, cy);
      ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + R, cy);
      ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy - 18);
      ctx.moveTo(cx, cy + 18); ctx.lineTo(cx, cy + R);
      ctx.stroke();
      // 刻度
      ctx.strokeStyle = 'rgba(0,0,0,.7)';
      for (var i = -4; i <= 4; i++) {
        if (!i) continue;
        ctx.beginPath();
        ctx.moveTo(cx + i * 26, cy - 6); ctx.lineTo(cx + i * 26, cy + 6);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy + i * 26); ctx.lineTo(cx + 6, cy + i * 26);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,70,60,.95)';
      ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, 6.3); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(cx - R, cy - R, R * 2, 8);
    }
  };

  /* ============================================================
   * 首页三大板块插图（程序化画一张，带缓存）
   * kind: 'combat' | 'forge' | 'assemble'
   * ============================================================ */
  var zoneCache = {};
  function zoneArt(kind) {
    if (zoneCache[kind]) return zoneCache[kind];
    var W = 520, H = 320;
    var c = makeCanvas(W, H), g = c.getContext('2d');

    // 统一的地基：暗色渐变 + 细网格，让三张图看起来是一套
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d1218');
    bg.addColorStop(1, '#05080b');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(90,120,150,.07)';
    g.lineWidth = 1;
    for (var x = 0; x <= W; x += 26) {
      g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke();
    }
    for (var y = 0; y <= H; y += 26) {
      g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke();
    }

    if (kind === 'combat') {
      // 地面
      var fl = g.createLinearGradient(0, H * 0.52, 0, H);
      fl.addColorStop(0, '#1a2028');
      fl.addColorStop(1, '#080b0e');
      g.fillStyle = fl;
      g.fillRect(0, H * 0.52, W, H * 0.48);
      // 远处墙
      g.fillStyle = '#151b22';
      g.fillRect(0, H * 0.22, W, H * 0.30);
      g.fillStyle = 'rgba(255,176,46,.10)';
      g.fillRect(0, H * 0.22, W, 2);
      // 敌人剪影：由近到远排成三档，脚底落在同一条地面线上
      var types = [['brute', 0.24, 0.52], ['trooper', 0.47, 0.42], ['crawler', 0.66, 0.30]];
      types.forEach(function (t, i) {
        try {
          var art = buildEnemy(t[0]);
          var fr = art.frames[i % art.frames.length];
          var hh = H * t[2];
          var ww = hh * art.aspect;
          g.globalAlpha = 0.55 + 0.4 * (1 - i / 3);
          g.drawImage(fr, W * t[1] - ww / 2, H * 0.80 - hh, ww, hh);
          g.globalAlpha = 1;
        } catch (e) { }
      });
      // 准星
      g.strokeStyle = 'rgba(255,255,255,.8)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(W * 0.55, H * 0.40); g.lineTo(W * 0.55, H * 0.40 + 11); g.stroke();
      g.beginPath(); g.moveTo(W * 0.55 - 6, H * 0.455); g.lineTo(W * 0.55 - 15, H * 0.455); g.stroke();
      g.beginPath(); g.moveTo(W * 0.55 + 6, H * 0.455); g.lineTo(W * 0.55 + 15, H * 0.455); g.stroke();
      g.beginPath(); g.moveTo(W * 0.55, H * 0.455 + 6); g.lineTo(W * 0.55, H * 0.455 + 15); g.stroke();
      // 枪口火光 + 枪管（从右下角伸进画面）
      var mx = W * 0.80, my = H * 0.58;
      var ax0 = W * 1.08, ay0 = H * 1.10;
      var dxw = mx - ax0, dyw = my - ay0;
      var lenw = Math.sqrt(dxw * dxw + dyw * dyw), angw = Math.atan2(dyw, dxw);
      g.save();
      g.translate(ax0, ay0);
      g.rotate(angw);
      g.fillStyle = '#1c2630';
      g.fillRect(0, -16, lenw, 32);
      g.fillStyle = '#0e151c';
      g.fillRect(lenw - 40, -21, 40, 42);
      g.strokeStyle = 'rgba(160,190,220,.22)';
      g.lineWidth = 1.5;
      g.strokeRect(0, -16, lenw, 32);
      g.restore();
      var fg = g.createRadialGradient(mx, my, 1, mx, my, 44);
      fg.addColorStop(0, 'rgba(255,246,206,.95)');
      fg.addColorStop(0.32, 'rgba(255,176,46,.55)');
      fg.addColorStop(1, 'rgba(255,120,20,0)');
      g.fillStyle = fg;
      g.beginPath(); g.arc(mx, my, 44, 0, 6.3); g.fill();
      // 火光边缘的星芒
      g.strokeStyle = 'rgba(255,214,140,.75)';
      g.lineWidth = 2;
      for (var sp = 0; sp < 6; sp++) {
        var a2 = sp * Math.PI / 3 + 0.25;
        g.beginPath();
        g.moveTo(mx + Math.cos(a2) * 6, my + Math.sin(a2) * 6);
        g.lineTo(mx + Math.cos(a2) * 30, my + Math.sin(a2) * 30);
        g.stroke();
      }

    } else if (kind === 'forge') {
      // 地面
      g.fillStyle = '#0a0d11';
      g.fillRect(0, H * 0.74, W, H * 0.26);
      // 炉体
      var bx = W * 0.20, by = H * 0.20, bw = W * 0.60, bh = H * 0.62;
      var metal = g.createLinearGradient(bx, by, bx + bw, by + bh);
      metal.addColorStop(0, '#39434f');
      metal.addColorStop(0.45, '#242c36');
      metal.addColorStop(1, '#11161c');
      g.fillStyle = metal;
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = 'rgba(0,0,0,.7)';
      g.lineWidth = 3;
      g.strokeRect(bx, by, bw, bh);
      // 炉口
      var dx = W * 0.36, dy = H * 0.46, dw = W * 0.28, dh = H * 0.30;
      g.fillStyle = '#05070a';
      g.fillRect(dx - 5, dy - 5, dw + 10, dh + 10);
      var fire = g.createRadialGradient(dx + dw / 2, dy + dh * 0.62, 4, dx + dw / 2, dy + dh * 0.62, dw * 0.72);
      fire.addColorStop(0, 'rgba(255,246,214,.98)');
      fire.addColorStop(0.28, 'rgba(255,186,60,.95)');
      fire.addColorStop(0.62, 'rgba(224,90,20,.55)');
      fire.addColorStop(1, 'rgba(120,26,6,0)');
      g.fillStyle = fire;
      g.fillRect(dx, dy, dw, dh);
      // 炭块
      g.fillStyle = 'rgba(20,14,10,.9)';
      for (var i = 0; i < 9; i++) {
        var cx0 = dx + 10 + (i % 5) * (dw - 24) / 4.2 + (i > 4 ? 12 : 0);
        var cy0 = dy + dh - 22 - (i > 4 ? 14 : 0);
        g.fillRect(cx0, cy0, 14, 9);
      }
      // 火星
      for (var s = 0; s < 26; s++) {
        var sx = dx + Math.random() * dw, sy = dy + Math.random() * dh * 0.8;
        g.fillStyle = 'rgba(255,' + (150 + Math.random() * 80 | 0) + ',60,' + (0.3 + Math.random() * 0.6).toFixed(2) + ')';
        g.fillRect(sx, sy, 2, 2);
      }
      // 温度表
      g.fillStyle = '#0c1116';
      g.fillRect(bx + bw - 74, by + 20, 56, 56);
      g.strokeStyle = '#2c3743';
      g.lineWidth = 2;
      g.strokeRect(bx + bw - 74, by + 20, 56, 56);
      g.strokeStyle = '#ffb02e';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(bx + bw - 46, by + 48, 18, Math.PI * 0.78, Math.PI * 1.72);
      g.stroke();
      g.beginPath();
      g.moveTo(bx + bw - 46, by + 48);
      g.lineTo(bx + bw - 36, by + 38);
      g.stroke();
      // 烟囱 + 热气
      g.fillStyle = '#1b222a';
      g.fillRect(W * 0.46, H * 0.08, 34, H * 0.14);
      var heat = g.createLinearGradient(0, H * 0.08, 0, 0);
      heat.addColorStop(0, 'rgba(255,140,40,.22)');
      heat.addColorStop(1, 'rgba(255,140,40,0)');
      g.fillStyle = heat;
      g.fillRect(0, 0, W, H * 0.10);

    } else {
      // 组装台：图纸底 + 拆散的枪件
      g.fillStyle = 'rgba(120,160,200,.05)';
      g.fillRect(0, H * 0.10, W, H * 0.80);
      g.strokeStyle = 'rgba(120,180,220,.16)';
      g.setLineDash && g.setLineDash([6, 6]);
      g.strokeRect(W * 0.08, H * 0.12, W * 0.84, H * 0.76);
      g.setLineDash && g.setLineDash([]);
      // 一把完整的枪斜放在图纸上
      try {
        var ga = buildGunArt(DATA.gunMap.anvil, null, null, null);
        var gw = W * 0.78, gh = gw * (ga.h / ga.w);
        g.save();
        g.translate(W * 0.50, H * 0.42);
        g.rotate(-0.05);
        g.shadowColor = 'rgba(0,0,0,.6)';
        g.shadowBlur = 18;
        g.drawImage(ga.canvas, -gw / 2, -gh / 2, gw, gh);
        g.restore();
      } catch (e) { }
      // 散落的零件：弹匣、瞄具、弹簧
      g.fillStyle = '#39434f';
      g.fillRect(W * 0.13, H * 0.66, 44, 78);
      g.strokeStyle = '#0a0e13'; g.lineWidth = 2; g.strokeRect(W * 0.13, H * 0.66, 44, 78);
      g.fillStyle = 'rgba(255,176,46,.18)';
      g.fillRect(W * 0.13, H * 0.66, 44, 5);
      try {
        var rg2 = buildGunArt(DATA.gunMap.sparrow, 'prism4', null, null);
        var ow = 116, oh = ow * (rg2.h / rg2.w);
        g.drawImage(rg2.canvas, W * 0.52, H * 0.68, ow, oh);
      } catch (e) { }
      g.strokeStyle = 'rgba(120,150,180,.55)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(W * 0.74, H * 0.80);
      for (var k = 0; k < 7; k++) g.lineTo(W * 0.74 + k * 9, H * 0.80 + (k % 2 ? -7 : 7));
      g.stroke();
      // 尺寸标注线
      g.strokeStyle = 'rgba(255,176,46,.5)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(W * 0.14, H * 0.26); g.lineTo(W * 0.14, H * 0.60); g.stroke();
      g.beginPath(); g.moveTo(W * 0.10, H * 0.26); g.lineTo(W * 0.18, H * 0.26); g.stroke();
      g.beginPath(); g.moveTo(W * 0.10, H * 0.60); g.lineTo(W * 0.18, H * 0.60); g.stroke();
    }

    // 四周压暗，和卡片圆角贴合
    var vg = g.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.92);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    zoneCache[kind] = c;
    return c;
  }

  /* ============================================================
   * 护甲 / 鞋子的示意图（按槽位 + 稀有度上色，带缓存）
   * ============================================================ */
  var armorCache = {};
  function buildArmorArt(armor) {
    var key = armor.id + '|' + armor.slot + '|' + armor.tier;
    if (armorCache[key]) return armorCache[key];
    var W = 520, H = 350;
    var c = makeCanvas(W, H), g = c.getContext('2d');
    var tier = DATA.rarityColor(armor.tier) || '#9aa4ae';


    function metal(x0, y0, x1, y1) {
      var mg = g.createLinearGradient(x0, y0, x1, y1);
      mg.addColorStop(0, '#4b5764');
      mg.addColorStop(0.42, '#333d49');
      mg.addColorStop(1, '#151c24');
      return mg;
    }

    if (armor.slot === 'boots') {
      // 靴子：侧视，鞋头朝左
      g.save();
      g.translate(W * 0.50, H * 0.52);
      g.fillStyle = metal(0, -70, 0, 90);
      g.beginPath();
      g.moveTo(-120, 40);          // 鞋头
      g.lineTo(-96, 92);
      g.lineTo(110, 92);
      g.lineTo(128, 20);
      g.lineTo(60, -10);
      g.lineTo(-30, -66);          // 靴筒前缘
      g.lineTo(-62, -66);
      g.lineTo(-96, 12);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.75)';
      g.lineWidth = 3;
      g.stroke();
      // 靴筒
      g.fillStyle = metal(-40, -140, 40, -20);
      g.beginPath();
      g.moveTo(-62, -66);
      g.lineTo(-30, -66);
      g.lineTo(-18, -150);
      g.lineTo(-74, -150);
      g.closePath();
      g.fill();
      g.stroke();
      // 鞋底
      g.fillStyle = '#0e131a';
      g.fillRect(-124, 86, 258, 16);
      // 稀有度色条
      g.fillStyle = tier;
      g.globalAlpha = 0.85;
      g.fillRect(-96, 30, 214, 7);
      g.fillRect(-74, -140, 56, 6);
      g.globalAlpha = 1;
      // 搭扣
      g.strokeStyle = 'rgba(190,210,230,.35)';
      g.lineWidth = 3;
      for (var i = 0; i < 2; i++) {
        g.strokeRect(-40 + i * 34, 46, 22, 18);
      }
      g.restore();
    } else {
      // 护甲：正面胸甲
      g.save();
      g.translate(W * 0.50, H * 0.54);
      g.fillStyle = metal(-120, -110, 120, 120);
      g.beginPath();
      g.moveTo(-120, -86);         // 左肩
      g.lineTo(-58, -108);
      g.lineTo(0, -92);
      g.lineTo(58, -108);
      g.lineTo(120, -86);
      g.lineTo(96, 44);
      g.lineTo(52, 118);
      g.lineTo(0, 140);
      g.lineTo(-52, 118);
      g.lineTo(-96, 44);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.78)';
      g.lineWidth = 3;
      g.stroke();
      // 中缝与胸板
      g.strokeStyle = 'rgba(0,0,0,.45)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -92); g.lineTo(0, 138); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.05)';
      g.beginPath();
      g.moveTo(-96, -60); g.lineTo(-20, -44); g.lineTo(-20, 96); g.lineTo(-70, 60);
      g.closePath(); g.fill();
      // 稀有度色条（肩线 + 腹部）
      g.fillStyle = tier;
      g.globalAlpha = 0.9;
      g.fillRect(-104, -70, 208, 8);
      g.globalAlpha = 0.55;
      g.fillRect(-64, 96, 128, 7);
      g.globalAlpha = 1;
      // 铆钉
      g.fillStyle = 'rgba(200,220,240,.28)';
      for (var r = 0; r < 4; r++) {
        g.beginPath();
        g.arc(-84 + r * 56, -84, 3.4, 0, 6.3);
        g.fill();
      }
      g.restore();
    }

    // 暗角
    var vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    armorCache[key] = c;
    return c;
  }

  return {
    Raycaster: Raycaster,
    buildTheme: buildTheme,
    buildEnemy: buildEnemy,
    buildGunArt: buildGunArt,
    buildArmorArt: buildArmorArt,
    castDistance: castDistance,
    lineOfSight: lineOfSight,
    heightOf: heightOf,
    opticKind: opticKind,
    heightAt: heightAt,
    zoneArt: zoneArt
  };
})();
