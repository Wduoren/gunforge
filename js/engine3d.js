/**
 * GUNFORGE 真 3D 渲染器（three.js 内联版）
 * ------------------------------------------------------------------
 * 只负责「世界」：地板、墙体、敌人、技能预警、敌方弹丸。
 * 枪械 / 瞄具 / 危险区警示 / 暗角仍然由 engine.js 的 renderOverlay() 画在 2D 层上，
 * 这样之前调好的机瞄画面、后坐动画、散弹火焰都原样保留。
 *
 * 界面与 raid.js 完全兼容：只要 render(scene) / resize() 两个方法。
 */
(function (global) {
  'use strict';

  var WALL_H = 1.5;

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* 墙面贴图：底色 + 砖缝 + 噪点，用来替代原来 64px 的程序化贴图 */
  function wallTexture(color) {
    var S = 128;
    var c = makeCanvas(S, S), g = c.getContext('2d');
    g.fillStyle = color || '#2a2f38';
    g.fillRect(0, 0, S, S);
    var img = g.getImageData(0, 0, S, S), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * 26;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,.34)';
    g.lineWidth = 2;
    for (var y = 0; y < S; y += 32) {
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(S, y + 0.5); g.stroke();
    }
    for (var row = 0; row < 4; row++) {
      var off = (row % 2) * 32;
      for (var x = off; x < S + 32; x += 64) {
        g.beginPath(); g.moveTo(x + 0.5, row * 32); g.lineTo(x + 0.5, row * 32 + 32); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(255,255,255,.05)';
    g.lineWidth = 1;
    for (var y2 = 1; y2 < S; y2 += 32) {
      g.beginPath(); g.moveTo(0, y2 + 0.5); g.lineTo(S, y2 + 0.5); g.stroke();
    }
    return c;
  }

  /* 地板贴图：金属板 + 网格缝 + 噪点 + 油污 */
  function floorTexture(color) {
    var S = 256;
    var c = makeCanvas(S, S), g = c.getContext('2d');
    g.fillStyle = color || '#14171c';
    g.fillRect(0, 0, S, S);
    var img = g.getImageData(0, 0, S, S), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * 18;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    for (var k = 0; k < 26; k++) {
      var rx = Math.random() * S, ry = Math.random() * S, rr = 4 + Math.random() * 22;
      var rg = g.createRadialGradient(rx, ry, 0, rx, ry, rr);
      rg.addColorStop(0, 'rgba(0,0,0,.22)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(rx, ry, rr, 0, 6.3); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.05)';
    g.lineWidth = 2;
    for (var p = 0; p <= S; p += 64) {
      g.beginPath(); g.moveTo(p + 0.5, 0); g.lineTo(p + 0.5, S); g.stroke();
      g.beginPath(); g.moveTo(0, p + 0.5); g.lineTo(S, p + 0.5); g.stroke();
    }
    return c;
  }

  function circleTexture(color) {
    var S = 64;
    var c = makeCanvas(S, S), g = c.getContext('2d');
    var rg = g.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.35, color || '#b6ff6a');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, S, S);
    return c;
  }

  function Scene3D(canvas) {
    var T = global.THREE;
    this.T = T;
    this.W = 0; this.H = 0;
    this.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 1.6));
    this.renderer.shadowMap.enabled = false;

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(78, 1, 0.05, 240);
    this.camera.rotation.order = 'YXZ';

    this.hemi = new T.HemisphereLight(0xdfe9ff, 0x39424c, 1.45);
    this.scene.add(this.hemi);
    this.sun = new T.DirectionalLight(0xffe3b0, 1.55);
    this.sun.position.set(-0.6, 1.4, -0.35);
    this.scene.add(this.sun);
    this.rim = new T.DirectionalLight(0x6fa8ff, 0.5);
    this.rim.position.set(0.8, 0.6, 0.9);
    this.scene.add(this.rim);

    this.levelGroup = new T.Group();
    this.scene.add(this.levelGroup);
    this.mapRef = null;

    this.wallGeo = new T.BoxGeometry(1, WALL_H, 1);
    this.floorGeo = new T.PlaneGeometry(1, 1);

    this.texCache = {};
    this.shadowTex = this._makeShadowTex();
    this.enemyPool = {};
    this.telegraphPool = [];
    this.shotPool = [];
  }

  Scene3D.prototype.resize = function () {
    var W = Math.max(2, Math.floor(this.renderer.domElement.clientWidth || 1280));
    var H = Math.max(2, Math.floor(this.renderer.domElement.clientHeight || 720));
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  };

  /* 主题色 / 贴图缓存 */
  Scene3D.prototype.wallMat = function (theme) {
    var key = 'w:' + theme.wall;
    if (!this.texCache[key]) {
      var tex = new this.T.CanvasTexture(wallTexture(theme.wall));
      tex.colorSpace = this.T.SRGBColorSpace;
      tex.wrapS = tex.wrapT = this.T.RepeatWrapping;
      this.texCache[key] = new this.T.MeshLambertMaterial({ map: tex });
    }
    return this.texCache[key];
  };

  Scene3D.prototype.floorMat = function (theme) {
    var key = 'f:' + theme.floor;
    if (!this.texCache[key]) {
      var tex = new this.T.CanvasTexture(floorTexture(theme.floor));
      tex.colorSpace = this.T.SRGBColorSpace;
      tex.wrapS = tex.wrapT = this.T.RepeatWrapping;
      this.texCache[key] = new this.T.MeshLambertMaterial({ map: tex });
    }
    return this.texCache[key];
  };

  /* 按地图重建墙与地板（地图对象变了才重建） */
  Scene3D.prototype.buildLevel = function (scene) {
    var T = this.T;
    while (this.levelGroup.children.length) this.levelGroup.remove(this.levelGroup.children[0]);
    var map = scene.map, mw = scene.mapW, mh = scene.mapH;
    var theme = scene.theme || {};
    var wallMat = this.wallMat(theme);
    var floorMat = this.floorMat(theme);

    // 地板（整块，贴图按格重复）
    var floor = new T.Mesh(this.floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.scale.set(mw, mh, 1);
    floor.position.set(mw / 2, 0, mh / 2);
    if (floorMat.map) floorMat.map.repeat.set(mw / 2, mh / 2);
    this.levelGroup.add(floor);

    // 天花板（深色，避免抬头看到天空）
    var ceil = new T.Mesh(this.floorGeo, new T.MeshBasicMaterial({ color: 0x070a0d }));
    ceil.rotation.x = Math.PI / 2;
    ceil.scale.set(mw, mh, 1);
    ceil.position.set(mw / 2, WALL_H, mh / 2);
    this.levelGroup.add(ceil);

    // 墙格
    for (var y = 0; y < mh; y++) {
      for (var x = 0; x < mw; x++) {
        if (!map[y * mw + x]) continue;
        var box = new T.Mesh(this.wallGeo, wallMat);
        box.position.set(x + 0.5, WALL_H / 2, y + 0.5);
        this.levelGroup.add(box);
      }
    }
    this.mapRef = map;

    var fogCol = new T.Color(theme.fog || '#0b0e12');
    if (this.scene.fog) this.scene.fog.color.copy(fogCol);
    else this.scene.fog = new T.FogExp2(fogCol, 0.055);
    this.scene.background = fogCol.clone().multiplyScalar(0.55);
    this.floorMatRef = floorMat;
  };

  /* 敌人精灵：按 type+frame 复用材质 */
  Scene3D.prototype.enemyMat = function (sprite, frame, flash) {
    var i = frame % sprite.frames.length;
    var key = (sprite.__key || 'e') + '|' + i + '|' + (flash ? 1 : 0);
    if (!this.texCache[key]) {
      var src = flash && sprite.flash && sprite.flash[i] ? sprite.flash[i] : sprite.frames[i];
      var tex = new this.T.CanvasTexture(src);
      tex.colorSpace = this.T.SRGBColorSpace;
      tex.magFilter = this.T.LinearFilter;
      this.texCache[key] = new this.T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    }
    return this.texCache[key];
  };

  Scene3D.prototype.render = function (scene) {
    try { return this._render(scene); } catch (err) {
      if (!this._errShown) {
        this._errShown = true;
        var tip = document.getElementById('hudTip');
        if (tip) tip.textContent = '3D ERR: ' + (err && err.message ? err.message : err);
        if (window.console) console.error(err);
      }
    }
  };

  Scene3D.prototype._render = function (scene) {
    var T = this.T;
    this.resize();
    var p = scene.player;
    var theme = scene.theme;
    if (!theme || !theme.wall) {
      theme = { wall: '#2a2f38', floor: '#14171c', fog: '#0b0e12', accent: '#ffb02e' };
      scene.theme = theme;
    }
    if (this.mapRef !== scene.map) this.buildLevel(scene);

    // 相机：网格 y 轴 → 世界 z 轴
    var eyeZ = (p.z || 0) + (p.eye || 0.52);
    this.camera.position.set(p.x, eyeZ, p.y);
    this.camera.rotation.y = -(p.angle + Math.PI / 2);
    this.camera.rotation.x = (p.pitch || 0) * 0.9;
    this.camera.rotation.z = 0;
    var fov = scene.fov || 78;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.hemi.intensity = scene.ads ? 1.15 : 1.28;

    /* ---- 敌人 ---- */
    var live = {};
    var list = scene.enemies || [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var sprite = e.sprite;
      if (!sprite) continue;
      var id = e.uid || ('tmp' + i);
      live[id] = 1;
      var node = this.enemyPool[id];
      if (!node) {
        node = new T.Sprite(this.enemyMat(sprite, e.frame || 0, e.flash > 0.5));
        node.material.color = new T.Color(0xd4dae1);
        this.enemyPool[id] = node;
        this.scene.add(node);
      }
      if (node.userData.matKey !== undefined) { /* noop */ }
      var frame = (e.frame || 0) % sprite.frames.length;
      var flashOn = (e.flash || 0) > 0.5;
      var mat = this.enemyMat(sprite, frame, flashOn);
      if (node.material !== mat) node.material = mat;
      var hgt = e.height || 1.3;
      var wid = hgt * (sprite.aspect || 0.75);
      node.position.set(e.x, (e.z || 0) + hgt * 0.5, e.y);
      node.scale.set(wid, hgt, 1);
      var fade = e.fade === undefined ? 1 : e.fade;
      node.material.opacity = fade <= 0 ? 0 : fade;
      node.visible = fade > 0.03;
      // 死亡下沉：height 已在逻辑里缩，脚底高度也跟着降
      if (e.dead) node.position.y = (e.z || 0) + hgt * 0.5;
      // 影子
      if (!e.__shadow) {
        var shMat = new T.SpriteMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.5 });
        var sh = new T.Sprite(shMat);
        sh.scale.set(Math.max(0.55, wid * 1.05), Math.max(0.32, wid * 0.45), 1);
        sh.position.set(e.x, (e.z || 0) + 0.02, e.y);
        this.scene.add(sh);
        e.__shadow = sh;
      } else {
        e.__shadow.position.set(e.x, (e.z || 0) + 0.02, e.y);
        e.__shadow.material.opacity = 0.5 * fade;
        e.__shadow.visible = fade > 0.03;
      }
    }
    for (var k in this.enemyPool) {
      if (!live[k]) { this.scene.remove(this.enemyPool[k]); delete this.enemyPool[k]; }
    }

    /* ---- 技能预警：贴地圆环 ---- */
    var tg = scene.telegraphs || [];
    var used = 0;
    for (var t = 0; t < tg.length; t++) {
      var g = tg[t];
      var prog = Math.min(1, (g.t || 0) / (g.dur || 1));
      var mesh = this.telegraphPool[used];
      if (!mesh) {
        var geo = new T.CircleGeometry(1, 40);
        var mat2 = new T.MeshBasicMaterial({
          color: new T.Color(g.kind === 'control' ? 0x9a9aff : 0xff6a3c),
          transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide
        });
        mesh = new T.Mesh(geo, mat2);
        mesh.rotation.x = -Math.PI / 2;
        this.telegraphPool.push(mesh);
        this.scene.add(mesh);
      }
      mesh.visible = true;
      mesh.material.color.set(g.kind === 'control' ? 0x9a9aff : 0xff6a3c);
      mesh.material.opacity = 0.14 + prog * 0.3;
      mesh.position.set(g.x, 0.03, g.y);
      mesh.scale.set(g.r || 2, g.r || 2, 1);
      used++;
    }
    for (var u = used; u < this.telegraphPool.length; u++) this.telegraphPool[u].visible = false;

    /* ---- 敌方投射物 ---- */
    var shots = scene.shots || [];
    var su = 0;
    for (var s = 0; s < shots.length; s++) {
      var sh = shots[s];
      var t2 = Math.min(1, (sh.t || 0) / (sh.dur || 1));
      var px = sh.x0 + (sh.x1 - sh.x0) * t2;
      var py = sh.y0 + (sh.y1 - sh.y0) * t2;
      var sz = sh.size || 1;
      var sp = this.shotPool[su];
      if (!sp) {
        var stex = new T.CanvasTexture(circleTexture(sh.color || '#b6ff6a'));
        stex.colorSpace = T.SRGBColorSpace;
        sp = new T.Sprite(new T.SpriteMaterial({ map: stex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
        this.shotPool.push(sp);
        this.scene.add(sp);
      }
      sp.visible = true;
      sp.position.set(px, (sh.h || 1) + Math.sin(t2 * Math.PI) * 0.45, py);
      var sc = 0.5 * sz;
      sp.scale.set(sc, sc, 1);
      su++;
    }
    for (var su2 = su; su2 < this.shotPool.length; su2++) this.shotPool[su2].visible = false;

    this.renderer.render(this.scene, this.camera);

    if (/[?&]dbg3d=1/.test((typeof location !== 'undefined' && location.search) || '')) {
      if (/[?&]glonly=1/.test((typeof location !== 'undefined' && location.search) || '')) {
        var cv2 = document.getElementById('raidCanvas');
        if (cv2) cv2.style.display = 'none';
      }
      var dbg = document.getElementById('dbg3d');
      if (!dbg) {
        dbg = document.createElement('div');
        dbg.id = 'dbg3d';
        dbg.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;color:#7ef;font:12px/1.5 Consolas,monospace;background:rgba(0,0,0,.55);padding:6px 8px;border-radius:4px;white-space:pre';
        document.body.appendChild(dbg);
      }
      dbg.textContent = 'W' + this.W + ' H' + this.H +
        ' | cam ' + this.camera.position.x.toFixed(1) + ',' + this.camera.position.y.toFixed(1) + ',' + this.camera.position.z.toFixed(1) +
        ' | yaw ' + this.camera.rotation.y.toFixed(2) + ' pitch ' + this.camera.rotation.x.toFixed(2) +
        ' | calls ' + this.renderer.info.render.calls +
        ' tri ' + this.renderer.info.render.triangles +
        ' | lv ' + this.levelGroup.children.length + (function () {
          try {
            var c2 = document.getElementById('raidCanvas');
            var g2 = c2.getContext('2d');
            var px = g2.getImageData(40, 40, 1, 1).data;
            var px2 = g2.getImageData(750, 450, 1, 1).data;
            return ' | ov(40,40)=' + px.join(',') + ' ov(mid)=' + px2.join(',') +
              ' css=' + c2.clientWidth + 'x' + c2.clientHeight + ' bmp=' + c2.width + 'x' + c2.height;
          } catch (e) { return ' | ov err ' + e.message; }
        })();
    }
  };

  global.Scene3D = Scene3D;
})(window);
