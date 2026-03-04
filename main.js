const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const DesktopBrainApp = require('./src/core/app');

let mainWindow = null;
let brainApp = null;

const isDev = process.argv.includes('--dev');

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1160,
        height: 760,
        minWidth: 1024,
        minHeight: 640,
        title: 'HelpQLVB Desktop Brain',
        icon: path.join(__dirname, 'assets', 'icon.ico'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
        backgroundColor: '#0b1220',
        show: false,
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        if (isDev) {
            mainWindow.webContents.openDevTools({ mode: 'detach' });
        }
    });

    mainWindow.loadFile(path.join(__dirname, 'src', 'renderer', 'desktop.html'));
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function setupIpcHandlers() {
    ipcMain.handle('brain:getStatus', async () => brainApp.getStatus());

    ipcMain.handle('brain:getLogs', async () => brainApp.getRecentLogs());

    ipcMain.handle('brain:getPairingInfo', async () => ({
        port: brainApp.getControlPort(),
        token: brainApp.getPairingToken(),
    }));

    ipcMain.handle('brain:openStorageFolder', async () => {
        const folder = brainApp.getStoragePath();
        await shell.openPath(folder);
        return { success: true, folder };
    });

    ipcMain.handle('brain:rotateToken', async () => {
        const token = await brainApp.rotatePairingToken();
        return { success: true, token };
    });
}

app.whenReady().then(async () => {
    brainApp = new DesktopBrainApp({
        appName: 'HelpQLVB',
        userDataPath: app.getPath('userData'),
    });

    await brainApp.start();
    setupIpcHandlers();
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', async () => {
    if (process.platform !== 'darwin') {
        if (brainApp) {
            await brainApp.stop();
        }
        app.quit();
    }
});

app.on('before-quit', async () => {
    if (brainApp) {
        await brainApp.stop();
    }
});
