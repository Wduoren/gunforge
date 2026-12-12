const fs = require('fs');
const p = 'js/raid.js';
let s = fs.readFileSync(p, 'utf8');

if (s.includes('dbgSpawnFew();')) {
  console.log('hook already present');
  process.exit(0);
}

const anchor = '    lastT = performance.now();';
if (!s.includes(anchor)) { console.error('anchor not found'); process.exit(1); }
s = s.replace(anchor, '    dbgSpawnFew();\n' + anchor);
fs.writeFileSync(p, s);
console.log('hook added');
