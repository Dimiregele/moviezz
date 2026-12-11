'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Library } = require('../src/library');
const { createServer, listen } = require('../src/server');
const { buildTorrc } = require('../src/tor');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cinema-'));
const sample = Buffer.alloc(1000);
for (let i = 0; i < sample.length; i++) sample[i] = i % 251;
const srcFile = path.join(tmp, 'film.mp4');
fs.writeFileSync(srcFile, sample);

const library = new Library(path.join(tmp, 'lib'));
let server;
let port;
let id;

// http.request păstrează calea exact cum e scrisă (fetch ar normaliza „/../”).
function raw(p, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test.before(async () => {
  id = await library.add({ sourcePath: srcFile, title: '  Film de test ', description: 'O descriere.' });
  server = createServer({ library, webDir: path.join(__dirname, '..', 'web') });
  port = await listen(server);
});
test.after(() => server.close());

test('lista are titlu și descriere, fără căi de fișiere', async () => {
  const r = await raw('/api/films');
  const list = JSON.parse(r.body);
  assert.equal(r.status, 200);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Film de test');
  assert.equal(list[0].description, 'O descriere.');
  assert.ok(!('file' in list[0]) && !('path' in list[0]));
});

test('film întreg: 200 cu Accept-Ranges', async () => {
  const r = await raw('/media/' + id);
  assert.equal(r.status, 200);
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.equal(r.headers['content-type'], 'video/mp4');
  assert.deepEqual(r.body, sample);
});

test('Range: interval, sufix și deschis', async () => {
  let r = await raw('/media/' + id, { headers: { Range: 'bytes=10-19' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers['content-range'], 'bytes 10-19/1000');
  assert.deepEqual(r.body, sample.subarray(10, 20));

  r = await raw('/media/' + id, { headers: { Range: 'bytes=-5' } });
  assert.equal(r.status, 206);
  assert.deepEqual(r.body, sample.subarray(995));

  r = await raw('/media/' + id, { headers: { Range: 'bytes=990-' } });
  assert.equal(r.status, 206);
  assert.deepEqual(r.body, sample.subarray(990));

  r = await raw('/media/' + id, { headers: { Range: 'bytes=5000-6000' } });
  assert.equal(r.status, 416);
});

test('căi neașteptate dau 404 (inclusiv încercări de ieșire din folder)', async () => {
  for (const p of ['/index.json', '/media/../index.json', '/media/%2e%2e%2findex.json', '/../src/library.js', '/media/zzzzzzzzzzzzzzzz', '/media/' + id + '.mp4', '/src/server.js']) {
    const r = await raw(p);
    assert.equal(r.status, 404, p);
  }
});

test('serverul public e doar pentru citire', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    assert.equal((await raw('/api/films', { method })).status, 405, method);
  }
});

test('antete de confidențialitate și pagina de vizionare', async () => {
  const r = await raw('/');
  assert.equal(r.status, 200);
  assert.match(r.body.toString(), /<title>Cinema liber<\/title>/);
  assert.equal(r.headers['referrer-policy'], 'no-referrer');
  assert.match(r.headers['content-security-policy'], /default-src 'none'/);
  assert.equal(r.headers['server'], undefined);
});

test('biblioteca refuză formate și titluri greșite', async () => {
  const exe = path.join(tmp, 'x.exe');
  fs.writeFileSync(exe, 'x');
  await assert.rejects(library.add({ sourcePath: exe, title: 'T' }), /Format neacceptat/);
  await assert.rejects(library.add({ sourcePath: srcFile, title: '   ' }), /titlu/);
  await assert.rejects(library.add({ sourcePath: path.join(tmp, 'nu-exista.mp4'), title: 'T' }), /nu există/);
  assert.equal(library.list().length, 1);
});

test('ștergerea scoate filmul și fișierul, iar indexul se păstrează la repornire', async () => {
  const id2 = await library.add({ sourcePath: srcFile, title: 'Al doilea' });
  assert.equal(new Library(path.join(tmp, 'lib')).list().length, 2);
  await library.remove(id2);
  assert.equal(library.list().length, 1);
  assert.equal(library.file(id2), null);
  assert.equal(fs.readdirSync(path.join(tmp, 'lib')).filter((f) => f.endsWith('.mp4')).length, 1);
});

test('torrc: serviciul .onion apare doar când e cerut', () => {
  const viewer = buildTorrc({ dataDir: '/x/tor', socksPort: 9250 });
  assert.match(viewer, /SocksPort 127\.0\.0\.1:9250/);
  assert.doesNotMatch(viewer, /HiddenService/);
  const host = buildTorrc({ dataDir: 'C:\\Users\\Ana Maria\\tor', socksPort: 9250, hiddenPort: 41234 });
  assert.match(host, /HiddenServicePort 80 127\.0\.0\.1:41234/);
  assert.match(host, /HiddenServiceDir "C:\/Users\/Ana Maria\/tor\/onion"/);
});
