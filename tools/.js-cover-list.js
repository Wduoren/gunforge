(function () {
  var r = [];
  document.querySelectorAll('img').forEach(function (i) {
    var b = i.getBoundingClientRect();
    if (b.width > 80 && b.height > 40) {
      r.push(Math.round(b.width) + 'x' + Math.round(b.height) + ' y=' + Math.round(b.y + window.scrollY) + ' cls=' + String(i.className).slice(0, 28) + ' src=' + String(i.src).slice(-46));
    }
  });
  return r.join('\n');
})()
