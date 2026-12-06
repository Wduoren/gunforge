#!/usr/bin/env node
/* 从 CEF 类客户端（如哔哩哔哩直播姬）里取 B 站 Cookie。
   和 Edge 不一样，这类客户端的 Cookies 库没有被独占，能直接读；
   加密方式通常是「整块 DPAPI」或 v10(AES-GCM + Local State 密钥)，两种都试。

   用法：
     node tools/bili-cookie-cef.cjs                       # 默认读直播姬
     node tools/bili-cookie-cef.cjs --db "<Cookies 路径>"
*/
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { execFileSync } = require('child_process');

const OUT = path.join(__dirname, '.bili-cookie.json');
const DEFAULT_DB = path.join(process.env.LOCALAPPDATA || '', 'bililive', 'User Data', 'Browser Cache 3770', 'Network', 'Cookies');

function arg(n) {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : null;
}

function dpapiUnprotect(buf) {
  const src = path.join(os.tmpdir(), 'bili_inc.bin');
  const dst = path.join(os.tmpdir(), 'bili_out.txt');
  fs.writeFileSync(src, buf);
  const ps = [
    'Add-Type -AssemblyName System.Security',
    '$b = [System.IO.File]::ReadAllBytes($env:SRC)',
    '$r = [System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[System.IO.File]::WriteAllText($env:DST, [System.Convert]::ToBase64String($r))'
  ].join('; ');
  try {
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      stdio: 'pipe',
      env: Object.assign({}, process.env, { SRC: src, DST: dst })
    });
    const out = Buffer.from(fs.readFileSync(dst, 'utf8').trim(), 'base64');
    return out;
  } catch (e) {
    return null;
  } finally {
    try { fs.unlinkSync(src); } catch (e) { /* ignore */ }
    try { fs.unlinkSync(dst); } catch (e) { /* ignore */ }
  }
}

function aesGcm(buf, key) {
  if (buf.length < 15) return null;
  const nonce = buf.slice(3, 15);
  const tag = buf.slice(buf.length - 16);
  const data = buf.slice(15, buf.length - 16);
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]);
  } catch (e) {
    return null;
  }
}

function decode(v, key) {
  if (!v || !v.length) return '';
  const p3 = v.slice(0, 3).toString('latin1');
  if (p3 === 'v10' || p3 === 'v11') {
    if (key) {
      const r = aesGcm(v, key);
      if (r) return r.toString('utf8');
    }
    // 有些客户端 v10 后面还是整块 DPAPI
    const d2 = dpapiUnprotect(v.slice(3));
    if (d2) return d2.toString('utf8');
    return '';
  }
  const d = dpapiUnprotect(v);
  if (d) return d.toString('utf8');
  return v.toString('utf8'); // 老版本明文
}

function mask(s) {
  if (!s) return '(空)';
  return s.length <= 10 ? s.slice(0, 2) + '***' : s.slice(0, 3) + '***' + s.slice(-3) + ' (' + s.length + ')';
}

const dbPath = arg('--db') || DEFAULT_DB;
if (!fs.existsSync(dbPath)) {
  console.error('✗ 找不到 Cookie 库：' + dbPath);
  process.exit(1);
}

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(dbPath, { readOnly: true });
const rows = db.prepare(
  "SELECT host_key, name, value, encrypted_value FROM cookies WHERE host_key LIKE '%bilibili.com' AND name IN ('SESSDATA','bili_jct','DedeUserID','buvid3')"
).all();
db.close();

const got = {};
for (const r of rows) {
  let v = '';
  if (r.value && String(r.value).length) v = String(r.value);
  else v = decode(Buffer.from(r.encrypted_value), null);
  if (!v) continue;
  if (!got[r.name] || v.length > got[r.name].length) got[r.name] = v;
}

if (!got.SESSDATA || !got.bili_jct) {
  console.error('✗ 没解出 SESSDATA / bili_jct（可能加密方式不同，或这个客户端没登录 B 站）。');
  process.exit(1);
}

fs.writeFileSync(OUT, JSON.stringify({
  SESSDATA: got.SESSDATA,
  bili_jct: got.bili_jct,
  DedeUserID: got.DedeUserID || '',
  buvid3: got.buvid3 || ''
}, null, 2), 'utf8');

console.log('✓ 取到 B 站登录态（来源：' + path.basename(path.dirname(path.dirname(dbPath))) + '）');
console.log('  SESSDATA   ' + mask(got.SESSDATA));
console.log('  bili_jct   ' + mask(got.bili_jct));
console.log('  DedeUserID ' + (got.DedeUserID || '(空)'));
console.log('  已写入 ' + OUT + '（gitignore 已忽略）');
