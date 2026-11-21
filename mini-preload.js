const { contextBridge, ipcRenderer } = require('electron');

// Mini panel için dar bir köprü: sadece okuma, sabitleme ve pencere düğmeleri.
contextBridge.exposeInMainWorld('miniPanel', {
    get: () => ipcRenderer.invoke('mini-panel-get'),
    setPinned: (pinned) => ipcRenderer.invoke('mini-panel-set-pinned', pinned),
    onSnapshot: (callback) => ipcRenderer.on('mini-panel-snapshot', (event, snapshot) => callback(snapshot)),
    close: () => ipcRenderer.send('mini-panel-close'),
    minimize: () => ipcRenderer.send('mini-panel-minimize'),
    focusMain: () => ipcRenderer.send('mini-panel-focus-main'),
});
