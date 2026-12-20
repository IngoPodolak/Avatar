// Brücke zwischen der Avatar-Seite aus Home Assistant und der App. Nur diese Funktionen sind erreichbar.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('AvatarHost', {
  config: () => ipcRenderer.invoke('page:config'),
  token: () => ipcRenderer.invoke('page:token'),
  wake: () => ipcRenderer.invoke('page:wake'),
  state: (s) => ipcRenderer.send('page:state', String(s)),
  hit: (on) => ipcRenderer.send('page:hit', !!on),
  face: (url) => ipcRenderer.send('page:face', String(url)),
});
