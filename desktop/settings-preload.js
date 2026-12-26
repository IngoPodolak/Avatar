const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  get: () => ipcRenderer.invoke('set:get'),
  save: (patch) => ipcRenderer.invoke('set:save', patch),
  login: (url) => ipcRenderer.invoke('set:login', url),
  logout: () => ipcRenderer.invoke('set:logout'),
  run: (what) => ipcRenderer.invoke('set:run', what),
  keys: (on) => ipcRenderer.invoke('set:keys', on),
  onLevel: (cb) => ipcRenderer.on('set:level', (_e, d) => cb(d)),
  onChange: (cb) => ipcRenderer.on('set:change', (_e, d) => cb(d)),
});
