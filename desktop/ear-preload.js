const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ear', {
  onOrder: (cb) => ipcRenderer.on('ear:order', (_e, c) => cb(c)),
  ready: () => ipcRenderer.send('ear:ready'),
  state: (s, x) => ipcRenderer.send('ear:state', String(s), String(x)),
  level: (v, mic) => ipcRenderer.send('ear:level', Number(v), mic == null ? null : String(mic)),
  heard: (score, loud) => ipcRenderer.send('ear:heard', Number(score), Number(loud)),
});
