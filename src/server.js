'use strict';
// Serverul public (cel pe care îl vede rețeaua Tor). Doar citire: listă, redare, pagina de vizionare.
// Nu scrie jurnale și nu are nicio rută de adăugare sau ștergere.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream');

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

const COMMON = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
};

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (m[1] === '' && m[2] === '')) return null; // fără Range (sau multi-range): servim tot
  let start;
  let end;
  if (m[1] === '') {
    const n = Number(m[2]);
    if (n === 0) return 'bad';
    start = Math.max(size - n, 0);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'bad';
  return { start, end };
}

function createServer({ library, webDir }) {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...COMMON, Allow: 'GET, HEAD' });
      return res.end();
    }
    let pathname;
    try {
      pathname = new URL(req.url, 'http://x').pathname;
    } catch {
      res.writeHead(400, COMMON);
      return res.end();
    }
    const head = req.method === 'HEAD';

    if (STATIC[pathname]) {
      const [name, type] = STATIC[pathname];
      return fs.readFile(path.join(webDir, name), (err, data) => {
        if (err) {
          res.writeHead(404, COMMON);
          return res.end();
        }
        res.writeHead(200, { ...COMMON, 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
        res.end(head ? undefined : data);
      });
    }

    if (pathname === '/api/films') {
      const body = Buffer.from(JSON.stringify(library.list()));
      res.writeHead(200, { ...COMMON, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
      return res.end(head ? undefined : body);
    }

    const m = /^\/media\/([0-9a-f]{16})$/.exec(pathname);
    const film = m && library.file(m[1]);
    if (film) {
      const range = parseRange(req.headers.range, film.size);
      if (range === 'bad') {
        res.writeHead(416, { ...COMMON, 'Content-Range': `bytes */${film.size}` });
        return res.end();
      }
      const headers = { ...COMMON, 'Content-Type': film.mime, 'Accept-Ranges': 'bytes' };
      let opts;
      if (range) {
        headers['Content-Range'] = `bytes ${range.start}-${range.end}/${film.size}`;
        headers['Content-Length'] = range.end - range.start + 1;
        opts = { start: range.start, end: range.end };
        res.writeHead(206, headers);
      } else {
        headers['Content-Length'] = film.size;
        res.writeHead(200, headers);
      }
      if (head) return res.end();
      return pipeline(fs.createReadStream(film.path, opts), res, () => {});
    }

    res.writeHead(404, COMMON);
    res.end();
  });
}

function listen(server, port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server.address().port));
  });
}

module.exports = { createServer, listen, parseRange };
