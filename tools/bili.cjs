#!/usr/bin/env node
/* ============================================================
   枪匠 GUNFORGE · B 站动态小工具（零依赖，只用 Node 内置模块）

   用法：
     node tools/bili.cjs whoami                      # 检查登录态（不发文）
     node tools/bili.cjs post "文案"                 # 预览（默认不发）
     node tools/bili.cjs post "文案" --yes           # 真的发出去
     node tools/bili.cjs post --file draft.txt --yes # 从文件读取文案
     node tools/bili.cjs delete <dyn_id_str> --yes   # 删除一条动态

   凭据（放在 tools/.bili-cookie.json，已被 .gitignore 忽略）：
     { "SESSDATA": "...", "bili_jct": "...", "DedeUserID": "..." }
   也可以走环境变量：BILI_SESSDATA / BILI_JCT / BILI_UID

   注意：Cookie 等价于账号登录态，别提交、别截图、别贴聊天里。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const COOKIE_FILE = path.join(__dirname, '.bili-cookie.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function fail(msg, code) {
  console.error('✗ ' + msg);
  process.exit(code || 1);
}

function loadCreds() {
  let c = {};
  if (fs.existsSync(COOKIE_FILE)) {
    try {
      c = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf8'));
    } catch (e) {
      fail('tools/.bili-cookie.json 不是合法 JSON：' + e.message);
    }
  }
  const creds = {
    SESSDATA: c.SESSDATA || process.env.BILI_SESSDATA || '',
    bili_jct: c.bili_jct || process.env.BILI_JCT || '',
    uid: c.DedeUserID || process.env.BILI_UID || '',
    buvid3: c.buvid3 || process.env.BILI_BUVID3 || ''
  };
  if (!creds.SESSDATA || !creds.bili_jct) {
    fail(
      '缺少凭据。请把 Cookie 写进 tools/.bili-cookie.json（该文件不会被提交）：\n' +
      '  {\n' +
      '    "SESSDATA": "从浏览器 Cookie 里复制",\n' +
      '    "bili_jct": "同上",\n' +
      '    "DedeUserID": "你的 UID（数字）"\n' +
      '  }\n' +
      '或者设置环境变量 BILI_SESSDATA / BILI_JCT / BILI_UID 再运行。'
    );
  }
  return creds;
}

function cookieHeader(creds) {
  const parts = ['SESSDATA=' + creds.SESSDATA, 'bili_jct=' + creds.bili_jct];
  if (creds.uid) parts.push('DedeUserID=' + creds.uid);
  if (creds.buvid3) parts.push('buvid3=' + creds.buvid3);
  return parts.join('; ');
}

function request(method, url, body, headers) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body == null ? null : Buffer.from(String(body), 'utf8');
    const req = https.request({
      method: method,
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: Object.assign({
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Origin': 'https://t.bilibili.com',
        'Referer': 'https://t.bilibili.com/'
      }, payload ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'Content-Length': payload.length } : {}, headers || {})
    }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* 非 JSON 就原样返回 */ }
        resolve({ status: res.statusCode, json: json, text: text });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function whoami(creds) {
  const r = await request('GET', 'https://api.bilibili.com/x/web-interface/nav', null, {
    Cookie: cookieHeader(creds)
  });
  const d = r.json && r.json.data;
  if (!r.json || r.json.code !== 0) {
    fail('nav 接口返回异常：' + JSON.stringify(r.json || r.text.slice(0, 200)));
  }
  if (!d || !d.isLogin) {
    fail('Cookie 无效或已过期（isLogin=false）。重新登录 B 站再复制一次 Cookie。');
  }
  console.log('✓ 已登录：' + d.uname + '（UID ' + d.mid + '，Lv' + (d.level_info && d.level_info.current_level) + '）');
  console.log('  硬币 ' + d.money + ' · 粉丝 ' + (d.follower || 0));
  if (creds.uid && String(creds.uid) !== String(d.mid)) {
    console.log('  ⚠ 配置里的 DedeUserID(' + creds.uid + ') 与账号 UID(' + d.mid + ') 不一致，发文可能失败。');
  }
  return d;
}

function buildDynReq(text, uid) {
  const stamp = Date.now();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return {
    content: {
      contents: [{ raw_text: text, type: 1, biz_id: '' }]
    },
    scene: 1,
    attach_card: null,
    upload_id: String(uid || '0') + '_' + stamp + '_' + rand,
    meta: {
      app_meta: {
        from: 'create.dynamic.web',
        m_from: 'create.dynamic.web',
        mobi_app: 'web',
        lang: 'zh-Hans'
      }
    }
  };
}

async function post(creds, text, yes) {
  const body = String(text || '').trim();
  if (!body) fail('动态文案是空的。');
  if (body.length > 2000) fail('文案太长（' + body.length + ' 字），B 站动态上限约 2000 字。');

  const dynReq = buildDynReq(body, creds.uid);
  const form = 'dyn_req=' + encodeURIComponent(JSON.stringify(dynReq)) + '&csrf=' + encodeURIComponent(creds.bili_jct);

  console.log('—— 即将发布 ——');
  console.log(body);
  console.log('—— 共 ' + body.length + ' 字 ——');

  if (!yes) {
    console.log('\n（预览模式，没有真的发。确认无误后加 --yes 再跑一次）');
    return null;
  }

  const r = await request('POST', 'https://api.bilibili.com/x/dynamic/feed/create/dyn', form, {
    Cookie: cookieHeader(creds)
  });
  const j = r.json;
  if (!j) fail('返回不是 JSON（HTTP ' + r.status + '）：' + r.text.slice(0, 300));
  if (j.code !== 0) {
    fail('发布失败：code=' + j.code + ' ' + (j.message || '') + '\n完整返回：' + JSON.stringify(j).slice(0, 500));
  }
  const dynId = (j.data && (j.data.dyn_id_str || j.data.dyn_id)) || '';
  console.log('✓ 发布成功，动态 ID：' + dynId);
  if (dynId) console.log('  https://t.bilibili.com/' + dynId);
  return dynId;
}

async function removeDyn(creds, dynId, yes) {
  if (!dynId) fail('要删除的动态 ID 是空的。');
  if (!yes) {
    console.log('（预览模式）将删除动态 ' + dynId + '，加 --yes 才真的删。');
    return;
  }
  const form = 'dyn_id_str=' + encodeURIComponent(dynId) + '&csrf=' + encodeURIComponent(creds.bili_jct);
  const r = await request('POST', 'https://api.bilibili.com/x/dynamic/feed/operate/remove', form, {
    Cookie: cookieHeader(creds)
  });
  if (!r.json || r.json.code !== 0) {
    fail('删除失败：' + JSON.stringify(r.json || r.text.slice(0, 300)));
  }
  console.log('✓ 已删除动态 ' + dynId);
}

function argText(args) {
  const i = args.indexOf('--file');
  if (i >= 0 && args[i + 1]) {
    const p = path.resolve(ROOT, args[i + 1]);
    if (!fs.existsSync(p)) fail('找不到文件：' + p);
    return fs.readFileSync(p, 'utf8');
  }
  return args.filter((a) => !a.startsWith('--'))[0] || '';
}

(async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const yes = args.indexOf('--yes') >= 0;

  if (!cmd || cmd === '-h' || cmd === '--help') {
    console.log('用法：\n  node tools/bili.cjs whoami\n  node tools/bili.cjs post "文案" [--yes]\n  node tools/bili.cjs post --file post.txt [--yes]\n  node tools/bili.cjs delete <dyn_id_str> [--yes]');
    return;
  }

  const creds = loadCreds();
  if (cmd === 'whoami') {
    await whoami(creds);
    return;
  }
  if (cmd === 'post') {
    await whoami(creds);                 // 先确认登录态，避免白发
    await post(creds, argText(args), yes);
    return;
  }
  if (cmd === 'delete') {
    await removeDyn(creds, args[1], yes);
    return;
  }
  fail('不认识的命令：' + cmd);
})().catch((e) => fail('出错：' + (e && e.message ? e.message : e)));
