const fs = require('fs');

// 1) 调试刷怪铺开一点
let r = fs.readFileSync('js/raid.js', 'utf8');
r = r.replace("      var ang = pl.angle + (i - 2) * 0.15;", "      var ang = pl.angle + (i - 2) * 0.22;");
r = r.replace("      var d = 3.0 + i * 1.05;", "      var d = 4.6 + i * 1.35;");
fs.writeFileSync('js/raid.js', r);

// 2) 光照回调 + 精灵轻微压暗，避免"贴纸感"
let s = fs.readFileSync('js/engine3d.js', 'utf8');
s = s.replace('this.hemi.intensity = scene.ads ? 1.3 : 1.45;', 'this.hemi.intensity = scene.ads ? 1.15 : 1.28;');
if (!s.includes('0xd4dae1')) {
  s = s.replace(
    "        node = new T.Sprite(this.enemyMat(sprite, e.frame || 0, e.flash > 0.5));",
    "        node = new T.Sprite(this.enemyMat(sprite, e.frame || 0, e.flash > 0.5));\n        node.material.color = new T.Color(0xd4dae1);"
  );
}
fs.writeFileSync('js/engine3d.js', s);
console.log('ok');
