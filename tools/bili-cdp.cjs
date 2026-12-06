#!/usr/bin/env node
/* ============================================================
   B 站发动态 · CDP 版（用你本机的 Edge，不动 Cookie 数据库）

   浏览器一直锁着 Cookies 数据库，别的程序读不了它；所以这里换一条路：
   用一个专用的浏览器配置目录开一个带调试端口的 Edge，你在那个窗口里登录一次，
   之后脚本直接在这个浏览器的页面里调用 B 站接口发文（Cookie 由浏览器自己带）。

   用法：
     node tools/bili-cdp.cjs launch          # 开窗口（专用 profile，端口 9333）
     node tools/bili-cdp.cjs status          # 检查是否已登录、当前账号是谁
     node tools/bili-cdp.cjs post --file post.txt [--yes]
     node tools/bili-cdp.cjs close           # 关掉这个窗口

   配置目录：<仓库>/.bili-profile（已 gitignore）
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const PORT = 9333;
const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find((p) => fs.existsSync(p));
const PROFILE = path.join(path.resolve(__dirname, '..'), '.bili-profile');
const EDGE_ARGS = [
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + PROFILE,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-features=msEdgeSidebarV2,msImplicitSignin',
  'about:blank'
];

function fail(msg) {
  console.error('✗ ' + msg);
  process.exit(1);
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const req = http.get(url, { timeout: 4000 }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => {
        try { resolve(JSON.parse(b)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function targets() {
  try {
    return await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  } catch (e) {
    fail('连不上调试端口 ' + PORT + '。先跑 `node tools/bili-cdp.cjs launch` 打开窗口。');
  }
}

/** 一个极简 CDP 客户端：够用就行，不引第三方库 */
class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(new Error('CDP 连接失败')));
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(method + ' 超时'));
        }
      }, 25000);
    });
  }
  async evaluate(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true
    });
    if (r && r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error((d.exception && d.exception.description) || d.text || '页面脚本报错');
    }
    return r && r.result ? r.result.value : undefined;
  }
  close() {
    try { this.ws.close(); } catch (e) { /* ignore */ }
  }
}

async function connect() {
  const list = await targets();
  const page = list.find((t) => t.type === 'page') || list[0];
  if (!page) fail('没有可用的页面目标。');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  return cdp;
}

const NAV_JS = `(async () => {
  const r = await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' });
  const j = await r.json();
  const d = j.data || {};
  return JSON.stringify({ code: j.code, isLogin: !!d.isLogin, uname: d.uname || '', mid: d.mid || 0, level: (d.level_info && d.level_info.current_level) || 0 });
})()`;

function preview(text) {
  console.log('—— 动态正文（' + text.length + ' 字）——');
  console.log(text);
  console.log('—— 预览结束 ——');
}

async function doStatus() {
  const cdp = await connect();
  try {
    const info = JSON.parse(await cdp.evaluate(NAV_JS));
    if (!info.isLogin) {
      console.log('✗ 还没登录。窗口里打开 https://passport.bilibili.com/login 扫码登录后重试。');
      return null;
    }
    console.log('✓ 已登录：' + info.uname + '（UID ' + info.mid + '，Lv' + info.level + '）');
    return info;
  } finally {
    cdp.close();
  }
}

const POST_JS = (text) => `(async () => {
  const text = ${JSON.stringify(text)};
  const m = document.cookie.match(/(?:^|;\\s*)bili_jct=([^;]+)/);
  const csrf = m ? decodeURIComponent(m[1]) : '';
  if (!csrf) throw new Error('拿不到 bili_jct（可能没登录，或第三方 Cookie 被拦）');
  const dyn_req = {
    content: { contents: [{ raw_text: text, type: 1, biz_id: '' }] },
    scene: 1,
    attach_card: null,
    upload_id: String(Date.now()) + '_' + Math.floor(1000 + Math.random() * 9000),
    meta: { app_meta: { from: 'create.dynamic.web', m_from: 'create.dynamic.web', mobi_app: 'web', lang: 'zh-Hans' } }
  };
  const body = 'dyn_req=' + encodeURIComponent(JSON.stringify(dyn_req)) + '&csrf=' + encodeURIComponent(csrf);
  const r = await fetch('https://api.bilibili.com/x/dynamic/feed/create/dyn', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: body
  });
  const j = await r.json();
  return JSON.stringify(j);
})()`;

async function doPost(file, yes) {
  const p = path.resolve(path.resolve(__dirname, '..'), file);
  if (!fs.existsSync(p)) fail('找不到文案文件：' + p);
  const text = fs.readFileSync(p, 'utf8').trim();
  if (!text) fail('文案是空的。');
  if (text.length > 2000) fail('文案 ' + text.length + ' 字，超过动态上限。');
  preview(text);
  if (!yes) {
    console.log('\n（预览模式，没有真的发。确认后加 --yes）');
    return;
  }

  const cdp = await connect();
  try {
    const info = JSON.parse(await cdp.evaluate(NAV_JS));
    if (!info.isLogin) fail('还没登录（请在这个窗口里登录 B 站后重试）。');
    console.log('……以 ' + info.uname + '（UID ' + info.mid + '）身份发送');
    // 保证在 bilibili.com 源下执行，fetch 才会带上登录 Cookie
    const href = await cdp.evaluate('location.href');
    if (!/bilibili\.com/.test(href)) {
      await cdp.send('Page.navigate', { url: 'https://t.bilibili.com/' });
      await new Promise((r) => setTimeout(r, 2500));
    }
    const raw = await cdp.evaluate(POST_JS(text));
    const j = JSON.parse(raw);
    if (j.code !== 0) fail('发布失败：code=' + j.code + ' ' + (j.message || ''));
    const id = (j.data && (j.data.dyn_id_str || j.data.dyn_id)) || '';
    console.log('✓ 发布成功，动态 ID：' + id);
    if (id) console.log('  https://t.bilibili.com/' + id);
  } finally {
    cdp.close();
  }
}

function doLaunch() {
  if (!EDGE) fail('没找到 msedge.exe。');
  if (!fs.existsSync(PROFILE)) fs.mkdirSync(PROFILE, { recursive: true });
  const child = spawn(EDGE, EDGE_ARGS, { detached: true, stdio: 'ignore' });
  child.unref();
  console.log('✓ 已启动 Edge（专用 profile：' + PROFILE + '，调试端口 ' + PORT + '）');
  console.log('  1) 在打开的窗口里登录 B 站（扫码最快）');
  console.log('  2) 然后跑：node tools/bili-cdp.cjs status');
}

function doClose() {
  httpJson('http://127.0.0.1:' + PORT + '/json/version')
    .then(() => {
      const http = require('http');
      const req = http.get('http://127.0.0.1:' + PORT + '/json/list', (res) => {
        let b = '';
        res.on('data', (d) => (b += d));
        res.on('end', async () => {
          try {
            const list = JSON.parse(b);
            const page = list.find((t) => t.type === 'page') || list[0];
            if (!page) return console.log('没有窗口可关。');
            const cdp = new Cdp(page.webSocketDebuggerUrl);
            await cdp.send('Browser.close');
            cdp.close();
            console.log('✓ 已请求关闭浏览器窗口。');
          } catch (e) {
            fail('关闭失败：' + e.message);
          }
        });
      });
      req.on('error', () => fail('连不上调试端口。'));
    })
    .catch(() => fail('连不上调试端口，浏览器可能已经关了。'));
}

(function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const yes = args.indexOf('--yes') >= 0;
  const fi = args.indexOf('--file');

  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log('用法：\n  node tools/bili-cdp.cjs launch\n  node tools/bili-cdp.cjs status\n  node tools/bili-cdp.cjs post --file post.txt [--yes]\n  node tools/bili-cdp.cjs close');
    return;
  }
  if (cmd === 'launch') return doLaunch();
  if (cmd === 'status') return doStatus().then(() => {}).catch((e) => fail(e.message));
  if (cmd === 'post') {
    if (fi < 0 || !args[fi + 1]) fail('需要 --file <文案文件>');
    return doPost(args[fi + 1], yes).catch((e) => fail(e.message));
  }
  if (cmd === 'close') return doClose();
  fail('不认识的命令：' + cmd);
})();
