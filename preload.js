const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('brainApi', {
    getStatus: () => ipcRenderer.invoke('brain:getStatus'),
    getLogs: () => ipcRenderer.invoke('brain:getLogs'),
    getPairingInfo: () => ipcRenderer.invoke('brain:getPairingInfo'),
    rotateToken: () => ipcRenderer.invoke('brain:rotateToken'),
    openStorageFolder: () => ipcRenderer.invoke('brain:openStorageFolder'),
});
