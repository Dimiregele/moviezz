'use strict';
// Rulează main.js cu un Electron înlocuit și apelează handlerele exact cum le apelează Electron:
// primul argument e evenimentul, abia al doilea e ce trimite interfața.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-'));
const film = path.join(tmp, 'f.mp4');
fs.writeFileSync(film, Buffer.alloc(500));
process.env.CINEMA_TOR = path.join(tmp, 'nu-exista', 'tor'); // fără Tor real
process.env.CINEMA_FFMPEG = path.join(tmp, 'nu-exista', 'ffmpeg'); // fără ffmpeg: filmul se adaugă fără afiș

const handlers = new Map();
const appEvents = {};
const loaded = [];
const sent = [];
class FakeWindow {
  constructor() {
    this.webContents = { send: (...a) => sent.push(a), setWindowOpenHandler() {}, on() {} };
  }
  loadFile() {}
  async loadURL(u) { loaded.push(u); }
  removeMenu() {}
  isDestroyed() { return false; }
  on() {}
}
const fakeSession = () => ({ setProxy: async () => {}, setPermissionRequestHandler() {}, webRequest: { onBeforeRequest() {} }, clearStorageData: async () => {} });
const electron = {
  app: {
    isPackaged: false,
    commandLine: { appendSwitch() {} },
    requestSingleInstanceLock: () => true,
    quit() {},
    on(ev, fn) { appEvents[ev] = fn; },
    whenReady: () => Promise.resolve(),
    getPath: () => tmp,
  },
  BrowserWindow: FakeWindow,
  ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [film] }) },
  session: { defaultSession: fakeSession(), fromPartition: fakeSession },
  clipboard: { writeText() {} },
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? electron : origLoad.call(this, request, ...rest);
};
require('../main.js');
Module._load = origLoad;

const event = { sender: {} };
const call = (channel, ...args) => handlers.get(channel)(event, ...args);
const wait = async (cond, n = 100) => {
  for (let i = 0; i < n && !cond(); i++) await new Promise((r) => setTimeout(r, 20));
};
const get = (url) => new Promise((resolve, reject) => {
  http.get(url, (res) => {
    const c = [];
    res.on('data', (d) => c.push(d));
    res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() }));
  }).on('error', reject);
});

test.before(async () => {
  await wait(() => loaded.length > 0);
});
test.after(() => appEvents['before-quit']()); // ca la ieșirea din aplicație: oprește Tor și serverul

test('pornire automată: fereastra se deschide pe serverul local, fără niciun buton', async () => {
  assert.equal(loaded.length, 1);
  assert.match(loaded[0], /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const r = await get(loaded[0]);
  assert.equal(r.status, 200);
  assert.match(r.body, /<title>Cinema liber<\/title>/);
});

test('pornire automată: încearcă Tor singură și raportează eroarea în interfață', async () => {
  let s;
  for (let i = 0; i < 100; i++) {
    s = await call('status');
    if (s.tor === 'eroare') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(s.tor, 'eroare');
  assert.match(s.error, /Tor nu a fost găsit/);
  assert.ok(sent.some(([ch, st]) => ch === 'status' && st.tor === 'pornește'), 'a trimis starea „pornește”');
  assert.ok(sent.some(([ch, st]) => ch === 'status' && st.tor === 'eroare'), 'a trimis starea „eroare”');
});

test('„Reîncearcă” rulează din nou pornirea și întoarce eroarea clar', async () => {
  const r = await call('host:retry');
  assert.match(r.error, /Tor nu a fost găsit/);
});

test('adăugare, listare și ștergere de film prin interfață', async () => {
  const added = await call('films:add', { title: 'Film IPC', description: 'desc' });
  assert.equal(added.error, undefined);
  const list = await call('films:list');
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Film IPC');
  const removed = await call('films:remove', list[0].id);
  assert.equal(removed.error, undefined);
  assert.equal((await call('films:list')).length, 0);
});

test('fereastra Vizionează: adresă invalidă primește mesaj clar', async () => {
  const r = await call('viewer:open', 'gresit');
  assert.match(r.error, /Nu găsesc o adresă \.onion/);
});

test('fereastra Vizionează: adresa corectă ajunge până la pasul Tor (aici, fără Tor, eroarea e despre Tor)', async () => {
  const a = 'c2qwwinn44laitg2jqql374jknc56pen4yoftfwgb4vtnpo3kiwwe4yd.onion';
  for (const text of [a, '`' + a + '`', ' http://' + a + '/ ']) {
    const r = await call('viewer:open', text);
    assert.match(r.error, /Tor nu a fost găsit/, JSON.stringify(text));
  }
});
