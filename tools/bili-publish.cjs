/**
 * 一次性把视频投到 B 站（必须一个进程跑完：调试窗口在父进程退出后会消失）。
 *
 *   node tools/bili-publish.cjs --file "E:/.../xxx.mp4" --title "标题" --desc "简介" --tag "a,b" --dry
 *
 * 不带 --dry 才会点「立即投稿」。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const REPO = 'E:/fat fish/AIGAME/gunforge';
const SHOTS = 'E:/fat fish/AIGAME/dist/promo';
const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
];
const EDIT =
  'https://member.bilibili.com/platform/upload/video/frame?from=bing&navhide=1&bili_only=0';

const argv = process.argv.slice(2);
function flag(n) { return argv.includes(n); }
function val(n, d) { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; }

const OPT = {
  file: val('--file', ''),
  title: val('--title', ''),
  desc: val('--desc', ''),
  tag: val('--tag', ''),
  dry: flag('--dry')
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
function log(m) {
  const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(5);
  console.log('[' + s + 's] ' + m);
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('timeout')));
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
      setTimeout(() => reject(new Error('CDP timeout ' + method)), 40000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r && r.result ? r.result.value : undefined;
  }
  async clickAt(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(60);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    const f = path.join(SHOTS, name + '.png');
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    log('  · 截图 ' + name + '.png');
  }
  close() { try { this.ws.close(); } catch (e) { } }
}

function launchEdge(port) {
  const exe = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('找不到 Edge');
  const args = [
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + path.join(REPO, '.bili-profile'),
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1500,1000',
    EDIT
  ];
  log('启动 Edge');
  const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
  child.unref();
  return child;
}

async function waitPort(port, sec) {
  for (let i = 0; i < sec * 4; i++) {
    try { await httpJson('http://127.0.0.1:' + port + '/json/version'); return true; } catch (e) { await sleep(250); }
  }
  return false;
}

async function connectPage(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await httpJson('http://127.0.0.1:' + port + '/json/list');
      const page = list.find((t) => t.type === 'page' && /bilibili/.test(t.url));
      if (page) return page;
    } catch (e) { }
    await sleep(400);
  }
  throw new Error('没有找到投稿页面');
}

/* 把文件塞进 input[type=file] */
async function setFile(cdp, abs) {
  await cdp.send('DOM.enable');
  const doc = await cdp.send('DOM.getDocument', { depth: -1 });
  let q = await cdp.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (!q.nodeIds.length) {
    await cdp.eval(`(function(){
      var b=Array.prototype.slice.call(document.querySelectorAll('button,div,span')).find(function(e){
        return /上传视频/.test((e.innerText||'').trim()); });
      if(b) b.click(); return !!b; })()`);
    await sleep(1500);
    q = await cdp.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  }
  if (!q.nodeIds.length) throw new Error('没有 file input');
  await cdp.send('DOM.setFileInputFiles', { nodeId: q.nodeIds[0], files: [abs] });
  log('已选文件：' + path.basename(abs));
}

async function waitForm(cdp) {
  for (let i = 0; i < 60; i++) {
    const txt = await cdp.eval('document.body.innerText');
    if (/基本设置|请输入稿件标题/.test(txt) && /立即投稿|存草稿/.test(txt)) return true;
    await sleep(1000);
  }
  return false;
}

async function centreOf(cdp, expr) {
  return await cdp.eval(`(function(){
    var e = ${expr};
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    var r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
}

async function main() {
  if (!OPT.file || !fs.existsSync(OPT.file)) throw new Error('缺少 --file 或文件不存在');
  const abs = path.resolve(OPT.file);
  const port = 9333;

  await httpJson('http://127.0.0.1:' + port + '/json/version').catch(() => { launchEdge(port); });
  if (!(await waitPort(port, 30))) throw new Error('调试端口没起来');
  const page = await connectPage(port);
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const who = await cdp.eval(`fetch('https://api.bilibili.com/x/web-interface/nav',{credentials:'include'}).then(r=>r.json()).catch(e=>({err:String(e)}))`);
  log('登录状态：' + JSON.stringify(who && who.data ? { name: who.data.uname } : who));
  if (!who || !who.data || !who.data.isLogin) throw new Error('未登录，请先在调试窗口里扫码登录');

  await cdp.eval(`(function(){ window.scrollTo(0,0); })()`);
  await setFile(cdp, abs);
  await sleep(3000);
  if (!(await waitForm(cdp))) throw new Error('没进到稿件信息页');
  log('✓ 进入稿件信息页');
  await cdp.shot('p1-form');

  /* 标题 / 简介 / 标签 */
  const filled = await cdp.eval(`(function(cfg){
    var out=[];
    function setV(el,v){
      if(!el) return false;
      var proto = el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      var d=Object.getOwnPropertyDescriptor(proto,'value'); if(!d||!d.set) return false;
      d.set.call(el,v);
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    }
    var ins=Array.prototype.slice.call(document.querySelectorAll('input'));
    var ti=ins.find(function(i){return /标题/.test(i.placeholder||'');});
    if(ti&&cfg.title){ setV(ti,cfg.title); out.push('title'); }
    var ed=document.querySelector('div.ql-editor');
    if(ed&&cfg.desc){
      ed.focus();
      ed.innerHTML='<p>'+cfg.desc.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'</p><p>')+'</p>';
      ed.dispatchEvent(new Event('input',{bubbles:true}));
      out.push('desc');
    }
    var tg=ins.find(function(i){return /标签/.test(i.placeholder||'');});
    if(tg&&cfg.tag){
      var list=cfg.tag.split(/[,，]/).filter(Boolean);
      var first=list[0];
      tg.focus(); setV(tg,first);
      tg.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
      out.push('tag:'+first);
    }
    return out.join(' | ');
  })(${JSON.stringify({ title: OPT.title, desc: OPT.desc, tag: OPT.tag })})`);
  log('已填：' + filled);
  await sleep(800);

  /* 封面：点系统推荐封面里的第 2 张 */
  const coverRect = await centreOf(cdp, `(function(){
    var cands = Array.prototype.slice.call(document.querySelectorAll('img,div')).filter(function(e){
      var r=e.getBoundingClientRect();
      if (r.width<110 || r.height<60 || r.width/r.height<1.4) return false;
      if (r.top<0) return false;
      var cls=String(e.className||'');
      var bg=getComputedStyle(e).backgroundImage||'';
      return e.tagName==='IMG' ? /cover|thumb|pic/i.test(cls)||true : /cover|thumb|pic/i.test(cls)||/url\(/.test(bg);
    });
    // 排除左侧导航大图
    cands = cands.filter(function(e){ return e.getBoundingClientRect().left > 400; });
    if (!cands.length) return null;
    return cands[1] || cands[0];
  })()`);
  if (coverRect) { await cdp.clickAt(coverRect.x, coverRect.y); log('封面：已点第 2 张推荐'); await sleep(1500); }
  else log('封面：没找到推荐图');

  /* 创作声明：真实点击 .bcc-select → 再点「自制」 */
  const declRect = await centreOf(cdp, `document.querySelector('.bcc-select')`);
  if (declRect) {
    await cdp.clickAt(declRect.x, declRect.y);
    await sleep(1200);
    const optRect = await cdp.eval(`(function(){
      var els = Array.prototype.slice.call(document.querySelectorAll('li,div,span,p')).filter(function(e){
        var t=(e.innerText||'').trim();
        return (t==='自制'||/^自制/.test(t)) && e.offsetParent!==null && e.children.length<=1;
      });
      if(!els.length) return null;
      var e=els[0]; e.scrollIntoView({block:'center'});
      var r=e.getBoundingClientRect();
      return { x:r.x+r.width/2, y:r.y+r.height/2, t:e.innerText.trim() };
    })()`);
    if (optRect) { await cdp.clickAt(optRect.x, optRect.y); log('创作声明：选了「' + optRect.t + '」'); }
    else log('创作声明：没找到「自制」选项');
    await sleep(1200);
  } else log('创作声明：没找到下拉');

  /* 分区：没选的话选「游戏」，二级选「单机游戏」 */
  const partTxt = await cdp.eval(`(function(){
    var el=Array.prototype.slice.call(document.querySelectorAll('*')).find(function(e){
      return /^分区$/.test((e.innerText||'').trim()) && e.children.length===0; });
    var box = el ? el.closest('div[class*="form-item"]') : null;
    return box ? (box.innerText||'').replace(/\\s+/g,' ').slice(0,60) : '';
  })()`);
  log('分区当前：' + partTxt);

  await cdp.eval(`(function(){ window.scrollTo(0, document.body.scrollHeight); })()`);
  await sleep(600);
  await cdp.shot('p2-filled');

  if (OPT.dry) {
    log('--dry：不发布，浏览器保持打开');
    cdp.close();
    return;
  }

  /* 立刻投稿 */
  const pubRect = await cdp.eval(`(function(){
    var el = Array.prototype.slice.call(document.querySelectorAll('button,div,span')).find(function(e){
      return /立即投稿/.test((e.innerText||'').trim()) && e.offsetParent!==null;
    });
    if(!el) return null;
    el.scrollIntoView({block:'center'});
    var r=el.getBoundingClientRect();
    return { x:r.x+r.width/2, y:r.y+r.height/2 };
  })()`);
  if (!pubRect) throw new Error('找不到「立即投稿」');
  await cdp.clickAt(pubRect.x, pubRect.y);
  log('已点「立即投稿」');
  await sleep(6000);
  await cdp.shot('p3-after-publish');
  const after = await cdp.eval('document.body.innerText');
  log('发布后：' + String(after).replace(/\s+/g, ' ').slice(0, 260));
  const url = await cdp.eval(`(function(){
    var m = location.href.match(/BV[0-9A-Za-z]{10}/);
    if (m) return m[0];
    var t = document.body.innerText.match(/BV[0-9A-Za-z]{10}/);
    return t ? t[0] : '';
  })()`);
  log('BV：' + (url || '(页面里没找到)'));
  cdp.close();
}

main().catch((e) => { console.error('✗ ' + (e && e.message ? e.message : e)); process.exit(1); });
