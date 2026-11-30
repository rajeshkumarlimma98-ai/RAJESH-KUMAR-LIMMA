const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProc = null;

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    title: 'Pharma Business Intelligence & Stock Manager',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  const userDataDir = path.join(app.getPath('userData'), 'pharma-data');
  const serverPort = 3456;
  const serverEntry = path.join(__dirname, '..', 'server.ts');

  serverProc = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(serverPort),
      PHARMA_DATA_DIR: userDataDir,
    },
    stdio: 'inherit',
  });

  setTimeout(() => {
    createWindow(serverPort);
  }, 1200);
});

app.on('window-all-closed', () => {
  if (serverProc) {
    serverProc.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
