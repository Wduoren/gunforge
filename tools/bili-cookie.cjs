#!/usr/bin/env node
/* 从本机浏览器（Edge / Chrome / 任意 Chromium 内核）读取 B 站登录 Cookie。
   只做三件事：找库 → 解 DPAPI 密钥 → AES-256-GCM 解出 SESSDATA/bili_jct/DedeUserID。
   结果写到 tools/.bili-cookie.json（已 gitignore），控制台只打印掩码。

   用法：
     node tools/bili-cookie.cjs                 # 默认扫 Edge
     node tools/bili-cookie.cjs --browser edge|chrome|<自定义 User Data 路径>
     node tools/bili-cookie.cjs --show          # 顺便打印 Cookie 名称与长度
*/
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const OUT = path.join(__dirname, '.bili-cookie.json');

const BROWSERS = {
  edge: path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'User Data'),
  chrome: path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data'),
  brave: path.join(process.env.LOCALAPPDATA || '', 'BraveSoftware', 'Brave-Browser', 'User Data')
};

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

/** 用共享读方式把被占用的文件拷出来（Chromium 会一直锁着 Cookies） */
function copyShared(src, dst) {
  const ps = [
    '$s = New-Object System.IO.FileStream($env:SRC, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)',
    '$d = New-Object System.IO.FileStream($env:DST, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)',
    '$s.CopyTo($d); $d.Close(); $s.Close()'
  ].join('; ');
  execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
    stdio: 'pipe',
    env: Object.assign({}, process.env, { SRC: src, DST: dst })
  });
}

/** DPAPI 解开 Local State 里的密钥（只有当前 Windows 用户能解） */
function dpapiUnprotect(b64) {
  const tmpIn = path.join(process.env.TEMP || '.', 'bili_k.bin');
  const tmpOut = path.join(process.env.TEMP || '.', 'bili_k.txt');
  fs.writeFileSync(tmpIn, Buffer.from(b64, 'base64'));
  const ps = [
    'Add-Type -AssemblyName System.Security',
    '$bytes = [System.IO.File]::ReadAllBytes($env:SRC)',
    '$r = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[System.IO.File]::WriteAllText($env:DST, [System.Convert]::ToBase64String($r))'
  ].join('; ');
  execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
    stdio: 'pipe',
    env: Object.assign({}, process.env, { SRC: tmpIn, DST: tmpOut })
  });
  const key = Buffer.from(fs.readFileSync(tmpOut, 'utf8').trim(), 'base64');
  try { fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut); } catch (e) { /* ignore */ }
  return key;
}

function decryptValue(buf, key) {
  if (!buf || buf.length < 15) return '';
  const prefix = buf.slice(0, 3).toString('latin1');
  if (prefix !== 'v10' && prefix !== 'v11') return buf.toString('utf8'); // 老版本是明文
  const nonce = buf.slice(3, 15);
  const tag = buf.slice(buf.length - 16);
  const data = buf.slice(15, buf.length - 16);
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch (e) {
    return '';
  }
}

function mask(v) {
  if (!v) return '(空)';
  if (v.length <= 8) return v[0] + '***';
  return v.slice(0, 3) + '***' + v.slice(-3) + ' (' + v.length + ' 字符)';
}

function main() {
  const which = arg('--browser') || 'edge';
  const base = BROWSERS[which] || which;
  const profile = arg('--profile') || 'Default';
  const cookieDb = path.join(base, profile, 'Network', 'Cookies');
  const localState = path.join(base, 'Local State');

  if (!fs.existsSync(cookieDb)) {
    console.error('✗ 找不到 Cookie 数据库：' + cookieDb);
    console.error('  可用 --browser <自定义 User Data 路径> 指定，或用 --profile 指定配置目录（如 "Profile 1"）。');
    process.exit(1);
  }
  if (!fs.existsSync(localState)) {
    console.error('✗ 找不到 Local State：' + localState);
    process.exit(1);
  }

  const tmpDb = path.join(process.env.TEMP || '.', 'bili_cookies_copy.db');
  copyShared(cookieDb, tmpDb);

  const state = JSON.parse(fs.readFileSync(localState, 'utf8'));
  const encKeyB64 = state.os_crypt && state.os_crypt.encrypted_key;
  if (!encKeyB64) {
    console.error('✗ Local State 里没有 os_crypt.encrypted_key，可能没有开启 Cookie 加密。');
    process.exit(1);
  }
  const rawKey = Buffer.from(encKeyB64, 'base64');
  const key = dpapiUnprotect(rawKey.slice(5).toString('base64')); // 去掉 "DPAPI" 前缀

  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(tmpDb, { readOnly: true });
  const rows = db.prepare(
    "SELECT host_key, name, value, encrypted_value FROM cookies WHERE host_key LIKE '%bilibili.com' AND name IN ('SESSDATA','bili_jct','DedeUserID','buvid3')"
  ).all();
  db.close();

  const got = {};
  for (const r of rows) {
    const v = r.value && String(r.value).length ? String(r.value) : decryptValue(r.encrypted_value, key);
    if (!v) continue;
    // 同一个名字可能有多个域，取最长（.bilibili.com 与 www.bilibili.com 都有）
    if (!got[r.name] || v.length > got[r.name].value.length) got[r.name] = { value: v, host: r.host_key };
  }

  if (!got.SESSDATA || !got.bili_jct) {
    console.error('✗ 在这个浏览器里没找到 B 站登录 Cookie（SESSDATA / bili_jct）。');
    console.error('  要么没登录，要么用的是别的浏览器。可以试 --browser chrome 或 --browser "<User Data 路径>"。');
    process.exit(1);
  }

  const out = {
    SESSDATA: got.SESSDATA.value,
    bili_jct: got.bili_jct.value,
    DedeUserID: got.DedeUserID ? got.DedeUserID.value : '',
    buvid3: got.buvid3 ? got.buvid3.value : ''
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8');

  console.log('✓ 已读取 ' + which + ' (' + profile + ') 的 B 站登录态');
  console.log('  SESSDATA  ' + mask(out.SESSDATA));
  console.log('  bili_jct  ' + mask(out.bili_jct));
  console.log('  DedeUserID ' + (out.DedeUserID || '(没取到)'));
  console.log('  已写入 ' + OUT + '（gitignore 已忽略，不会提交）');
}

main();
