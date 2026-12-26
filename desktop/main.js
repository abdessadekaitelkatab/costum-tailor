// COSTUM TAILOR for macOS and Windows: opens the live site in a dedicated window.
// Pages of the site stay in the app; any other link opens in the default browser.
const path = require('path');
const { app, BrowserWindow, shell, Menu } = require('electron');
const { siteUrl, startPath } = require('./config.json');
const SITE = new URL(siteUrl);
const isMac = process.platform === 'darwin';

function isOwn(url) {
  try { return new URL(url).origin === SITE.origin; } catch { return false; }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 900, minHeight: 600,
    title: 'COSTUM TAILOR', backgroundColor: '#F5F2EC',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, plugins: true }, // plugins: built-in PDF viewer for receipts
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOwn(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isOwn(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  // Receipts saved from the app go straight to Downloads and are shown in Finder / File Explorer (ready to drop into WhatsApp).
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSavePath(path.join(app.getPath('downloads'), item.getFilename()));
    item.once('done', (_ev, state) => { if (state === 'completed') shell.showItemInFolder(item.getSavePath()); });
  });
  win.loadURL(new URL(startPath, SITE).toString());
}

// Clicking the shortcut again brings the open window back instead of starting a second copy.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    isMac ? { role: 'appMenu' } : { label: 'Fichier', submenu: [{ role: 'quit', label: 'Quitter' }] }, { role: 'editMenu' },
    { label: 'Affichage', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Navigation', submenu: [
      { label: 'Retour', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: (_, w) => w?.webContents.navigationHistory.goBack() },
      { label: 'Suivant', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: (_, w) => w?.webContents.navigationHistory.goForward() },
      { label: 'Administration', accelerator: 'CmdOrCtrl+Shift+A', click: (_, w) => w?.loadURL(new URL('/fr/admin', SITE).toString()) },
      { label: 'Atelier', accelerator: 'CmdOrCtrl+Shift+W', click: (_, w) => w?.loadURL(new URL('/fr/workshop', SITE).toString()) },
    ] },
    { role: 'windowMenu' },
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
