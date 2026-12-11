'use strict';
// Biblioteca de filme: fișierele sunt copiate în folderul aplicației sub nume generate (id),
// deci numele alese de utilizator nu ajung niciodată într-o cale de fișier.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const TYPES = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
};
const ID_RE = /^[0-9a-f]{16}$/;

class Library {
  constructor(dir) {
    this.dir = dir;
    this.indexPath = path.join(dir, 'index.json');
    fs.mkdirSync(dir, { recursive: true });
    this.films = this._load();
  }

  _load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
      return Array.isArray(data) ? data.filter((f) => ID_RE.test(f.id)) : [];
    } catch {
      return [];
    }
  }

  async _save() {
    const tmp = this.indexPath + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(this.films, null, 2));
    await fsp.rename(tmp, this.indexPath);
  }

  // Lista publică: fără căi de fișiere.
  list() {
    return this.films
      .map(({ id, title, description, size, added }) => ({ id, title, description, size, added }))
      .sort((a, b) => b.added - a.added);
  }

  async add({ sourcePath, title, description }) {
    title = String(title || '').trim();
    description = String(description || '').trim();
    if (!title) throw new Error('Scrie un titlu.');
    if (title.length > 200) throw new Error('Titlul e prea lung (maxim 200 de caractere).');
    if (description.length > 2000) throw new Error('Descrierea e prea lungă (maxim 2000 de caractere).');

    const ext = path.extname(String(sourcePath || '')).toLowerCase();
    if (!TYPES[ext]) {
      throw new Error('Format neacceptat. Folosește .mp4, .webm, .m4v sau .ogv (alte formate se convertesc cu ffmpeg).');
    }
    const st = await fsp.stat(sourcePath).catch(() => null);
    if (!st || !st.isFile()) throw new Error('Fișierul nu există.');

    const id = crypto.randomBytes(8).toString('hex');
    const file = id + ext;
    const dest = path.join(this.dir, file);
    await fsp.copyFile(sourcePath, dest, fs.constants.COPYFILE_EXCL);

    const film = { id, title, description, file, mime: TYPES[ext], size: st.size, added: Date.now() };
    this.films.push(film);
    try {
      await this._save();
    } catch (e) {
      this.films.pop();
      await fsp.rm(dest, { force: true });
      throw e;
    }
    return film.id;
  }

  async remove(id) {
    const film = this.films.find((f) => f.id === id);
    if (!film) throw new Error('Filmul nu există.');
    this.films = this.films.filter((f) => f.id !== id);
    await this._save();
    await fsp.rm(path.join(this.dir, film.file), { force: true });
  }

  // Doar id-uri existente în index; nimic din intrare nu devine cale.
  file(id) {
    if (!ID_RE.test(String(id))) return null;
    const film = this.films.find((f) => f.id === id);
    if (!film) return null;
    return { path: path.join(this.dir, film.file), mime: film.mime, size: film.size };
  }
}

module.exports = { Library, TYPES };
