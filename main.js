'use strict';
const { app, BrowserWindow, ipcMain, dialog, session, clipboard, Menu } = require('electron');
const path = require('node:path');
const { Library } = require('./src/library');
const { createServer, listen } = require('./src/server');
const { TorManager, findTor } = require('./src/tor');
const { extractPoster } = require('./src/poster');

const SOCKS_PORT = 9250; // diferit de 9050, ca să nu se încurce cu un Tor deja instalat

// Nicio scurgere de IP prin WebRTC.
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');

if (!app.requestSingleInstanceLock()) app.quit();

let win;
let library;
let server = null;
let serverPort = null;
let tor;
const state = { tor: 'oprit', progress: 0, onion: null, error: null };

function push(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function setState(patch) {
  Object.assign(state, patch);
  push('status', { ...state });
}

// Electron dă handlerului (eveniment, ...date): evenimentul se ignoră, restul ajunge la funcție.
// Rezultatul e {ok} sau {error}, ca mesajele să ajungă curate în interfață.
const safe = (fn) => async (_event, ...args) => {
  try {
    return { ok: true, ...(await fn(...args)) };
  } catch (e) {
    return { error: e.message || String(e) };
  }
};

// Pornește Tor cu serviciul .onion. Cheia serviciului stă în datele aplicației, deci adresa rămâne aceeași.
async function startTor() {
  setState({ tor: 'pornește', progress: 0, error: null });
  try {
    const r = await tor.start({ hiddenPort: serverPort });
    setState({ tor: 'conectat', progress: 100, onion: r.onion || null });
    return r;
  } catch (e) {
    setState({ tor: 'eroare', error: e.message, onion: null });
    throw e;
  }
}

const ensureTor = () => (tor.running ? tor.ready : startTor());

function lockDefaultSession() {
  // Fereastra principală vorbește doar cu serverul local.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => {
    const u = d.url;
    const ok = u.startsWith('devtools://') || /^http:\/\/127\.0\.0\.1:\d+\//.test(u);
    cb({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
}

async function openViewer(input) {
  // Acceptă adresa chiar dacă a fost lipită cu spații, ghilimele, http:// sau o cale după ea.
  const found = /([a-z2-7]{56})\.onion/.exec(String(input || '').toLowerCase());
  if (!found) throw new Error('Nu găsesc o adresă .onion validă în ce ai lipit (56 de litere și cifre, apoi .onion).');
  const addr = found[1] + '.onion';

  await ensureTor();

  const ses = session.fromPartition('viewer-' + Date.now()); // în memorie, dispare la închidere
  await ses.setProxy({ proxyRules: `socks5://127.0.0.1:${SOCKS_PORT}` });
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.webRequest.onBeforeRequest((d, cb) => {
    let ok = false;
    try {
      const u = new URL(d.url);
      ok = u.protocol === 'http:' && u.hostname === addr;
    } catch {}
    cb({ cancel: !ok });
  });

  const v = new BrowserWindow({
    width: 1200,
    height: 780,
    title: 'Cinema liber',
    backgroundColor: '#0b0b0c',
    webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false },
  });
  if (process.platform !== 'darwin') v.removeMenu();
  v.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  v.on('closed', () => ses.clearStorageData().catch(() => {}));
  await v.loadURL(`http://${addr}/`);
}

function createWindow() {
  const origin = `http://127.0.0.1:${serverPort}/`;
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 520,
    title: 'Cinema liber',
    backgroundColor: '#0b0b0c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (process.platform !== 'darwin') win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin)) e.preventDefault();
  });
  win.loadURL(origin);
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
  }
  library = new Library(path.join(app.getPath('userData'), 'films'), { extract: extractPoster });
  tor = new TorManager({
    dataDir: path.join(app.getPath('userData'), 'tor'),
    binary: findTor(app.isPackaged ? process.resourcesPath : __dirname),
    socksPort: SOCKS_PORT,
  });
  tor.on('progress', (p) => setState({ progress: p }));
  tor.on('exit', () => {
    if (state.tor === 'conectat') setState({ tor: 'eroare', error: 'Tor s-a oprit neașteptat.', onion: null });
  });

  ipcMain.handle('status', () => ({ ...state }));
  ipcMain.handle('films:list', () => library.list());
  ipcMain.handle('films:add', safe(async ({ title, description }) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Alege filmul',
      properties: ['openFile'],
      filters: [{ name: 'Filme', extensions: ['mp4', 'm4v', 'webm', 'ogv'] }],
    });
    if (r.canceled) return { canceled: true };
    await library.add({ sourcePath: r.filePaths[0], title, description });
    return {};
  }));
  ipcMain.handle('films:remove', safe(async (id) => { await library.remove(String(id)); return {}; }));
  ipcMain.handle('host:retry', safe(async () => { await tor.stop(); await startTor(); return {}; }));
  ipcMain.handle('viewer:open', safe(async (addr) => { await openViewer(addr); return {}; }));
  ipcMain.handle('copy', (_e, text) => clipboard.writeText(String(text)));

  server = createServer({ library, webDir: path.join(__dirname, 'web') });
  serverPort = await listen(server, 0, '127.0.0.1'); // doar local; Tor face legătura cu exteriorul
  lockDefaultSession();
  createWindow();

  startTor().catch(() => {}); // pornește singur; eroarea apare în interfață
  library
    .backfill()
    .then((n) => { if (n) push('films-changed'); })
    .catch(() => {});
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  if (tor) tor.stop();
  if (server) server.close();
});
