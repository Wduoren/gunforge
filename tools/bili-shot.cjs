#!/usr/bin/env node
/* 把调试窗口导航到 B 站登录页，截图存盘（方便在对话里直接看二维码）。
   用法：node tools/bili-shot.cjs [输出 png 路径]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const PORT = 9333;
const OUT = process.argv[2] || path.join(path.resolve(__dirname, '..', '.shots', 'bili-qr.png'));

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const req = http.get(url, { timeout: 5000 }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

class Cdp {
  constructor(ws) {
    this.ws = new WebSocket(ws);
    this.id = 0;
    this.p = new Map();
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
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.p.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.p.has(id)) { this.p.delete(id); reject(new Error(method + ' 超时')); } }, 20000);
    });
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

(async () => {
  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有页面');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  try {
    await cdp.send('Page.enable');
    await cdp.send('Page.bringToFront');
    await cdp.send('Page.navigate', { url: 'https://passport.bilibili.com/login' });
    await new Promise((r) => setTimeout(r, 4500));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, Buffer.from(data, 'base64'));
    console.log('✓ 已导航到登录页并截图：' + OUT + '（' + Math.round(fs.statSync(OUT).size / 1024) + ' KB）');
  } finally {
    cdp.close();
  }
})().catch((e) => {
  console.error('✗ ' + (e && e.message ? e.message : e));
  process.exit(1);
});
