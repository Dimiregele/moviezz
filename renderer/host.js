(function () {
  'use strict';
  var api = window.cinema;
  var $ = function (id) { return document.getElementById(id); };
  var busy = false;

  function say(text, isError) {
    var m = $('msg');
    m.textContent = text || '';
    m.hidden = !text;
    m.className = isError ? 'error' : '';
  }

  function size(b) {
    if (b >= 1e9) return (b / 1e9).toFixed(1) + ' GB';
    if (b >= 1e6) return Math.round(b / 1e6) + ' MB';
    return Math.round(b / 1e3) + ' KB';
  }

  function tab(name) {
    $('view').hidden = name !== 'view';
    $('host').hidden = name !== 'host';
    $('tab-view').classList.toggle('active', name === 'view');
    $('tab-host').classList.toggle('active', name === 'host');
    say('');
  }

  function render(s) {
    var label = 'Server oprit';
    if (s.tor === 'pornește') label = 'Se conectează la Tor… ' + s.progress + '%';
    else if (s.tor === 'conectat' && s.hosting) label = 'Server pornit';
    else if (s.tor === 'conectat') label = 'Conectat la Tor';
    else if (s.tor === 'eroare') label = 'Eroare Tor';
    $('tor-label').textContent = label;
    $('bar').hidden = s.tor !== 'pornește';
    $('bar-fill').style.width = s.progress + '%';
    $('toggle').textContent = s.hosting ? 'Oprește serverul' : 'Pornește serverul';
    $('toggle').dataset.hosting = s.hosting ? '1' : '';
    $('onion-box').hidden = !s.onion;
    $('onion').textContent = s.onion || '';
    $('preview').disabled = !s.serverPort;
    if (s.error) say(s.error, true);
  }

  function loadFilms() {
    return api.listFilms().then(function (films) {
      var ul = $('films');
      ul.textContent = '';
      $('count').textContent = films.length;
      films.forEach(function (f) {
        var li = document.createElement('li');
        var info = document.createElement('div');
        var t = document.createElement('strong');
        t.textContent = f.title;
        var meta = document.createElement('div');
        meta.className = 'hint';
        meta.textContent = size(f.size) + (f.description ? ' · ' + f.description : '');
        info.appendChild(t);
        info.appendChild(meta);
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'danger';
        del.textContent = 'Șterge';
        del.addEventListener('click', function () {
          if (!confirm('Ștergi „' + f.title + '”?')) return;
          api.removeFilm(f.id).then(function (r) {
            if (r.error) say(r.error, true);
            loadFilms();
          });
        });
        li.appendChild(info);
        li.appendChild(del);
        ul.appendChild(li);
      });
    });
  }

  $('tab-view').addEventListener('click', function () { tab('view'); });
  $('tab-host').addEventListener('click', function () { tab('host'); loadFilms(); });

  $('view-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    say('Se conectează prin Tor… poate dura puțin.');
    api.openViewer($('addr').value).then(function (r) {
      busy = false;
      say(r.error || '', !!r.error);
    });
  });

  $('toggle').addEventListener('click', function () {
    if (busy) return;
    busy = true;
    say('');
    var stopping = $('toggle').dataset.hosting === '1';
    (stopping ? api.stopHosting() : api.startHosting()).then(function (r) {
      busy = false;
      if (r.error) say(r.error, true);
    });
  });

  $('copy').addEventListener('click', function () {
    api.copy($('onion').textContent);
    say('Adresa a fost copiată.');
  });
  $('preview').addEventListener('click', function () {
    api.preview().then(function (r) { if (r.error) say(r.error, true); });
  });

  $('add-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    say('Se adaugă filmul… (fișierele mari durează)');
    api.addFilm({ title: $('title').value, description: $('desc').value }).then(function (r) {
      busy = false;
      if (r.error) return say(r.error, true);
      if (r.canceled) return say('');
      $('title').value = '';
      $('desc').value = '';
      say('Film adăugat.');
      loadFilms();
    });
  });

  api.onStatus(render);
  api.status().then(render);
})();
