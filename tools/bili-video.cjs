/**
 * B 站视频投稿：用 CDP 驱动已登录的调试窗口完成「打开投稿页 → 选文件 → 等待上传 → 填标题简介 → 发布」。
 * 前置：node tools/bili-cdp.cjs launch（并已扫码登录）
 *
 * 用法：
 *   node tools/bili-video.cjs open                 打开投稿页并截图（看账号能不能投稿）
 *   node tools/bili-video.cjs shot out.png         截当前页面
 *   node tools/bili-video.cjs pick <mp4 路径>      选择视频文件（开始上传）
 *   node tools/bili-video.cjs wait [秒]            等上传/转码结束，打印页面状态
 *   node tools/bili-video.cjs fill <json>          用 JSON 填：title / desc / tag
 *   node tools/bili-video.cjs publish              点发布
 *   node tools/bili-video.cjs dump                 打印页面上的表单结构（调试用）
 */
const fs = require('fs');
const path = require('path');

const PORT = 9333;
const UPLOAD_URL = 'https://member.bilibili.com/platform/upload/video/frame';

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }

function httpJson(url) {
  return new Promise((resolve, reject) => {
    require('http').get(url, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class Cdp {
  constructor(wsUrl) {
    this.msgId = 0;
    this.pending = new Map();
    this.ws = new WebSocket(wsUrl);
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', (e) => rej(e));
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result);
      }
    });
  }
  send(method, params) {
    const id = ++this.msgId;
    this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => reject(new Error('CDP 超时：' + method)), 60000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) { } }
}

async function connect() {
  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page');
  if (!page) fail('调试窗口里没有页面。');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  return cdp;
}

async function shot(cdp, out) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
  console.log('ok ' + out);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cmd = process.argv[2] || 'open';
  const cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');

  if (cmd === 'open') {
    await cdp.send('Page.navigate', { url: UPLOAD_URL });
    await sleep(6000);
    console.log(await cdp.eval('document.title + " | " + location.href'));
    await shot(cdp, path.resolve('E:/fat fish/AIGAME/dist/promo/upload-open.png'));
  } else if (cmd === 'shot') {
    await shot(cdp, path.resolve(process.argv[3] || 'E:/fat fish/AIGAME/dist/promo/upload.png'));
  } else if (cmd === 'pick') {
    const file = path.resolve(process.argv[3] || '');
    if (!fs.existsSync(file)) fail('文件不存在：' + file);
    const doc = await cdp.send('DOM.getDocument', { depth: -1 });
    const found = await cdp.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
    if (!found.nodeIds || !found.nodeIds.length) fail('页面上没找到 input[type=file]');
    await cdp.send('DOM.setFileInputFiles', { nodeId: found.nodeIds[0], files: [file] });
    console.log('✓ 已选择文件到第 1 个 file input：' + file);
    await sleep(4000);
    console.log(await cdp.eval('document.body.innerText.slice(0,400)'));
  } else if (cmd === 'wait') {
    const secs = parseInt(process.argv[3] || '180', 10);
    const t0 = Date.now();
    let last = '';
    while (Date.now() - t0 < secs * 1000) {
      const s = await cdp.eval("(document.body.innerText||'').replace(/\\s+/g,' ').slice(0,600)");
      if (s !== last) { console.log('[' + Math.round((Date.now() - t0) / 1000) + 's] ' + s.slice(0, 300)); last = s; }
      if (/发布|投稿成功|完成上传|上传完成/.test(s) && /简介|标题|标签/.test(s)) {
        console.log('✓ 页面看起来已经就绪（有标题/简介/标签表单）');
        break;
      }
      await sleep(5000);
    }
  } else if (cmd === 'fill') {
    const cfg = JSON.parse(process.argv[3] || '{}');
    const js = `(function(cfg){
      var out = [];
      function setVal(el, v) {
        if (!el) return false;
        var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        var setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, v);
        el.dispatchEvent(new Event('input', {bubbles:true}));
        el.dispatchEvent(new Event('change', {bubbles:true}));
        return true;
      }
      var inputs = Array.prototype.slice.call(document.querySelectorAll('input.input-val, input[placeholder]'));
      if (cfg.title) { var t = inputs.find(function(i){return /标题/.test(i.placeholder||'')}) || inputs[0]; if (setVal(t, cfg.title)) out.push('title'); }
      var tas = Array.prototype.slice.call(document.querySelectorAll('textarea'));
      if (cfg.desc && tas[0]) { if (setVal(tas[0], cfg.desc)) out.push('desc'); }
      var tagIn = document.querySelector('input[placeholder*="标签"], input.tag-input');
      if (cfg.tag && tagIn) {
        tagIn.focus();
        tagIn.value = cfg.tag.split(/[,，]/)[0];
        tagIn.dispatchEvent(new Event('input', {bubbles:true}));
        tagIn.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', code:'Enter', keyCode:13, bubbles:true}));
        out.push('tag1');
      }
      return out.join(',');
    })(${JSON.stringify(cfg)})`;
    console.log('填了：' + (await cdp.eval(js)));
  } else if (cmd === 'dump') {
    const shape = await cdp.eval(`(function(){
      var r = [];
      document.querySelectorAll('input,textarea,[contenteditable=true],button').forEach(function(el){
        var txt = (el.innerText||'').trim().slice(0,20);
        if (el.tagName === 'BUTTON' || el.getAttribute('contenteditable') === 'true' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
          r.push(el.tagName + (el.type ? '['+el.type+']' : '') + ' ph="' + (el.placeholder||'') + '" cls="' + (el.className||'').toString().slice(0,40) + '" txt="' + txt + '"');
      });
      return r.slice(0,80).join('\\n');
    })()`);
    console.log(shape);
  } else if (cmd === 'publish') {
    const r = await cdp.eval(`(function(){
      var btns = Array.prototype.slice.call(document.querySelectorAll('button,span,div'));
      var hit = btns.find(function(b){ return (b.innerText||'').trim() === '立即投稿' || (b.innerText||'').trim() === '发布'; });
      if (!hit) return '没找到发布按钮';
      hit.click();
      return 'clicked:' + (hit.innerText||'').trim();
    })()`);
    console.log(r);
    await sleep(6000);
    console.log(await cdp.eval('location.href'));
  } else {
    fail('未知命令：' + cmd);
  }
  cdp.close();
}

main().catch((e) => fail(e && e.message ? e.message : String(e)));
