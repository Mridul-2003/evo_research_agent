const { contextBridge, ipcRenderer } = require('electron');

function streamResearch(request, onEvent) {
  const requestId = `${Date.now()}-${Math.random()}`;
  const listener = (_, message) => {
    if (message.requestId !== requestId) return;
    onEvent(message.event);
    if (['done', 'error'].includes(message.event.type)) ipcRenderer.removeListener('research:stream:event', listener);
  };
  ipcRenderer.on('research:stream:event', listener);
  ipcRenderer.send('research:stream', { requestId, request });
  return () => ipcRenderer.removeListener('research:stream:event', listener);
}

contextBridge.exposeInMainWorld('researchAgent', {
  send: payload => ipcRenderer.invoke('research:chat', payload),
  reset: payload => ipcRenderer.invoke('research:reset', payload),
  health: () => ipcRenderer.invoke('research:health'),
  stream: streamResearch
});
