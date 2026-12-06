#!/usr/bin/env node
/* 打开登录页 → 等你扫码 → 自动检测登录 → 直接在这个浏览器里把动态发出去。
   全程 Cookie 不出浏览器，不落地。

   用法：
     node tools/bili-auto.cjs --file post.txt [--wait 300] [--yes]
       --wait   最多等多少秒（默认 300）
       --yes    真的发；不加就只检测登录、不发文
*/
'use strict';

const fs = require('fs');
const path = require('path');

const PORT = 9333;
const ROOT = path.resolve(__dirname, '..');

function arg(n, dflt) {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : dflt;
}
const YES = process.argv.indexOf('--yes') >= 0;
const WAIT = parseInt(arg('--wait', '300'), 10);
const FILE = arg('--file', 'post.txt');

function log(m) {
  const t = new Date().toTimeString().slice(0, 8);
  console.log('[' + t + '] ' + m);
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const req = http.get(url, { timeout: 4000 }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', () => rej(new Error('CDP 连接失败')));
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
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
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(method + ' 超时')); }
      }, 20000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'page error');
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

const NAV = `(async () => {
  try {
    const r = await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' });
    const j = await r.json();
    const d = j.data || {};
    return JSON.stringify({ ok: j.code === 0, isLogin: !!d.isLogin, uname: d.uname || '', mid: d.mid || 0 });
  } catch (e) { return JSON.stringify({ ok: false, isLogin: false, err: String(e) }); }
})()`;

const POST = (text) => `(async () => {
  const text = ${JSON.stringify(text)};
  const m = document.cookie.match(/(?:^|;\\s*)bili_jct=([^;]+)/);
  const csrf = m ? decodeURIComponent(m[1]) : '';
  if (!csrf) return JSON.stringify({ code: -999, message: '页面里拿不到 bili_jct（Cookie 被拦或没登录）' });
  const dyn_req = {
    content: { contents: [{ raw_text: text, type: 1, biz_id: '' }] },
    scene: 1,
    attach_card: null,
    upload_id: String(Date.now()) + '_' + Math.floor(1000 + Math.random() * 9000),
    meta: { app_meta: { from: 'create.dynamic.web', m_from: 'create.dynamic.web', mobi_app: 'web', lang: 'zh-Hans' } }
  };
  // 新版接口：csrf 放在 query，正文是 application/json 的 { dyn_req }
  const url = 'https://api.bilibili.com/x/dynamic/feed/create/dyn?platform=web&csrf=' + encodeURIComponent(csrf);
  const r = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ dyn_req: dyn_req })
  });
  let j;
  try { j = await r.json(); } catch (e) { return JSON.stringify({ code: -998, message: 'HTTP ' + r.status + ' 返回非 JSON' }); }
  return JSON.stringify(j);
})()`;

async function main() {
  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page') || list[0];
  if (!page) throw new Error('没有可用页面');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;

  try {
    await cdp.send('Page.enable');
    await cdp.send('Page.bringToFront');
    const href = await cdp.eval('location.href');
    if (!/bilibili\.com/.test(String(href))) {
      log('打开 B 站首页（没登录会弹出登录框）…');
      await cdp.send('Page.navigate', { url: 'https://www.bilibili.com/' });
      await new Promise((r) => setTimeout(r, 3500));
    }

    let info = JSON.parse(await cdp.eval(NAV));
    if (!info.isLogin) {
      log('还没登录。请在这个 Edge 窗口里扫码登录（窗口已置前），最多等 ' + WAIT + ' 秒…');
      const t0 = Date.now();
      while (!info.isLogin && (Date.now() - t0) / 1000 < WAIT) {
        await new Promise((r) => setTimeout(r, 3000));
        try { info = JSON.parse(await cdp.eval(NAV)); } catch (e) { /* 登录跳转中，忽略 */ }
        if ((Date.now() - t0) % 30000 < 3000) log('仍在等待登录…' + Math.round((Date.now() - t0) / 1000) + 's');
      }
    }
    if (!info.isLogin) {
      log('✗ 超时仍未登录，放弃（没有发任何东西）。');
      process.exitCode = 2;
      return;
    }
    log('✓ 已登录：' + info.uname + '（UID ' + info.mid + '）');

    if (!YES) {
      log('（只检测登录，没发文。加 --yes 才会发）');
      return;
    }

    const p = path.resolve(ROOT, FILE);
    if (!fs.existsSync(p)) throw new Error('找不到文案文件：' + p);
    const text = fs.readFileSync(p, 'utf8').trim();
    if (!text) throw new Error('文案是空的');
    log('准备发布，正文 ' + text.length + ' 字');

    // 确保页面在 bilibili.com 域下执行 fetch
    const href2 = await cdp.eval('location.href');
    if (!/bilibili\.com/.test(String(href2))) {
      await cdp.send('Page.navigate', { url: 'https://t.bilibili.com/' });
      await new Promise((r) => setTimeout(r, 3000));
    }

    const raw = await cdp.eval(POST(text));
    let j; try { j = JSON.parse(raw); } catch (e) { throw new Error('返回不是 JSON：' + String(raw).slice(0, 200)); }
    if (j.code !== 0) {
      log('✗ 发布失败：code=' + j.code + ' ' + (j.message || ''));
      process.exitCode = 3;
      return;
    }
    const id = (j.data && (j.data.dyn_id_str || j.data.dyn_id)) || '';
    log('✓ 发布成功！动态 ID：' + id);
    log('  https://t.bilibili.com/' + id);
    console.log('DYN_ID=' + id);
  } finally {
    cdp.close();
  }
}

main().catch((e) => {
  console.error('✗ ' + (e && e.message ? e.message : e));
  process.exit(1);
});
