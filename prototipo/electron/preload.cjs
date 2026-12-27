const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('prototipo', {
  evento: (nome, dados) => ipcRenderer.send('evento', nome, dados),
});
