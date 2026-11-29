/* ============================================================
 * GUNFORGE · 启动
 * ============================================================ */
(function () {
  function boot() {
    try {
      UI.boot();
    } catch (err) {
      console.error(err);
      var box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:999;background:#0a0c10;color:#ffb4b4;' +
        'font:13px/1.7 Consolas,monospace;padding:40px;white-space:pre-wrap;overflow:auto';
      box.textContent = '启动失败：\n\n' + (err && err.stack ? err.stack : String(err)) +
        '\n\n试试在地址后加 ?reset=1 清空存档。';
      document.body.appendChild(box);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // 调试：?rects=1 把关键元素的位置打印进 DOM（配合 --dump-dom 检查布局）
  if (/[?&]rects=1/.test(location.search)) {
    setTimeout(function () {
      var ids = ['raidCanvas', 'crosshair', 'hitmarker', 'hpFill', 'hudGun'];
      var out = [];
      ids.forEach(function (id) {
        var n = document.getElementById(id);
        if (!n) { out.push(id + ': missing'); return; }
        var r = n.getBoundingClientRect();
        out.push(id + ': ' + [r.left, r.top, r.width, r.height].map(function (v) { return Math.round(v); }).join(','));
      });
      var ch = document.querySelectorAll('#crosshair .ch');
      for (var i = 0; i < ch.length; i++) {
        var r2 = ch[i].getBoundingClientRect();
        out.push('ch[' + i + '] ' + ch[i].className + ': ' +
          [r2.left, r2.top, r2.width, r2.height].map(function (v) { return Math.round(v); }).join(',') +
          ' tf=' + (ch[i].style.transform || '-'));
      }
      var box = document.createElement('pre');
      box.id = 'rectDebug';
      box.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;background:#000;color:#0f0;' +
        'font:16px/1.6 Consolas,monospace;padding:12px;margin:0;white-space:pre-wrap;';
      box.textContent = 'RECTS viewport ' + window.innerWidth + 'x' + window.innerHeight + '\n' + out.join('\n');
      document.body.appendChild(box);
    }, 1500);
  }

  // 运行期错误也显示出来，方便内测时定位
  window.addEventListener('error', function (e) {
    console.error(e.error || e.message);
  });
})();
