/* 扫描 X.prototype.foo = function 形式的方法，统计使用次数 */
const fs = require('fs');
const files = ['js/engine.js', 'js/engine3d.js', 'js/ui.js', 'js/raid.js', 'js/logic.js'];
const src = {};
for (const f of files) src[f] = fs.readFileSync(f, 'utf8');
const all = Object.values(src).join('\n');

const re = /([A-Za-z_$][\w$]*)\.prototype\.([A-Za-z_$][\w$]*)\s*=\s*function/g;
const found = [];
for (const f of files) {
  let m;
  const r = new RegExp(re.source, 'g');
  while ((m = r.exec(src[f]))) found.push([m[1] + '.' + m[2], m[2], f]);
}
console.log('=== prototype 方法使用次数（<=1 视为死代码）===');
for (const [full, name, f] of found) {
  const cnt = (all.match(new RegExp('\\.' + name + '\\b', 'g')) || []).length;
  if (cnt <= 1) console.log('  DEAD  ' + full.padEnd(34) + ' [' + f + ']');
}
console.log('总数 ' + found.length + ' 个 prototype 方法');
