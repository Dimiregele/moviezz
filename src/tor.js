'use strict';
// Pornește Tor (binarul inclus în aplicație sau instalat în sistem) și, la nevoie,
// creează un serviciu .onion care trimite spre serverul local.
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const q = (p) => '"' + p.replace(/\\/g, '/').replace(/"/g, '') + '"'; // torrc: ghilimele și slash-uri drepte

function buildTorrc({ dataDir, socksPort, hiddenPort }) {
  const lines = [
    `DataDirectory ${q(path.join(dataDir, 'data'))}`,
    `SocksPort 127.0.0.1:${socksPort}`,
    'AvoidDiskWrites 1',
    'SafeLogging 1',
    'Log notice stdout',
  ];
  if (hiddenPort) {
    lines.push(
      `HiddenServiceDir ${q(path.join(dataDir, 'onion'))}`,
      'HiddenServiceVersion 3',
      `HiddenServicePort 80 127.0.0.1:${hiddenPort}`
    );
  }
  return lines.join('\n') + '\n';
}

function findTor(resourcesDir) {
  if (process.env.CINEMA_TOR) return process.env.CINEMA_TOR;
  const bundled = path.join(resourcesDir || '', 'tor', process.platform === 'win32' ? 'tor.exe' : 'tor');
  return fs.existsSync(bundled) ? bundled : 'tor';
}

class TorManager extends EventEmitter {
  constructor({ dataDir, binary, socksPort = 9250 }) {
    super();
    this.dataDir = dataDir;
    this.binary = binary;
    this.socksPort = socksPort;
    this.proc = null;
    this.hiddenPort = null;
    this.onion = null;
    this.ready = null;
  }

  get running() {
    return !!this.proc;
  }

  // hiddenPort: portul serverului local de expus ca .onion, sau null (doar navigare).
  async start({ hiddenPort = null } = {}) {
    if (this.proc && this.hiddenPort === hiddenPort) return this.ready;
    if (this.proc) await this.stop();

    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const torrc = path.join(this.dataDir, 'torrc');
    fs.writeFileSync(torrc, buildTorrc({ dataDir: this.dataDir, socksPort: this.socksPort, hiddenPort }));

    this.hiddenPort = hiddenPort;
    this.onion = null;
    const proc = spawn(this.binary, ['-f', torrc], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.proc = proc;

    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('Tor nu s-a conectat în 2 minute. Verifică internetul.')), 120000);
      const fail = (err) => {
        clearTimeout(timer);
        if (this.proc === proc) this.proc = null;
        proc.kill();
        reject(err);
      };
      let buf = '';
      proc.stdout.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          const m = /Bootstrapped (\d+)%/.exec(line);
          if (!m) continue;
          const pct = Number(m[1]);
          this.emit('progress', pct);
          if (pct === 100) {
            clearTimeout(timer);
            try {
              if (hiddenPort) {
                this.onion = fs.readFileSync(path.join(this.dataDir, 'onion', 'hostname'), 'utf8').trim();
              }
              resolve({ onion: this.onion });
            } catch (e) {
              fail(e);
            }
          }
        }
      });
      proc.on('error', (e) =>
        fail(new Error(e.code === 'ENOENT' ? 'Tor nu a fost găsit. Vezi README, secțiunea „Tor”.' : e.message))
      );
      proc.on('exit', (code) => {
        if (this.proc === proc) this.proc = null;
        this.emit('exit', code);
        fail(new Error('Tor s-a oprit (cod ' + code + ').'));
      });
    });
    this.ready.catch(() => {}); // erorile ajung la cine apelează start()
    return this.ready;
  }

  stop() {
    const proc = this.proc;
    this.proc = null;
    this.onion = null;
    if (!proc) return Promise.resolve();
    return new Promise((resolve) => {
      proc.once('exit', resolve);
      proc.kill();
      setTimeout(resolve, 3000);
    });
  }
}

module.exports = { TorManager, buildTorrc, findTor };
