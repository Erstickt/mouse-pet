/*
 * 开发工具：把所有皮肤 × 表情、动作姿势渲染成 PNG，用来检查画得对不对。
 * 用法：npm run render   → 输出到 .tmp/
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const outDir = path.join(__dirname, '..', '.tmp');

app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const win = new BrowserWindow({ show: false, width: 1400, height: 1000 });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log('[page]', e.message);
  });
  await win.loadFile(path.join(__dirname, 'poses.html'));
  const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const result = await win.webContents.executeJavaScript('window.__renderAll()');
  for (const name of Object.keys(result)) {
    if (only.length && !only.includes(name)) continue;
    const file = path.join(outDir, 'poses-' + name + '.png');
    fs.writeFileSync(file, Buffer.from(result[name].split(',')[1], 'base64'));
    console.log('wrote', file);
  }
  app.quit();
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
