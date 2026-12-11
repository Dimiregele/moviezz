'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('cinema', {
  status: call('status'),
  onStatus: (cb) => ipcRenderer.on('status', (_e, s) => cb(s)),
  listFilms: call('films:list'),
  addFilm: call('films:add'),
  removeFilm: call('films:remove'),
  startHosting: call('host:start'),
  stopHosting: call('host:stop'),
  preview: call('host:preview'),
  openViewer: call('viewer:open'),
  copy: call('copy'),
});
