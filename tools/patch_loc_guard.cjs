const fs = require('fs');
for (const p of ['js/engine3d.js', 'js/raid.js']) {
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.split("if (/[?&]dbg3d=1/.test(location.search)) {").join("if (/[?&]dbg3d=1/.test((typeof location !== 'undefined' && location.search) || '')) {");
  s = s.split("if (/[?&]glonly=1/.test(location.search)) {").join("if (/[?&]glonly=1/.test((typeof location !== 'undefined' && location.search) || '')) {");
  if (s !== before) { fs.writeFileSync(p, s); console.log('patched ' + p); }
}
