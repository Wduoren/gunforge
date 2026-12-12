const fs = require('fs');
const p = 'js/raid.js';
let s = fs.readFileSync(p, 'utf8');

if (!s.includes('function dbgSpawnFew')) {
  const anchor = '  function addEnemy(type, x, y) {';
  const inject = [
    '  /* 调试：?enemies=1 时立刻在玩家前方摆几只怪（截图 / 验 3D 精灵用） */',
    '  function dbgSpawnFew() {',
    '    if (!/[?&]enemies=1/.test(location.search)) return;',
    '    var pl = st.player;',
    "    var kinds = ['crawler', 'trooper', 'rusher', 'brute', 'spitter'];",
    '    for (var i = 0; i < kinds.length; i++) {',
    '      var ang = pl.angle + (i - 2) * 0.15;',
    '      var d = 3.0 + i * 1.05;',
    '      addEnemy(kinds[i], pl.x + Math.cos(ang) * d, pl.y + Math.sin(ang) * d);',
    '    }',
    '  }',
    '',
    '',
  ].join('\n');
  if (!s.includes(anchor)) { console.error('anchor not found'); process.exit(1); }
  s = s.replace(anchor, inject + anchor);
  fs.writeFileSync(p, s);
  console.log('injected dbgSpawnFew');
} else {
  console.log('already present');
}
