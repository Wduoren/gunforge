#!/usr/bin/env node
/* 已经在调试窗口登录过之后，直接发一条动态（不等登录）。
   用法：node tools/bili-post.cjs --file post.txt [--yes]
*/
'use strict';

const fs = require('fs');
const path = require('path');
const PORT = 9333;
const ROOT = path.resolve(__dirname, '..');

function arg(n, d) { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; }
const YES = process.argv.indexOf('--yes') >= 0;
const FILE = arg('--file', 'post.txt');

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const req = http.get(url, { timeout: 5000 }, (res) => {
      let b = ''; res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

class Cdp {
  constructor(ws) {
    this.ws = new WebSocket(ws); this.id = 0; this.p = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', () => rej(new Error('CDP 连接失败')));
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && this.p.has(m.id)) {
        const q = this.p.get(m.id); this.p.delete(m.id);
        if (m.error) q.reject(new Error(m.error.message)); else q.resolve(m.result);
      }
    });
  }
  async send(method, params) {
    await this.ready; const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.p.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.p.has(id)) { this.p.delete(id); reject(new Error(method + ' 超时')); } }, 25000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r && r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

const NAV = `(async () => {
  const r = await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' });
  const j = await r.json(); const d = j.data || {};
  return JSON.stringify({ isLogin: !!d.isLogin, uname: d.uname || '', mid: d.mid || 0 });
})()`;

const POST = (text) => `(async () => {
  const text = ${JSON.stringify(text)};
  const m = document.cookie.match(/(?:^|;\\s*)bili_jct=([^;]+)/);
  const csrf = m ? decodeURIComponent(m[1]) : '';
  if (!csrf) return JSON.stringify({ code: -999, message: '拿不到 bili_jct' });
  const dyn_req = {
    content: { contents: [{ raw_text: text, type: 1, biz_id: '' }] },
    scene: 1,
    attach_card: null,
    upload_id: String(Date.now()) + '_' + Math.floor(1000 + Math.random() * 9000),
    meta: { app_meta: { from: 'create.dynamic.web', m_from: 'create.dynamic.web', mobi_app: 'web', lang: 'zh-Hans' } }
  };
  const url = 'https://api.bilibili.com/x/dynamic/feed/create/dyn?platform=web&csrf=' + encodeURIComponent(csrf);
  const r = await fetch(url, {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ dyn_req: dyn_req })
  });
  let j; try { j = await r.json(); } catch (e) { return JSON.stringify({ code: -998, message: 'HTTP ' + r.status + ' 非 JSON' }); }
  return JSON.stringify(j);
})()`;

(async () => {
  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有页面目标');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  try {
    await cdp.send('Page.enable');
    let info = JSON.parse(await cdp.eval(NAV));
    if (!info.isLogin) {
      await cdp.send('Page.navigate', { url: 'https://www.bilibili.com/' });
      await new Promise((r) => setTimeout(r, 3000));
      info = JSON.parse(await cdp.eval(NAV));
    }
    if (!info.isLogin) throw new Error('还没登录（窗口里扫码登录后再跑）');
    console.log('✓ 已登录：' + info.uname + '（UID ' + info.mid + '）');

    const p = path.resolve(ROOT, FILE);
    const text = fs.readFileSync(p, 'utf8').trim();
    if (!text) throw new Error('文案是空的');
    console.log('—— 正文（' + text.length + ' 字）——');
    console.log(text);
    console.log('—— 正文结束 ——');
    if (!YES) { console.log('（预览模式，没发。加 --yes 才发）'); return; }

    const raw = await cdp.eval(POST(text));
    const j = JSON.parse(raw);
    if (j.code !== 0) {
      console.error('✗ 发布失败：code=' + j.code + ' ' + (j.message || '') + '  ' + JSON.stringify(j).slice(0, 300));
      process.exitCode = 3;
      return;
    }
    const id = (j.data && (j.data.dyn_id_str || j.data.dyn_id)) || '';
    console.log('✓ 发布成功！动态 ID：' + id);
    console.log('  https://t.bilibili.com/' + id);
    console.log('DYN_ID=' + id);
  } finally {
    cdp.close();
  }
})().catch((e) => { console.error('✗ ' + (e && e.message ? e.message : e)); process.exit(1); });
