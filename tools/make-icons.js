/*
 * 生成应用图标和托盘图标。
 * 用法：npm run icons
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const targets = [
  ['app', path.join(root, 'build', 'icon.png')],
  ['tray', path.join(root, 'assets', 'tray.png')],
  ['tray2x', path.join(root, 'assets', 'tray@2x.png')]
];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 600, height: 600 });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') console.log('[page]', e.message);
  });
  await win.loadFile(path.join(__dirname, 'icons.html'));
  const result = await win.webContents.executeJavaScript('window.__icons()');
  for (const [key, file] of targets) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(result[key].split(',')[1], 'base64'));
    console.log('wrote', path.relative(root, file));
  }
  app.quit();
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
