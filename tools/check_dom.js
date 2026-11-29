/* 静态检查：js 里用到的 DOM id / 类名是否都存在于 index.html
 *   node tools/check_dom.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const ids = new Set();
let m;
const reId = /\bid="([^"]+)"/g;
while ((m = reId.exec(html))) ids.add(m[1]);

const classes = new Set();
const reCls = /\bclass="([^"]+)"/g;
while ((m = reCls.exec(html))) m[1].split(/\s+/).forEach(c => c && classes.add(c));

// 脚本里动态生成的类名（如 toast 上的类）不需要在 html 中
const jsFiles = ['js/ui.js', 'js/raid.js', 'js/main.js', 'js/engine.js'];
// 这些 id / class 是脚本自己 innerHTML 生成的，html 里没有是正常的
const dynamic = new Set(['rsBack', 'rsRetry', 'rdResume', 'rdQuit', 'modal-mask', 'modal',
  'fTemp', 'fFill', 'fCoal',
  'p-sec', 'p-sec-title', 'code-msg', 'code-row']);
let missing = 0;

jsFiles.forEach(f => {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  const usedIds = new Set();
  let r = /\$\('([A-Za-z0-9_-]+)'\)|getElementById\('([A-Za-z0-9_-]+)'\)/g;
  while ((m = r.exec(src))) {
    const id = m[1] || m[2];
    if (dynamic.has(id)) continue;
    if (!ids.has(id)) { console.log('  ✗ ' + f + ' 引用了不存在的 id: ' + id); missing++; }
    usedIds.add(id);
  }
  // document.querySelector('.cls') / querySelector('tag.cls')
  let r2 = /querySelector\('\.([A-Za-z0-9_-]+)'\)/g;
  while ((m = r2.exec(src))) {
    const c = m[1];
    if (dynamic.has(c)) continue;
    if (!classes.has(c)) { console.log('  ✗ ' + f + ' 引用了不存在的 class: .' + c); missing++; }
  }
});

// 脚本顺序检查
const order = ['js/data.js', 'js/logic.js', 'js/audio.js', 'js/engine.js', 'js/raid.js', 'js/ui.js', 'js/main.js'];
let last = -1;
order.forEach(f => {
  const i = html.indexOf(f);
  if (i < 0) { console.log('  ✗ index.html 没有引入 ' + f); missing++; return; }
  if (i < last) { console.log('  ✗ index.html 脚本顺序错误: ' + f); missing++; }
  last = i;
});

// 脚本文件都存在
order.forEach(f => { if (!fs.existsSync(path.join(root, f))) { console.log('  ✗ 缺少文件 ' + f); missing++; } });

// css 也存在
if (!fs.existsSync(path.join(root, 'style.css'))) { console.log('  ✗ 缺少 style.css'); missing++; }

console.log(missing ? '\n检查失败 ' + missing + ' 项' : 'DOM 引用 / 脚本顺序检查通过');
process.exit(missing ? 1 : 0);
