/**
 * B 站视频投稿（一次性跑完，避免调试窗口在两次调用之间退出）：
 *   启动 Edge（专用 profile）→ 打开投稿页 → 选文件 → 等转码 → 填标题/简介/标签 → 立即投稿
 * 全程截图到 dist/promo/step-*.png，日志实时打印。
 *
 * 用法：
 *   node tools/bili-upload.cjs --file "E:/.../x.mp4" --title "标题" --desc "简介" --tag "独立游戏,游戏开发"
 *   node tools/bili-upload.cjs --dry         只跑到「上传完成」，不点发布
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 9333;
const REPO = path.resolve(__dirname, '..');
const PROFILE = path.join(REPO, '.bili-profile');
const SHOTS = path.resolve('E:/fat fish/AIGAME/dist/promo');
const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find((p) => fs.existsSync(p));

const UPLOAD_URL = 'https://member.bilibili.com/platform/upload/video/frame';

function args() {
  const a = process.argv.slice(2);
  const o = { dry: a.includes('--dry'), nopub: a.includes('--nopub') };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--file') o.file = a[++i];
    if (a[i] === '--title') o.title = a[++i];
    if (a[i] === '--desc') o.desc = a[++i];
    if (a[i] === '--tag') o.tag = a[++i];
  }
  return o;
}

const OPT = args();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function log(m) { console.log('[' + new Date().toTimeString().slice(0, 8) + '] ' + m); }

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = require('http').get(url, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(3000, () => { req.destroy(new Error('timeout')); });
  });
}

class Cdp {
  constructor(wsUrl) {
    this.id = 0; this.pending = new Map();
    this.ws = new WebSocket(wsUrl);
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', (e) => rej(new Error('ws error')));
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
      setTimeout(() => reject(new Error('CDP 超时 ' + method)), 90000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) { } }
}

async function waitPort(secs) {
  const t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) {
    try { await httpJson('http://127.0.0.1:' + PORT + '/json/version'); return true; } catch (e) { await sleep(700); }
  }
  return false;
}

async function shot(cdp, name) {
  try {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, 'base64'));
    log('  · 截图 ' + name);
  } catch (e) { log('  · 截图失败 ' + e.message); }
}

const BODY = "((document.body&&document.body.innerText)||'').replace(/\\s+/g,' ').slice(0,700)";

async function findFileInput(cdp) {
  const doc = await cdp.send('DOM.getDocument', { depth: -1 });
  let found = await cdp.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (found.nodeIds && found.nodeIds.length) return found.nodeIds;
  // 没有就点一下「上传视频」让组件把 input 建出来
  await cdp.eval(`(function(){
    var b = Array.prototype.slice.call(document.querySelectorAll('button,div,span'))
      .find(function(x){ return (x.innerText||'').trim() === '上传视频'; });
    if (b) b.click();
  })()`);
  await sleep(1500);
  const doc2 = await cdp.send('DOM.getDocument', { depth: -1 });
  found = await cdp.send('DOM.querySelectorAll', { nodeId: doc2.root.nodeId, selector: 'input[type=file]' });
  return (found.nodeIds || []);
}

async function main() {
  if (!EDGE) throw new Error('没找到 msedge.exe');
  if (OPT.file && !fs.existsSync(OPT.file)) throw new Error('文件不存在：' + OPT.file);
  if (!fs.existsSync(PROFILE)) fs.mkdirSync(PROFILE, { recursive: true });

  let up = false;
  try { await httpJson('http://127.0.0.1:' + PORT + '/json/version'); up = true; } catch (e) { }
  if (!up) {
    log('启动 Edge（debug 端口 ' + PORT + '）');
    const child = spawn(EDGE, [
      '--remote-debugging-port=' + PORT,
      '--user-data-dir=' + PROFILE,
      '--no-first-run', '--no-default-browser-check',
      '--disable-features=msEdgeSidebarV2,msImplicitSignin',
      '--window-size=1500,1000',
      UPLOAD_URL
    ], { detached: true, stdio: 'ignore' });
    child.unref();
    if (!(await waitPort(40))) throw new Error('调试端口没起来');
  }
  log('调试端口就绪');

  const list = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find((t) => t.type === 'page' && /member\.bilibili/.test(t.url)) ||
    list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有页面');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');

  log('当前页面：' + (await cdp.eval('location.href')));
  if (!/member\.bilibili\.com/.test(await cdp.eval('location.href'))) {
    await cdp.send('Page.navigate', { url: UPLOAD_URL });
    await sleep(7000);
  }
  // 登录检查
  const nav = await cdp.eval(`(async()=>{const r=await fetch('https://api.bilibili.com/x/web-interface/nav',{credentials:'include'});const j=await r.json();return JSON.stringify({c:j.code,login:!!(j.data&&j.data.isLogin),name:j.data&&j.data.uname});})()`);
  log('登录状态：' + nav);
  const nj = JSON.parse(nav || '{}');
  if (!nj.login) { await shot(cdp, 'step-0-login.png'); throw new Error('未登录，请先扫码登录后再跑'); }

  await sleep(1500);
  await shot(cdp, 'step-1-upload-page.png');
  log('页面文字：' + String(await cdp.eval(BODY)).slice(0, 160));

  if (OPT.file) {
    const ids = await findFileInput(cdp);
    if (!ids.length) { await shot(cdp, 'step-2-noinput.png'); throw new Error('找不到 input[type=file]'); }
    log('选择文件：' + OPT.file);
    await cdp.send('DOM.setFileInputFiles', { nodeId: ids[0], files: [OPT.file] });
    await sleep(5000);
    await shot(cdp, 'step-3-picked.png');
    log('已选文件，页面文字：' + String(await cdp.eval(BODY)).slice(0, 200));

    // 等上传/转码
    let last = '';
    for (let i = 0; i < 90; i++) {
      await sleep(4000);
      const txt = String(await cdp.eval(BODY));
      const brief = txt.slice(0, 120);
      if (brief !== last) { log('上传中… ' + brief); last = brief; }
      if (/填写稿件信息|请输入标题|封面|分区/.test(txt)) { log('✓ 已进入稿件信息页'); break; }
      if (i === 12) await shot(cdp, 'step-4-uploading.png');
    }
    await shot(cdp, 'step-5-form.png');

    if (OPT.dry) { log('--dry：停在这里，不填也不发'); cdp.close(); return; }

    /* ---------- 1) 选封面（用系统推荐的第 2 张） ---------- */
    const cov = await cdp.eval(`(function(){
      var imgs = Array.prototype.slice.call(document.querySelectorAll('img')).filter(function(i){
        var b=i.getBoundingClientRect(); return b.width>=120 && b.height>=60 && b.width/b.height>1.4 && b.top>0;
      });
      if(!imgs.length) return 'no-cover';
      var pick = imgs[1] || imgs[0];
      (pick.closest('div')||pick).click();
      return 'cover:' + Math.round(pick.width) + 'x' + Math.round(pick.height);
    })()`);
    log('封面：' + cov);
    await sleep(900);

    /* ---------- 2) 创作声明（选「自制」） ---------- */
    const decl = await cdp.eval(`(function(){
      var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
      var d = ins.find(function(i){ return /创作声明/.test(i.placeholder||''); });
      if(!d) return 'no-declare-input';
      (d.closest('.bcc-select')||d.parentElement||d).click();
      d.click();
      return 'opened';
    })()`);
    log('创作声明下拉：' + decl);
    await sleep(900);
    const declPick = await cdp.eval(`(function(){
      var els = Array.prototype.slice.call(document.querySelectorAll('li,div,span,p'));
      var cand = els.filter(function(e){
        var t=(e.innerText||'').trim();
        return t==='自制' && e.offsetParent !== null && e.children.length<=1;
      });
      if(!cand.length) return 'no-option';
      cand[0].click();
      return 'picked:' + cand[0].innerText.trim();
    })()`);
    log('创作声明：' + declPick);
    await sleep(900);
    await shot(cdp, 'step-a-declare.png');

    // 填表
    const cfg = { title: OPT.title || '', desc: OPT.desc || '', tag: OPT.tag || '' };
    const filled = await cdp.eval(`(function(cfg){
      var out=[];
      function setV(el,v){
        if(!el) return false;
        var proto = el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
        var d = Object.getOwnPropertyDescriptor(proto,'value'); if(!d||!d.set) return false;
        d.set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
        return true;
      }
      var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
      var title = ins.find(function(i){ return /标题/.test(i.placeholder||''); });
      if (title && cfg.title) { if (setV(title,cfg.title)) out.push('title'); }
      var ed = document.querySelector('div.ql-editor,[contenteditable=true]');
      if (ed && cfg.desc) { ed.focus(); ed.innerText = cfg.desc; ed.dispatchEvent(new Event('input',{bubbles:true})); out.push('desc'); }
      var tag = ins.find(function(i){ return /标签/.test(i.placeholder||''); });
      if (tag && cfg.tag) {
        tag.focus();
        var first = cfg.tag.split(/[,，]/)[0];
        setV(tag, first);
        tag.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
        out.push('tag:'+first);
      }
      return out.join(' | ');
    })(${JSON.stringify(cfg)})`);
    log('已填：' + filled);
    await sleep(1200);
    await shot(cdp, 'step-6-filled.png');

    const pub = await cdp.eval(`(function(){
      var els = Array.prototype.slice.call(document.querySelectorAll('button,div,span,a'));
      var hit = els.find(function(b){ var t=(b.innerText||'').trim(); return t==='立即投稿'||t==='发布'; });
      if(!hit) return 'no-button';
      hit.click(); return 'clicked:'+(hit.innerText||'').trim();
    })()`);
    if (OPT.nopub) {
      log('--nopub：填完不发布');
      await shot(cdp, 'step-6b-nopub.png');
      cdp.close();
      return;
    }

    log('发布按钮：' + pub);
    await sleep(8000);
    await shot(cdp, 'step-7-after-publish.png');
    log('发布后页面：' + String(await cdp.eval(BODY)).slice(0, 200));
  }

  cdp.close();
  log('完成（浏览器保持打开，可人工检查）');
}

main().catch(async (e) => {
  log('✗ ' + (e && e.message ? e.message : e));
  process.exit(1);
});
