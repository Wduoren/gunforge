(function () {
  var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
  var d = ins.find(function (i) { return /创作声明/.test(i.placeholder || ''); });
  var res = [];
  if (d) {
    var r = d.getBoundingClientRect();
    res.push('input rect=' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    res.push('parent chain:');
    var p = d;
    for (var k = 0; k < 6 && p; k++) {
      res.push('  ' + p.tagName + '.' + String(p.className || '').slice(0, 60));
      p = p.parentElement;
    }
  }
  // 看有没有出现 popover/dropdown 容器
  var pops = Array.prototype.slice.call(document.querySelectorAll('[class*="popover"],[class*="dropdown"],[class*="popper"]'));
  res.push('popover 候选 ' + pops.length);
  pops.slice(0, 8).forEach(function (e) {
    var cs = getComputedStyle(e);
    res.push('  ' + String(e.className).slice(0, 54) + ' display=' + cs.display + ' vis=' + cs.visibility + ' h=' + Math.round(e.getBoundingClientRect().height) + ' text=' + (e.innerText || '').replace(/\s+/g, ' ').slice(0, 60));
  });
  return res.join('\n');
})()
