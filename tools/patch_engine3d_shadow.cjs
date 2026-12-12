const fs = require('fs');
const p = 'js/engine3d.js';
let s = fs.readFileSync(p, 'utf8');
const before = s;

if (!s.includes('this.shadowTex')) {
  const a = '    this.texCache = {};';
  if (!s.includes(a)) { console.error('no texCache'); process.exit(1); }
  s = s.replace(a, `    this.texCache = {};
    this.shadowTex = this._makeShadowTex();`);
}

if (!s.includes('_makeShadowTex')) {
  const a2 = '  Scene3D.prototype.resize = function () {';
  if (!s.includes(a2)) { console.error('no resize'); process.exit(1); }
  s = s.replace(a2, `  /* 脚下的一团阴影：让精灵站得住 */
  Scene3D.prototype._makeShadowTex = function () {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,.60)');
    grd.addColorStop(0.55, 'rgba(0,0,0,.28)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

` + a2);
}

if (!s.includes('__shadow')) {
  const a3 = '      if (e.dead) node.position.y = (e.z || 0) + hgt * 0.5;';
  if (!s.includes(a3)) { console.error('no dead anchor'); process.exit(1); }
  s = s.replace(a3, `${a3}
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
      }`);
}

s = s.replace('0xdfe9ff, 0x2a3138, 1.15', '0xdfe9ff, 0x39424c, 1.45');
s = s.replace('0xffe3b0, 1.35', '0xffe3b0, 1.55');
s = s.replace("this.hemi.intensity = scene.ads ? 1.05 : 1.15;", "this.hemi.intensity = scene.ads ? 1.3 : 1.45;");

fs.writeFileSync(p, s);
console.log(before === s ? 'no changes' : 'patched');
