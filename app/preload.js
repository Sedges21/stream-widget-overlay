const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  onState: fn => ipcRenderer.on('state', (_e, s) => fn(s)),
  onName: fn => ipcRenderer.on('name', (_e, n) => fn(n)),
  onInset: fn => ipcRenderer.on('inset', (_e, v) => fn(v)),
  onMode: fn => ipcRenderer.on('mode', (_e, m) => fn(m)),
  setUrl: (id, u) => ipcRenderer.invoke('set-url', id, u),
  set: (id, k, v) => ipcRenderer.send('set', id, k, v),
  peek: on => ipcRenderer.send('peek', on),
  listenKey: on => ipcRenderer.send('hotkey-listen', on),
  setKey: (n, a) => ipcRenderer.invoke('hotkey-set', n, a),
  resetKeys: () => ipcRenderer.send('hotkey-reset'),
  preset: (act, name) => ipcRenderer.send('preset', act, name),
  appSet: (k, v) => ipcRenderer.send('app-set', k, v),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  drag: m => ipcRenderer.send('drag', m),
  cmd: (c, id) => ipcRenderer.send('cmd', c, id)
});
