/* ============================================================
 * headless 截图：用 Edge --headless 抓游戏画面，用来肉眼检查渲染
 *   node tools/shot.js "file:///.../index.html?auto=d1" out.png [宽 高]
 * ============================================================ */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const cands = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const edge = cands.find(p => fs.existsSync(p));

const url = process.argv[2];
const out = path.resolve(process.argv[3] || 'shot.png');
const w = process.argv[4] || '1600';
const h = process.argv[5] || '900';
const budget = process.argv[6] || '6000';

if (!url) { console.error('用法: node tools/shot.js <url> <out.png> [w] [h] [虚拟时间ms]'); process.exit(2); }
if (!edge) { console.error('找不到 Edge'); process.exit(2); }

fs.mkdirSync(path.dirname(out), { recursive: true });
try { fs.unlinkSync(out); } catch (e) { }

execFileSync(edge, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--virtual-time-budget=' + budget,
  '--window-size=' + w + ',' + h,
  '--screenshot=' + out,
  url
], { stdio: 'ignore', timeout: 90000 });

if (fs.existsSync(out)) console.log('ok ' + out + ' (' + fs.statSync(out).size + ' bytes)');
else { console.error('截图失败'); process.exit(1); }
