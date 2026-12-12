/**
 * 在「已打开」的 B 站投稿页上做具体操作（不启动浏览器，靠已有的 9333 调试端口）。
 * 前提：先用 tools/bili-upload.cjs --dry 把视频传完、停在稿件信息页。
 *
 * 用法：
 *   node tools/bili-form.cjs dump
 *   node tools/bili-form.cjs shot name
 *   node tools/bili-form.cjs cover           选系统推荐的第二张封面
 *   node tools/bili-form.cjs title "标题"
 *   node tools/bili-form.cjs desc "简介"
 *   node tools/bili-form.cjs tag "独立游戏,游戏开发"
 *   node tools/bili-form.cjs pick "分区" "游戏"   （点开某个下拉，再点选项）
 *   node tools/bili-form.cjs pub
 */
const fs = require('fs');
const path = require('path');

const PORT = 9333;
const SHOTS = 'E:/fat fish/AIGAME/dist/promo';

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = require('http').get(url, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(4000, () => req.destroy(new Error('timeout')));
  });
}

class Cdp {
  constructor(wsUrl) {
    this.id = 0; this.pending = new Map();
    this.ws = new WebSocket(wsUrl);
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', () => rej(new Error('ws error')));
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result);
      }
    });
  }
  send(method, params) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => reject(new Error('CDP 超时 ' + method)), 30000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) { } }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cmd = process.argv[2] || 'dump';
  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page' && /member\.bilibili/.test(t.url)) ||
    list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有会员中心页面');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');

  const arg = (i) => process.argv[i] || '';

  if (cmd === 'dump') {
    const out = await cdp.eval(`(function(){
      var r=[];
      document.querySelectorAll('input,textarea,[contenteditable=true]').forEach(function(el){
        r.push('FIELD ' + el.tagName.toLowerCase() + ' type=' + (el.type||'') + ' ph="' + (el.placeholder||el.getAttribute('data-placeholder')||'') + '" cls="' + String(el.className||'').slice(0,50) + '" val="' + String(el.value||el.innerText||'').slice(0,30) + '"');
      });
      document.querySelectorAll('button').forEach(function(b){
        var t=(b.innerText||'').trim(); if(t) r.push('BTN "' + t.slice(0,18) + '" cls=' + String(b.className||'').slice(0,40));
      });
      r.push('--- 可见文本片段 ---');
      r.push(((document.body.innerText||'').replace(/\\s+/g,' ')).slice(0,1200));
      return r.join('\\n');
    })()`);
    console.log(out);
  } else if (cmd === 'click') {
    // 用真实鼠标事件点某个选择器（Vue 组件只认真实事件）
    const sel = arg(3);
    const rect = await cdp.eval(`(function(){
      var e = document.querySelector(${JSON.stringify(sel)});
      if(!e) return null;
      var r = e.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height };
    })()`);
    if (!rect) { console.log('no-element: ' + sel); }
    else {
      console.log('click ' + sel + ' @ ' + Math.round(rect.x) + ',' + Math.round(rect.y));
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await sleep(900);
    }
  } else if (cmd === 'jsf') {
    const file = path.resolve(process.argv[3] || '');
    const expr = fs.readFileSync(file, 'utf8');
    const v = await cdp.eval(expr);
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else if (cmd === 'js') {
    const expr = process.argv.slice(3).join(' ');
    const v = await cdp.eval(expr);
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else if (cmd === 'text') {
    console.log(((await cdp.eval('document.body.innerText')) || '').replace(/\s+/g, ' ').slice(0, 1500));
  } else if (cmd === 'shot') {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const f = path.join(SHOTS, (arg(3) || 'form') + '.png');
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    console.log('ok ' + f);
  } else if (cmd === 'cover') {
    const r = await cdp.eval(`(function(){
      var imgs = Array.prototype.slice.call(document.querySelectorAll('img'));
      var cand = imgs.filter(function(i){ return i.width >= 100 && i.height >= 56; });
      var picked = cand[cand.length > 1 ? 1 : 0];
      if (!picked) return 'no-cover-img';
      picked.click();
      var p = picked.parentElement; if (p) p.click();
      return 'clicked ' + picked.src.slice(-40);
    })()`);
    console.log(r);
    await sleep(1500);
  } else if (cmd === 'title') {
    const r = await cdp.eval(`(function(v){
      var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
      var t = ins.find(function(i){ return /标题/.test(i.placeholder||''); }) || ins[0];
      if (!t) return 'no-title';
      var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      d.set.call(t, v);
      t.dispatchEvent(new Event('input',{bubbles:true}));
      t.dispatchEvent(new Event('change',{bubbles:true}));
      t.dispatchEvent(new Event('blur',{bubbles:true}));
      return 'title=' + t.value;
    })(${JSON.stringify(arg(3))})`);
    console.log(r);
  } else if (cmd === 'desc') {
    const r = await cdp.eval(`(function(v){
      var ed = document.querySelector('div.ql-editor') ||
               document.querySelector('[contenteditable=true]') ||
               document.querySelector('textarea');
      if (!ed) return 'no-editor';
      ed.focus();
      if (ed.tagName === 'TEXTAREA') {
        var d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
        d.set.call(ed, v);
      } else {
        ed.innerHTML = '';
        ed.innerText = v;
      }
      ed.dispatchEvent(new Event('input',{bubbles:true}));
      ed.dispatchEvent(new Event('change',{bubbles:true}));
      return 'desc len=' + v.length + ' tag=' + ed.tagName;
    })(${JSON.stringify(arg(3))})`);
    console.log(r);
  } else if (cmd === 'tag') {
    const r = await cdp.eval(`(function(v){
      var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
      var t = ins.find(function(i){ return /标签/.test(i.placeholder||''); });
      if (!t) return 'no-tag-input';
      var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      var first = v.split(/[,，]/)[0];
      t.focus();
      d.set.call(t, first);
      t.dispatchEvent(new Event('input',{bubbles:true}));
      t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
      t.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
      return 'tag tried: ' + first;
    })(${JSON.stringify(arg(3))})`);
    console.log(r);
    await sleep(800);
  } else if (cmd === 'pick') {
    // 点开含 label 文字的下拉，再点含 option 文字的选项
    const label = arg(3), option = arg(4);
    const r1 = await cdp.eval(`(function(l){
      var nodes = Array.prototype.slice.call(document.querySelectorAll('div,span,a,button'));
      var hit = nodes.find(function(n){ var t=(n.innerText||'').trim(); return t===l || t.indexOf(l)===0; });
      if(!hit) return 'no-label';
      (hit.closest('button')||hit).click();
      return 'opened:' + (hit.innerText||'').trim().slice(0,20);
    })(${JSON.stringify(label)})`);
    console.log(r1);
    await sleep(1200);
    const r2 = await cdp.eval(`(function(o){
      var nodes = Array.prototype.slice.call(document.querySelectorAll('div,span,li,a'));
      var hit = nodes.filter(function(n){ return (n.innerText||'').trim() === o; });
      if(!hit.length) return 'no-option';
      hit[hit.length-1].click();
      return 'picked:' + o;
    })(${JSON.stringify(option)})`);
    console.log(r2);
    await sleep(1000);
  } else if (cmd === 'pub') {
    const r = await cdp.eval(`(function(){
      var els = Array.prototype.slice.call(document.querySelectorAll('button,div,span,a'));
      var hit = els.find(function(b){ var t=(b.innerText||'').trim(); return t==='立即投稿'; }) ||
                els.find(function(b){ var t=(b.innerText||'').trim(); return t==='发布'; });
      if(!hit) return 'no-pub-button';
      hit.click(); return 'clicked';
    })()`);
    console.log(r);
    await sleep(6000);
    console.log(((await cdp.eval('document.body.innerText')) || '').replace(/\s+/g, ' ').slice(0, 400));
  } else {
    throw new Error('未知命令 ' + cmd);
  }
  cdp.close();
}

main().catch((e) => { console.error('✗ ' + (e && e.message ? e.message : e)); process.exit(1); });
