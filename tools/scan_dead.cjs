/* 扫描：声明了但只出现一次的顶层函数 / 变量（疑似死代码） */
const fs = require('fs');
const path = require('path');

const files = [
  'js/data.js', 'js/logic.js', 'js/audio.js', 'js/engine.js',
  'js/engine3d.js', 'js/raid.js', 'js/ui.js', 'js/main.js',
];
const src = {};
for (const f of files) src[f] = fs.readFileSync(f, 'utf8');
const all = Object.values(src).join('\n');

const decls = new Map(); // name -> [file]
const reFn = /(?:^|\n)\s*function\s+([A-Za-z_$][\w$]*)\s*\(/g;
const reVarFn = /(?:^|\n)\s*(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*function\b/g;
for (const f of files) {
  let m;
  reFn.lastIndex = 0;
  while ((m = reFn.exec(src[f]))) {
    if (!decls.has(m[1])) decls.set(m[1], new Set());
    decls.get(m[1]).add(f);
  }
  reVarFn.lastIndex = 0;
  while ((m = reVarFn.exec(src[f]))) {
    if (!decls.has(m[1])) decls.set(m[1], new Set());
    decls.get(m[1]).add(f);
  }
}

const dead = [];
for (const [name, s] of decls) {
  const re = new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\b', 'g');
  const hits = (all.match(re) || []).length;
  if (hits <= 1) dead.push([name, [...s].join(',')]);
}
dead.sort();
console.log('=== 疑似死函数（仅声明处出现 ' + dead.length + ' 个）===');
for (const [n, f] of dead) console.log('  ' + n + '  [' + f + ']');

/* console.log / debugger / TODO 残留 */
const junk = [];
for (const f of files) {
  src[f].split('\n').forEach((line, i) => {
    if (/console\.(log|debug)\s*\(/.test(line) || /\bdebugger\b/.test(line) || /\/\/\s*TODO/.test(line)) {
      junk.push(f + ':' + (i + 1) + '  ' + line.trim().slice(0, 100));
    }
  });
}
console.log('\n=== console.log / debugger / TODO（' + junk.length + '）===');
junk.forEach(j => console.log('  ' + j));
