const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron'), fs = require('fs'), path = require('path');
const { autoUpdater } = require('electron-updater');
let win, ready = false, pending = null;
const pdfArg = a => a.slice(1).find(x => /\.pdf$/i.test(x) && fs.existsSync(x));
const send = f => { if (!f) return; if (!ready) { pending = f; return; } try { win.webContents.send('open', { name: path.basename(f), bytes: fs.readFileSync(f) }); } catch { dialog.showErrorBox('Fjærem PDF', 'Klarte ikke å lese filen.'); } };
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, argv, cwd) => { if (win?.isMinimized()) win.restore(); win?.focus(); send(pdfArg(argv.map((a, i) => i && !path.isAbsolute(a) ? path.resolve(cwd, a) : a))); });
  app.whenReady().then(() => {
    win = new BrowserWindow({ width: 1400, height: 900, minWidth: 420, minHeight: 400, icon: path.join(__dirname, 'app-ikon-256.png'), backgroundColor: '#0a2e38', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.removeMenu(); win.maximize(); win.loadFile('index.html');
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.webContents.on('will-prevent-unload', e => { if (dialog.showMessageBoxSync(win, { type: 'question', title: 'Fjærem PDF', message: 'Du har endringer som ikke er lagret.', buttons: ['Lukk uten å lagre', 'Avbryt'], defaultId: 1, cancelId: 1 }) === 0) e.preventDefault(); });
  });
  app.on('window-all-closed', () => app.quit());
  ipcMain.on('ready', () => { ready = true; send(pending || pdfArg(process.argv)); pending = null; });
  // Oppdatering: ser etter ny versjon på GitHub, laster ned i bakgrunnen og installerer når brukeren vil (eller ved avslutning).
  let status = { s: 'idle' }; const tell = x => { status = x; if (win && !win.isDestroyed()) win.webContents.send('update', x); };
  autoUpdater.logger = null; autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', i => tell({ s: 'loading', v: i.version, p: 0 })); autoUpdater.on('download-progress', p => tell({ s: 'loading', v: status.v, p: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', i => tell({ s: 'ready', v: i.version })); autoUpdater.on('error', () => tell({ s: 'error' }));
  const check = async () => { if (status.s === 'ready' || status.s === 'loading') return status; try { const r = await autoUpdater.checkForUpdates(); if (!r) return { s: 'error' }; return r.isUpdateAvailable ? status : { s: 'latest' }; } catch { return { s: 'error' }; } };
  ipcMain.handle('version', () => app.getVersion()); ipcMain.handle('check', check); ipcMain.on('restart', () => { if (status.s === 'ready') autoUpdater.quitAndInstall(true, true); });
  app.whenReady().then(() => setTimeout(check, 5000));
  // Utskrift: arkene kommer ferdig tegnet, og skrives ut i nøyaktig papirstørrelse.
  let pdir = null, pn = 0; const os = require('os'), clean = () => { if (pdir) fs.rmSync(pdir, { recursive: true, force: true }); pdir = null; };
  ipcMain.handle('printers', () => win.webContents.getPrintersAsync().then(l => l.map(p => ({ name: p.name, displayName: p.displayName }))));
  ipcMain.handle('printBegin', () => { clean(); pdir = fs.mkdtempSync(path.join(os.tmpdir(), 'fjpdf-')); pn = 0; });
  ipcMain.handle('printPage', (_, b) => { if (pdir) fs.writeFileSync(path.join(pdir, ++pn + '.png'), Buffer.from(b)); });
  ipcMain.handle('printGo', async (_, o) => { const w = +o.w, h = +o.h; if (!pdir || !(w > 0 && h > 0)) return 'ingen ark';
    fs.writeFileSync(path.join(pdir, 'ark.html'), `<!DOCTYPE html><style>@page{size:${w}mm ${h}mm;margin:0}*{margin:0;padding:0}img{display:block;width:${w}mm;height:${h}mm;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}</style>` + Array.from({ length: pn }, (_, i) => `<img src="${i + 1}.png">`).join(''));
    const pw = new BrowserWindow({ show: false, parent: win, webPreferences: { sandbox: true, contextIsolation: true } });
    try { await pw.loadFile(path.join(pdir, 'ark.html')); await pw.webContents.executeJavaScript('Promise.all([...document.images].map(i=>i.decode()))'); const po = { silent: !!o.dev, printBackground: true, margins: { marginType: 'none' }, pageSize: { width: Math.round(w * 1000), height: Math.round(h * 1000) }, copies: +o.copies || 1, color: o.color !== false, duplexMode: ['simplex', 'longEdge', 'shortEdge'].includes(o.dup) ? o.dup : 'simplex', ...(o.dev ? { deviceName: String(o.dev) } : {}) };
      return await new Promise(r => pw.webContents.print(po, (ok, why) => r(ok ? '' : why || 'ukjent feil'))); } catch (e) { return e.message; } finally { pw.destroy(); clean(); } });
  app.on('will-quit', clean);
  ipcMain.handle('saveMany', async (_, files) => { const r = await dialog.showOpenDialog(win, { title: 'Velg mappe for filene', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return false; const names = files.map(f => path.basename(f.name)), dup = names.filter(n => fs.existsSync(path.join(r.filePaths[0], n)));
    if (dup.length && dialog.showMessageBoxSync(win, { type: 'question', message: `${dup.length} filer med samme navn finnes i mappen.`, buttons: ['Erstatt', 'Avbryt'], defaultId: 1, cancelId: 1 }) !== 0) return false;
    try { files.forEach((f, i) => fs.writeFileSync(path.join(r.filePaths[0], names[i]), Buffer.from(f.bytes))); return true; } catch { dialog.showErrorBox('Filene ble ikke lagret', 'Er en av dem åpen i et annet program?'); return false; } });
  ipcMain.handle('save', async (_, bytes, name) => { const ext = path.extname(name).slice(1); const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (r.canceled) return false;
    try { fs.writeFileSync(r.filePath, Buffer.from(bytes)); return true; } catch { dialog.showErrorBox('Filen ble ikke lagret', 'Er den åpen i et annet program? Lukk den og prøv igjen.'); return false; } });
}
