(function () {
  var out = [];
  var all = Array.prototype.slice.call(document.querySelectorAll('div,li,span,label,p'));
  all.forEach(function (e) {
    var t = (e.innerText || '').trim();
    if (!t || t.length > 24) return;
    if (e.offsetParent === null) return;
    if (e.children.length > 1) return;
    var cls = String(e.className || '');
    if (/select|dropdown|option|radio|item|declare|声明/i.test(cls) || /自制|转载|AI|含/.test(t)) {
      out.push(t + ' @@ ' + cls.slice(0, 46));
    }
  });
  // 去重
  var seen = {}, r = [];
  out.forEach(function (x) { if (!seen[x]) { seen[x] = 1; r.push(x); } });
  return r.slice(0, 40).join('\n');
})()
