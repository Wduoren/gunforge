(function () {
  var ins = Array.prototype.slice.call(document.querySelectorAll('input'));
  var d = ins.find(function (i) { return /创作声明/.test(i.placeholder || ''); });
  if (d) { (d.closest('.bcc-select') || d.parentElement || d).click(); d.click(); }
  return 'clicked';
})()
