(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var films = [];

  function show(id) {
    var f = films.find(function (x) { return x.id === id; });
    if (!f) return hide();
    $('ptitle').textContent = f.title;
    $('pdesc').textContent = f.description || '';
    $('video').src = '/media/' + f.id;
    $('player').hidden = false;
    $('list').hidden = true;
    history.replaceState(null, '', '#' + f.id);
  }

  function hide() {
    var v = $('video');
    v.pause();
    v.removeAttribute('src');
    v.load();
    $('player').hidden = true;
    $('list').hidden = false;
    history.replaceState(null, '', location.pathname);
  }

  function renderList() {
    var ul = $('list');
    ul.textContent = '';
    films.forEach(function (f) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      var t = document.createElement('strong');
      t.textContent = f.title;
      b.appendChild(t);
      if (f.description) {
        var d = document.createElement('span');
        d.textContent = f.description;
        b.appendChild(d);
      }
      b.addEventListener('click', function () { show(f.id); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    $('empty').hidden = films.length > 0;
  }

  $('back').addEventListener('click', hide);

  fetch('/api/films', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      films = data;
      renderList();
      var id = location.hash.slice(1);
      if (id) show(id);
    })
    .catch(function () {
      $('empty').textContent = 'Nu pot încărca lista de filme.';
      $('empty').hidden = false;
    });
})();
