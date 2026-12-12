/* 统计 DATA.* 与 GameLogic.* 的使用次数，找出没人用的表/函数 */
const fs = require('fs');
const files = ['js/data.js', 'js/logic.js', 'js/audio.js', 'js/engine.js', 'js/engine3d.js', 'js/raid.js', 'js/ui.js', 'js/main.js'];
const src = {};
for (const f of files) src[f] = fs.readFileSync(f, 'utf8');
const all = Object.values(src).join('\n');

function count(name) {
  const re = new RegExp('\\b' + name.replace(/[.$]/g, m => '\\' + m) + '\\b', 'g');
  return (all.match(re) || []).length;
}

const dataKeys = [...src['js/data.js'].matchAll(/^DATA\.([A-Za-z_$][\w$]*)\s*=/gm)].map(m => m[1]);
console.log('=== DATA 表使用次数 ===');
const unusedData = [];
for (const k of dataKeys) {
  const c = count('DATA.' + k);
  if (c <= 1) unusedData.push(k);
  console.log('  ' + (k + '').padEnd(20) + c);
}
console.log('  未被引用: ' + (unusedData.join(', ') || '（无）'));

const logicKeys = [...src['js/logic.js'].matchAll(/^\s{2}([A-Za-z_$][\w$]*)\s*[:=]/gm)].map(m => m[1]);
console.log('\n=== logic 导出/内部名（只列使用 <=1 的）===');
for (const k of [...new Set(logicKeys)]) {
  const c = count(k);
  if (c <= 1) console.log('  ' + k + '  ' + c);
}
