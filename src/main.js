const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const { ConfigStore } = require('./config');
const { TelegramStorage } = require('./telegramClient');
const { SyncEngine } = require('./syncEngine');
const { WebDavServer } = require('./webdavServer');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let shownTrayHint = false;
let mountedDriveLetter = null;

let configStore = null;
let tg = null;
let syncEngine = null;
let webdav = null;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function sendToUI(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function logMessage(message, level = 'info') {
  sendToUI('app:log', {
    time: new Date().toLocaleTimeString(),
    level,
    message
  });
}

function getLogoPath() {
  return path.join(__dirname, 'assets', 'logo.png');
}

function createWindow(startHidden = false) {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 540,
    minWidth: 420,
    minHeight: 500,
    resizable: false,
    show: !startHidden,
    backgroundColor: '#0a0a0c',
    title: 'TeleVault',
    icon: getLogoPath(),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0a0a0c',
      symbolColor: '#a1a1aa',
      height: 38
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      if (!shownTrayHint && tray) {
        shownTrayHint = true;
        tray.displayBalloon({
          title: 'TeleVault',
          content: 'Running in the background. Your cloud drive and sync remain active.'
        });
      }
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(getLogoPath()).resize({ width: 16, height: 16 });

  tray = new Tray(icon);
  tray.setToolTip('TeleVault — Telegram Cloud Drive');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open TeleVault',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Open Vault Folder',
      click: () => {
        const cfg = configStore.loadConfig();
        fs.mkdirSync(cfg.driveFolder, { recursive: true });
        shell.openPath(cfg.driveFolder);
      }
    },
    { type: 'separator' },
    {
      label: 'Quit TeleVault',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function runCmd(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        return reject(new Error((stderr || stdout || err.message).trim()));
      }
      resolve((stdout || '').trim());
    });
  });
}

async function isDriveLetterInUse(letter) {
  const driveRoot = `${letter}\\`;
  if (fs.existsSync(driveRoot)) return true;
  try {
    const substOut = await runCmd('subst', []);
    if (substOut.toUpperCase().includes(`${letter}\\: =>`)) return true;
  } catch (_) {}
  try {
    const netOut = await runCmd('net', ['use']);
    if (netOut.toUpperCase().includes(letter)) return true;
  } catch (_) {}
  return false;
}

async function isMountedToOurFolder(letter, folder) {
  try {
    const substOut = await runCmd('subst', []);
    const targetPrefix = `${letter.toUpperCase()}\\: => `;
    const line = substOut
      .split(/\r?\n/)
      .find((l) => l.trim().toUpperCase().startsWith(targetPrefix));
    if (line) {
      const mappedPath = line.slice(line.indexOf('=>') + 2).trim();
      return path.resolve(mappedPath).toLowerCase() === path.resolve(folder).toLowerCase();
    }
  } catch (_) {}
  return false;
}

async function mountDriveLetter(driveLetter) {
  if (process.platform !== 'win32') {
    throw new Error('Drive letter mounting is only supported on Windows.');
  }
  const cfg = configStore.loadConfig();
  const folder = syncEngine.getDriveFolder();
  const clean = (driveLetter || cfg.driveLetter || 'T:').toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) {
    throw new Error('Invalid drive letter. Enter a letter from A to Z.');
  }
  const letter = `${clean[0]}:`;

  // Already mounted to our Vault folder — treat as success
  if (await isMountedToOurFolder(letter, folder)) {
    mountedDriveLetter = letter;
    configStore.saveConfig({ driveLetter: letter });
    sendToUI('drive:status', { mounted: true, letter });
    logMessage(`TeleVault drive already mounted at ${letter}`, 'success');
    return letter;
  }

  // If letter is already in use by another drive/share, fail with a clear message
  if (await isDriveLetterInUse(letter)) {
    throw new Error(`Drive ${letter} is already in use. Choose another letter (e.g. V:) in Settings or unmount ${letter} first.`);
  }

  try {
    await runCmd('subst', [letter, folder]);
  } catch (substErr) {
    try {
      if (!webdav.isRunning()) {
        await webdav.start(cfg.webdavPort);
      }
      const url = `http://127.0.0.1:${webdav.port}/`;
      await runCmd('net', ['use', letter, url, '/persistent:no']);
    } catch (netErr) {
      const msg = netErr.message || substErr.message || 'Unknown mount error';
      if (msg.includes('85') || msg.toLowerCase().includes('already in use')) {
        throw new Error(`Drive ${letter} is already in use. Choose another letter (e.g. V:) in Settings.`);
      }
      throw new Error(`Could not mount ${letter}: ${msg}`);
    }
  }

  mountedDriveLetter = letter;
  configStore.saveConfig({ driveLetter: letter });
  sendToUI('drive:status', { mounted: true, letter });
  logMessage(`Mounted TeleVault drive at ${letter}`, 'success');
  return letter;
}

async function unmountDriveLetter(driveLetter) {
  if (process.platform !== 'win32') return false;
  const letter = (driveLetter || mountedDriveLetter || 'T:').toUpperCase().replace(/[^A-Z]/g, '') + ':';
  try {
    await runCmd('subst', [letter, '/D']);
  } catch (_) {
    try {
      await runCmd('net', ['use', letter, '/delete', '/y']);
    } catch (err) {
      throw err;
    }
  }
  if (mountedDriveLetter === letter) {
    mountedDriveLetter = null;
  }
  sendToUI('drive:status', { mounted: false, letter });
  logMessage(`Unmounted drive ${letter}`);
  return true;
}

function applyStartupSetting(enabled) {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: exePath,
      args: ['--hidden']
    });
  }
}

async function initBackend() {
  configStore = new ConfigStore(app.getPath('userData'));
  tg = new TelegramStorage((msg, level) => logMessage(msg, level));
  syncEngine = new SyncEngine(configStore, tg);
  webdav = new WebDavServer(() => syncEngine.getDriveFolder(), (msg, level) => logMessage(msg, level));

  syncEngine.on('log', (entry) => sendToUI('app:log', entry));
  syncEngine.on('state', (state) => sendToUI('sync:state', state));
  syncEngine.on('indexUpdated', (files) => sendToUI('sync:files', files));

  const cfg = configStore.loadConfig();
  fs.mkdirSync(cfg.driveFolder, { recursive: true });
  applyStartupSetting(cfg.runAtStartup);

  if (cfg.webdavEnabled) {
    try {
      await webdav.start(cfg.webdavPort);
    } catch (err) {
      logMessage(`WebDAV port ${cfg.webdavPort} busy (${err.message}); continuing with local sync.`, 'error');
    }
  }

  if (cfg.autoMountDrive) {
    try {
      await mountDriveLetter(cfg.driveLetter);
    } catch (err) {
      logMessage(`Auto-mount ${cfg.driveLetter} skipped: ${err.message}`, 'error');
    }
  }

  if (cfg.apiId && cfg.apiHash && cfg.sessionString) {
    try {
      const res = await tg.connectWithSession(cfg.apiId, cfg.apiHash, cfg.sessionString);
      sendToUI('tg:status', { connected: true, user: res.user });
      if (cfg.autoStartSync) {
        syncEngine.startWatching();
      }
    } catch (err) {
      logMessage(`Auto-connect failed: ${err.message}`, 'error');
      sendToUI('tg:status', { connected: false, user: null });
    }
  }
}

function registerIpc() {
  ipcMain.handle('app:getInitialState', () => {
    const cfg = configStore.loadConfig();
    return {
      config: {
        ...cfg,
        hasSession: Boolean(cfg.sessionString)
      },
      connected: tg.isConnected(),
      user: tg.user ? tg.formatUserObject(tg.user) : null,
      webdavRunning: webdav.isRunning(),
      webdavPort: webdav.port,
      driveMounted: Boolean(mountedDriveLetter),
      mountedDriveLetter: mountedDriveLetter || cfg.driveLetter || 'T:',
      syncState: {
        watching: syncEngine.running,
        queueLength: syncEngine.queue.length,
        activeTask: syncEngine.activeTask,
        stats: syncEngine.getStats()
      },
      files: syncEngine.getFilesList()
    };
  });

  ipcMain.handle('config:save', async (_e, partial) => {
    const updated = configStore.saveConfig(partial);
    fs.mkdirSync(updated.driveFolder, { recursive: true });
    if (Object.prototype.hasOwnProperty.call(partial, 'runAtStartup')) {
      applyStartupSetting(updated.runAtStartup);
    }
    if (syncEngine.running) {
      syncEngine.startWatching();
    }
    return updated;
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Local Cloud Drive Folder'
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:pickFiles', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      title: 'Add Files to TeleVault'
    });
    if (res.canceled || !res.filePaths.length) return 0;
    return syncEngine.importExternalFiles(res.filePaths);
  });

  ipcMain.handle('drive:getLetters', async () => {
    const letters = [];
    const cfg = configStore.loadConfig();
    const preferred = (mountedDriveLetter || cfg.driveLetter || 'T:').toUpperCase();
    for (let code = 68; code <= 90; code++) { // D: through Z:
      const l = `${String.fromCharCode(code)}:`;
      const inUse = fs.existsSync(`${l}\\`);
      const isOurs = mountedDriveLetter === l;
      if (!inUse || isOurs || l === preferred) {
        letters.push({ letter: l, inUse: inUse && !isOurs, isOurs });
      }
    }
    return letters;
  });

  ipcMain.handle('shell:openDriveFolder', async () => {
    const folder = syncEngine.getDriveFolder();
    await shell.openPath(folder);
    return folder;
  });

  ipcMain.handle('shell:revealFile', (_e, relPath) => {
    const folder = syncEngine.getDriveFolder();
    const fullPath = path.join(folder, ...relPath.split('/'));
    if (fs.existsSync(fullPath)) {
      shell.showItemInFolder(fullPath);
      return true;
    }
    return false;
  });

  ipcMain.handle('shell:openExternal', async (_e, url) => {
    await shell.openExternal(url);
  });

  ipcMain.handle('tg:startAuth', async (_e, { apiId, apiHash, phoneNumber }) => {
    configStore.saveConfig({ apiId, apiHash });
    const result = await tg.startInteractiveAuth({
      apiId,
      apiHash,
      phoneNumber,
      onNeedCode: () => sendToUI('tg:authStep', { step: 'code' }),
      onNeedPassword: () => sendToUI('tg:authStep', { step: 'password' })
    });
    configStore.saveConfig({ sessionString: result.sessionString });
    sendToUI('tg:status', { connected: true, user: result.user });
    syncEngine.startWatching();
    return result.user;
  });

  ipcMain.handle('tg:submitCode', (_e, code) => tg.submitCode(code));
  ipcMain.handle('tg:submitPassword', (_e, password) => tg.submitPassword(password));
  ipcMain.handle('tg:cancelAuth', () => tg.cancelAuth());

  ipcMain.handle('tg:logout', async () => {
    syncEngine.stopWatching();
    await tg.disconnect();
    configStore.saveConfig({ sessionString: '' });
    sendToUI('tg:status', { connected: false, user: null });
    logMessage('Signed out of Telegram.');
    return true;
  });

  ipcMain.handle('tg:listChats', async () => {
    return tg.listTargetChats();
  });

  ipcMain.handle('sync:toggleWatch', (_e, enabled) => {
    if (enabled) {
      syncEngine.startWatching();
    } else {
      syncEngine.stopWatching();
    }
    return syncEngine.running;
  });

  ipcMain.handle('sync:scanNow', async () => {
    await syncEngine.scanAndSyncLocal();
    return true;
  });

  ipcMain.handle('sync:pullMissing', async () => {
    return syncEngine.pullMissingFromTelegram();
  });

  ipcMain.handle('sync:downloadFile', async (_e, relPath) => {
    return syncEngine.downloadSingleFile(relPath);
  });

  ipcMain.handle('sync:deleteFile', async (_e, relPath) => {
    return syncEngine.deleteFileFromVault(relPath);
  });

  ipcMain.handle('sync:importFiles', (_e, filePaths) => {
    return syncEngine.importExternalFiles(filePaths);
  });

  ipcMain.handle('sync:backupIndex', async () => {
    return syncEngine.backupIndex();
  });

  ipcMain.handle('sync:restoreIndex', async () => {
    return syncEngine.restoreIndex();
  });

  ipcMain.handle('webdav:toggle', async (_e, { enabled, port }) => {
    configStore.saveConfig({ webdavEnabled: enabled, webdavPort: port });
    if (enabled) {
      await webdav.start(port);
    } else {
      await webdav.stop();
    }
    return webdav.isRunning();
  });

  ipcMain.handle('drive:mount', async (_e, driveLetter) => {
    const letter = await mountDriveLetter(driveLetter);
    await shell.openPath(`${letter}\\`);
    return letter;
  });

  ipcMain.handle('drive:unmount', async (_e, driveLetter) => {
    return unmountDriveLetter(driveLetter);
  });
}

if (gotTheLock) {
  app.whenReady().then(async () => {
    const startHidden = process.argv.includes('--hidden');
    registerIpc();
    createWindow(startHidden);
    createTray();
    await initBackend();
  });
}

app.on('before-quit', async () => {
  isQuitting = true;
  if (syncEngine) syncEngine.stopWatching();
  if (webdav) await webdav.stop();
  if (tg) await tg.disconnect();
});

app.on('activate', () => {
  if (mainWindow) {
    mainWindow.show();
  }
});
