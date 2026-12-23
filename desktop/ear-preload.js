const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ear', {
  onOrder: (cb) => ipcRenderer.on('ear:order', (_e, c) => cb(c)),
  ready: () => ipcRenderer.send('ear:ready'),
  state: (s, x) => ipcRenderer.send('ear:state', String(s), String(x)),
  heard: (score) => ipcRenderer.send('ear:heard', Number(score)),
});
