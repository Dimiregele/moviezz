#!/usr/bin/env node
'use strict';
// Varianta fără interfață, pentru un server (VPS). Același cod, aceleași reguli.
//   CINEMA_DATA=/var/lib/cinema node src/cli.js add film.mp4 "Titlu" "Descriere"
//   CINEMA_DATA=/var/lib/cinema node src/cli.js list
//   CINEMA_DATA=/var/lib/cinema node src/cli.js remove <id>
//   CINEMA_DATA=/var/lib/cinema node src/cli.js serve
const path = require('node:path');
const { Library } = require('./library');
const { createServer, listen } = require('./server');
const { TorManager, findTor } = require('./tor');

const dataDir = path.resolve(process.env.CINEMA_DATA || './cinema-data');
const library = new Library(path.join(dataDir, 'films'));
const [cmd, ...args] = process.argv.slice(2);

async function main() {
  if (cmd === 'add') {
    const [file, title, description] = args;
    const id = await library.add({ sourcePath: file, title, description });
    console.log('Adăugat:', id);
  } else if (cmd === 'list') {
    for (const f of library.list()) console.log(f.id, '-', f.title);
  } else if (cmd === 'remove') {
    await library.remove(args[0]);
    console.log('Șters.');
  } else if (cmd === 'serve') {
    const server = createServer({ library, webDir: path.join(__dirname, '..', 'web') });
    const port = await listen(server, 0, '127.0.0.1');
    const tor = new TorManager({ dataDir: path.join(dataDir, 'tor'), binary: findTor(path.join(__dirname, '..')) });
    tor.on('progress', (p) => process.stdout.write(`\rTor: ${p}%`));
    const { onion } = await tor.start({ hiddenPort: port });
    console.log(`\nServer pornit. Adresa ta: http://${onion}/`);
    const stop = () => tor.stop().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } else {
    console.log('Folosire: add <fișier> <titlu> [descriere] | list | remove <id> | serve');
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error('Eroare:', e.message);
  process.exit(1);
});
