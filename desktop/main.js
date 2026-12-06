const { app, BrowserWindow, dialog, ipcMain, session } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const apiUrl = process.env.RESEARCH_API_URL || 'http://127.0.0.1:8765';
const pythonDefault = process.platform === 'win32'
  ? path.join(projectRoot, '.venv', 'Scripts', 'python.exe')
  : path.join(projectRoot, '.venv', 'bin', 'python');
const pythonPath = process.env.RESEARCH_PYTHON || pythonDefault;
let backend;

async function apiRequest(route, payload) {
  const response = await fetch(`${apiUrl}${route}`, {
    method: payload ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || `API returned ${response.status}`);
  return data;
}

function emitSseBlock(webContents, requestId, block) {
  const data = block.split('\n').find(line => line.startsWith('data:'))?.slice(5).trim();
  if (!data || webContents.isDestroyed()) return;
  webContents.send('research:stream:event', { requestId, event: JSON.parse(data) });
}

async function streamChat(webContents, requestId, payload) {
  try {
    const response = await fetch(`${apiUrl}/chat/stream`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error((await response.json()).detail || `API returned ${response.status}`);
    await forwardSse(response.body.getReader(), webContents, requestId);
  } catch (error) {
    if (!webContents.isDestroyed()) webContents.send('research:stream:event', { requestId, event: { type: 'error', message: error.message } });
  }
}

async function forwardSse(reader, webContents, requestId) {
  const decoder = new TextDecoder();
  let pending = '';
  while (true) {
    const { value, done } = await reader.read();
    pending += decoder.decode(value || new Uint8Array(), { stream: !done });
    const blocks = pending.split('\n\n');
    pending = blocks.pop();
    blocks.forEach(block => emitSseBlock(webContents, requestId, block));
    if (done) { if (pending) emitSseBlock(webContents, requestId, pending); return; }
  }
}

async function waitForApi() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try { await apiRequest('/health'); return; } catch { await new Promise(resolve => setTimeout(resolve, 500)); }
  }
  throw new Error('Research API did not start. Check Ollama and the Python environment.');
}

async function startBackend() {
  if (process.env.RESEARCH_API_URL) { await waitForApi(); return; }
  try { await apiRequest('/health'); return; } catch {}
  backend = spawn(pythonPath, ['main.py'], {
    cwd: projectRoot,
    env: { ...process.env, API_HOST: '127.0.0.1', API_PORT: '8765' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  backend.stdout.on('data', chunk => console.log(`[research-api] ${chunk}`));
  backend.stderr.on('data', chunk => console.error(`[research-api] ${chunk}`));
  backend.on('error', error => console.error('Could not launch research API:', error));
  await waitForApi();
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 620,
    title: 'EVO Research',
    backgroundColor: '#080d19',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
}

function configurePermissions() {
  session.defaultSession.setPermissionRequestHandler((_, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
}

ipcMain.handle('research:chat', (_, payload) => apiRequest('/chat', payload));
ipcMain.handle('research:reset', (_, payload) => apiRequest('/chat/reset', payload));
ipcMain.handle('research:health', () => apiRequest('/health'));
ipcMain.on('research:stream', (event, payload) => streamChat(event.sender, payload.requestId, payload.request));

app.whenReady().then(async () => {
  try { configurePermissions(); await startBackend(); createWindow(); }
  catch (error) { dialog.showErrorBox('Research Agent could not start', error.message); app.quit(); }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => backend?.kill());
