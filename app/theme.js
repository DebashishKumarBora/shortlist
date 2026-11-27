(function () {
  var t = 'system';
  try { t = JSON.parse(localStorage.getItem('shortlist.theme') || '"system"'); } catch (e) {}
  var dark = t === 'dark' || (t === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
