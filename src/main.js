/*
 * DSH Mouse Pet —— 主进程。
 *
 * 每块屏幕开一个透明、置顶、鼠标穿透的窗口，窗口里画绳子 + 猫；
 * 主进程负责：轮询鼠标位置、读写配置、加载自定义皮肤、托盘菜单。
 */
'use strict';

const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, screen, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const { createStore, BUILTIN_SKINS } = require('./shared/config.js');

// 用户数据目录的名字必须在 ready 之前定好
app.setName('dsh-mouse-pet');

const ASSETS = path.join(__dirname, '..', 'assets');
const E2E = process.env.DSH_PET_E2E || '';                       // 端到端测试目录，正常运行为空
const E2E_SECONDS = Number(process.env.DSH_PET_E2E_SECONDS || 25);

const overlays = new Map();   // displayId -> BrowserWindow
const state = {
  store: null, config: null, skin: undefined,
  displays: [], visible: true,
  tray: null, timer: null, watcher: null, hotkey: '',
  ignoreWatchUntil: 0, reports: {},
  settingsWin: null, menuCount: 0, popupMenu: null,
  e2eStart: 0, e2eLast: 0, lastShot: '', lastRightClick: '', lastLeftClick: '', lastOpenSettings: '',
  lastCloseMenu: '', lastCloseSettings: ''
};

/* ---------------- 窗口 ---------------- */

function displayInfo(d) {
  return { id: d.id, bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor };
}

function send(channel, a, b) {
  for (const win of overlays.values()) {
    if (!win.isDestroyed()) win.webContents.send(channel, a, b);
  }
}

function createOverlay(display) {
  const b = display.bounds;
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false,
    // 这个窗口永远不会是激活窗口：不加这个的话，按住猫之后的第一次点击会被系统当成"激活窗口"吞掉
    acceptsFirstMouse: true,
    enableLargerThanScreen: true,
    type: process.platform === 'darwin' ? 'panel' : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false
    }
  });
  win.__displayId = display.id;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', function () { if (state.visible) win.showInactive(); });
  win.on('render-process-gone', function (e, details) {
    console.error('[pet] 渲染进程退出：' + (details && details.reason));
  });
  overlays.set(display.id, win);
  return win;
}

function rebuildOverlays() {
  const displays = screen.getAllDisplays();
  state.displays = displays.map(displayInfo);
  const alive = new Set(displays.map(function (d) { return d.id; }));
  for (const [id, win] of overlays) {
    if (!alive.has(id)) { overlays.delete(id); win.destroy(); }
  }
  for (const d of displays) {
    const win = overlays.get(d.id);
    if (!win) createOverlay(d);
    else win.setBounds(d.bounds);
  }
  send('pet:displays', state.displays);
}

function setVisible(v) {
  state.visible = !!v;
  for (const win of overlays.values()) {
    if (win.isDestroyed()) continue;
    if (state.visible) win.showInactive(); else win.hide();
  }
  send('pet:visible', state.visible);
  refreshTray();
}

function toggleVisible() { setVisible(!state.visible); }

/* ---------------- 鼠标 ---------------- */

let lastX = NaN, lastY = NaN;

function readCursor() {
  if (E2E) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(E2E, 'cursor.json'), 'utf8'));
      if (typeof c.x === 'number' && typeof c.y === 'number') return c;
    } catch (e) { /* 没有就退回真实鼠标 */ }
  }
  const p = screen.getCursorScreenPoint();
  return { x: p.x, y: p.y };
}

// 测试用：在指定位置注入一次点击
function clickAt(x, y, button) {
  for (const win of overlays.values()) {
    if (win.isDestroyed()) continue;
    const b = win.getBounds();
    if (x < b.x || x >= b.x + b.width || y < b.y || y >= b.y + b.height) continue;
    try {
      win.webContents.sendInputEvent({ type: 'mouseDown', button: button, x: x - b.x, y: y - b.y });
      win.webContents.sendInputEvent({ type: 'mouseUp', button: button, x: x - b.x, y: y - b.y });
    } catch (e) { /* 页面还没准备好 */ }
    return;
  }
}

function tick() {
  const c = readCursor();
  if (c.x !== lastX || c.y !== lastY) {
    lastX = c.x; lastY = c.y;
    send('pet:cursor', c.x, c.y);
  }
  if (E2E) e2e(c);
}

/* ---------------- 端到端测试钩子（只有设了 DSH_PET_E2E 才生效） ---------------- */

function e2e(c) {
  const now = Date.now();
  if (now - state.e2eLast < 200) return;
  state.e2eLast = now;
  const status = {
    time: now, cursor: c, visible: state.visible,
    displays: state.displays, windows: Array.from(overlays.keys()),
    reports: state.reports, skin: state.config.cat.skin,
    clickable: Array.from(overlays.values()).filter(function (w) { return w.__clickable; })
      .map(function (w) { return w.__displayId; }),
    settingsOpen: !!(state.settingsWin && !state.settingsWin.isDestroyed()),
    menuCount: state.menuCount
  };
  try { fs.writeFileSync(path.join(E2E, 'status.json'), JSON.stringify(status)); } catch (e) { /* 忽略 */ }
  if (c.openSettings && c.openSettings !== state.lastOpenSettings) {
    state.lastOpenSettings = c.openSettings;
    openSettings();
  }
  if (c.rightclick && c.rightclick !== state.lastRightClick) {
    state.lastRightClick = c.rightclick;
    clickAt(c.x, c.y, 'right');
  }
  if (c.leftclick && c.leftclick !== state.lastLeftClick) {
    state.lastLeftClick = c.leftclick;
    clickAt(c.x, c.y, 'left');
  }
  if (c.closeMenu && c.closeMenu !== state.lastCloseMenu) {
    state.lastCloseMenu = c.closeMenu;
    if (state.popupMenu) {
      try { state.popupMenu.closePopup(); } catch (e) { /* 已经关了 */ }
      state.popupMenu = null;
    }
  }
  if (c.closeSettings && c.closeSettings !== state.lastCloseSettings) {
    state.lastCloseSettings = c.closeSettings;
    if (state.settingsWin && !state.settingsWin.isDestroyed()) state.settingsWin.close();
  }
  if (c.shot && c.shot !== state.lastShot) {
    state.lastShot = c.shot;
    if (c.shot === 'settings') {
      if (state.settingsWin && !state.settingsWin.isDestroyed()) {
        state.settingsWin.webContents.capturePage().then(function (img) {
          fs.writeFileSync(path.join(E2E, 'shot-settings.png'), img.toPNG());
        }).catch(function () { /* 忽略 */ });
      }
    } else {
      for (const [id, win] of overlays) {
        if (win.isDestroyed()) continue;
        win.webContents.capturePage().then(function (img) {
          fs.writeFileSync(path.join(E2E, 'shot-' + c.shot + '-' + id + '.png'), img.toPNG());
        }).catch(function () { /* 忽略 */ });
      }
    }
  }
  if (now - state.e2eStart > E2E_SECONDS * 1000) app.quit();
}

/* ---------------- 配置 ---------------- */

function resolveSkin(cfg) {
  const id = cfg.cat.skin;
  if (BUILTIN_SKINS[id]) return undefined;
  const custom = state.store.loadSkin(id);
  if (custom) return custom;
  console.error('[pet] 找不到皮肤 "' + id + '"，改用橘猫');
  cfg.cat.skin = 'orange';
  return undefined;
}

function applyConfig() {
  state.skin = resolveSkin(state.config);
  send('pet:config', state.config, state.skin);
  if (state.settingsWin && !state.settingsWin.isDestroyed()) {
    state.settingsWin.webContents.send('settings:config', state.config, skinList());
  }
  syncLoginItem();
  syncHotkey();
  refreshTray();
}

function skinList() {
  const list = Object.keys(BUILTIN_SKINS).map(function (id) {
    return { id: id, name: BUILTIN_SKINS[id].name, custom: false };
  });
  state.store.listSkins().forEach(function (s) { list.push({ id: s.id, name: s.name, custom: true }); });
  return list;
}

// 设置窗口：托盘菜单、右键菜单、命令行 --settings 都能打开
function openSettings() {
  if (state.settingsWin && !state.settingsWin.isDestroyed()) {
    state.settingsWin.show();
    state.settingsWin.focus();
    return;
  }
  // 内容比较长：屏幕矮就少显示一点，剩下的可以滚动
  const wa = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: 470, height: Math.max(520, Math.min(860, wa.height - 60)), title: '鼠标宠物设置',
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  win.once('ready-to-show', function () { win.show(); win.focus(); });
  win.on('closed', function () {
    state.settingsWin = null;
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
  });
  state.settingsWin = win;
  if (process.platform === 'darwin' && app.dock) app.dock.show();
}

function reloadConfig() {
  state.config = state.store.load();
  applyConfig();
}

let reloadTimer = null;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reloadConfig, 250);
}

function setConfig(id, value) {
  const keys = id.split('.');
  let o = state.config;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
  state.ignoreWatchUntil = Date.now() + 1000;
  try { state.store.save(state.config); } catch (e) { console.error('[pet] 保存配置失败：' + e.message); }
  applyConfig();
}

function syncLoginItem() {
  const want = !!state.config.pet.openAtLogin;
  try {
    if (app.getLoginItemSettings().openAtLogin !== want) app.setLoginItemSettings({ openAtLogin: want });
  } catch (e) { console.error('[pet] 设置开机自启失败：' + e.message); }
}

function syncHotkey() {
  const want = String(state.config.pet.hotkey || '').trim();
  if (want === state.hotkey) return;
  if (state.hotkey) { globalShortcut.unregister(state.hotkey); state.hotkey = ''; }
  if (!want) return;
  try {
    if (globalShortcut.register(want, toggleVisible)) state.hotkey = want;
    else console.error('[pet] 快捷键被占用：' + want);
  } catch (e) { console.error('[pet] 快捷键无效：' + want); }
}

/* ---------------- 托盘 ---------------- */

function skinMenu() {
  const items = Object.keys(BUILTIN_SKINS).map(function (id) {
    return {
      label: BUILTIN_SKINS[id].name + '（' + id + '）',
      type: 'radio', checked: state.config.cat.skin === id,
      click: function () { setConfig('cat.skin', id); }
    };
  });
  const custom = state.store.listSkins();
  if (custom.length) {
    items.push({ type: 'separator' });
    custom.forEach(function (s) {
      items.push({
        label: s.name + '（自定义）',
        type: 'radio', checked: state.config.cat.skin === s.id,
        click: function () { setConfig('cat.skin', s.id); }
      });
    });
  }
  items.push({ type: 'separator' });
  items.push({ label: '打开皮肤文件夹…', click: function () { shell.openPath(state.store.skinsDir); } });
  return items;
}

function radioList(label, id, values, current) {
  return {
    label: label,
    submenu: values.map(function (v) {
      return {
        label: v.label, type: 'radio', checked: Math.abs(current - v.value) < 1e-6,
        click: function () { setConfig(id, v.value); }
      };
    })
  };
}

function buildMenu() {
  const cfg = state.config;
  const cheeky = Math.round(cfg.behavior.cheeky);
  return Menu.buildFromTemplate([
    { label: 'DSH Mouse Pet', enabled: false },
    { type: 'separator' },
    { label: '打开设置…', click: openSettings },
    { label: '显示宠物', type: 'checkbox', checked: state.visible, click: toggleVisible },
    { label: '皮肤', submenu: skinMenu() },
    radioList('贱萌程度', 'behavior.cheeky', [
      { label: '0 · 乖（不闹、不说话）', value: 0 },
      { label: '1 · 偶尔犯贱', value: 1 },
      { label: '2 · 默认', value: 2 },
      { label: '3 · 放肆', value: 3 }
    ], cheeky),
    radioList('绳长', 'rope.length', [
      { label: '短（100）', value: 100 },
      { label: '标准（170）', value: 170 },
      { label: '长（260）', value: 260 },
      { label: '很长（380）', value: 380 }
    ], cfg.rope.length),
    radioList('猫的大小', 'cat.size', [
      { label: '小（0.8）', value: 0.8 },
      { label: '标准（1）', value: 1 },
      { label: '大（1.3）', value: 1.3 }
    ], cfg.cat.size),
    { label: '气泡台词', type: 'checkbox', checked: !!cfg.behavior.speech,
      click: function (item) { setConfig('behavior.speech', item.checked); } },
    { label: '开机自启', type: 'checkbox', checked: !!cfg.pet.openAtLogin,
      click: function (item) { setConfig('pet.openAtLogin', item.checked); } },
    { type: 'separator' },
    { label: '打开配置文件…', click: function () { shell.showItemInFolder(state.store.configPath); } },
    { label: '打开皮肤文件夹…', click: function () { shell.openPath(state.store.skinsDir); } },
    { label: '重载配置', click: reloadConfig },
    { type: 'separator' },
    { label: '退出', click: function () { app.quit(); } }
  ]);
}

function refreshTray() {
  if (state.tray && state.config) state.tray.setContextMenu(buildMenu());
}

// 托盘图标找不到时用一个橙色方块顶上，保证菜单永远能用
function fallbackIcon() {
  const size = 16, buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 0xf7; buf[i * 4 + 1] = 0xa4; buf[i * 4 + 2] = 0x4c; buf[i * 4 + 3] = 0xff;
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function buildTray() {
  // tray@2x.png 会被 Electron 在高分屏上自动选用（没有这个能力时退回 1 倍图）
  let icon = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  const hi = nativeImage.createFromPath(path.join(ASSETS, 'tray@2x.png'));
  if (icon.isEmpty()) {
    console.error('[pet] 找不到 assets/tray.png，先跑一次 npm run icons');
    icon = fallbackIcon();
  } else if (!hi.isEmpty() && typeof icon.addImageScaleFactor === 'function') {
    icon.addImageScaleFactor(2, hi);
  }
  state.tray = new Tray(icon);
  state.tray.setToolTip('DSH Mouse Pet');
  refreshTray();
}

/* ---------------- 启动 ---------------- */

ipcMain.handle('pet:init', function (e) {
  const win = BrowserWindow.fromWebContents(e.sender);
  // 鼠标不动时不会广播，所以初始化时就把当前位置告诉渲染进程
  const c = readCursor();
  lastX = c.x; lastY = c.y;
  return {
    config: state.config, displays: state.displays,
    displayId: win ? win.__displayId : null, skin: state.skin,
    cursor: { x: c.x, y: c.y }
  };
});

ipcMain.on('pet:report', function (e, s) {
  const win = BrowserWindow.fromWebContents(e.sender);
  state.reports[win ? String(win.__displayId) : '?'] = s;
});

ipcMain.on('pet:error', function (e, msg) {
  console.error('[pet] 渲染进程：' + msg);
});

// 鼠标按在猫身上：那一块区域变成可点击的（平时鼠标直接穿过去）
ipcMain.on('pet:hit', function (e, hit) {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(!hit, { forward: true });
  win.__clickable = !!hit;
});

// 在猫身上右键：弹出菜单
ipcMain.on('pet:menu', function (e) {
  const win = BrowserWindow.fromWebContents(e.sender);
  state.menuCount++;
  state.popupMenu = Menu.buildFromTemplate([
    { label: '打开设置…', click: openSettings },
    { type: 'separator' },
    { label: state.visible ? '隐藏宠物' : '显示宠物', click: toggleVisible },
    { label: '退出', click: function () { app.quit(); } }
  ]);
  state.popupMenu.popup(win && !win.isDestroyed() ? { window: win } : {});
});

// ---- 设置窗口用的接口 ----
const SETTABLE = new Set([
  'cat.skin', 'cat.size', 'cat.autoScale',
  'behavior.cheeky', 'behavior.speech',
  'rope.length', 'pet.openAtLogin', 'pet.hotkey'
]);

ipcMain.handle('settings:get', function () {
  return {
    config: state.config, skins: skinList(),
    paths: { configPath: state.store.configPath, skinsDir: state.store.skinsDir }
  };
});

ipcMain.handle('settings:set', function (e, patch) {
  if (!patch || typeof patch !== 'object') return state.config;
  for (const key of Object.keys(patch)) {
    if (!SETTABLE.has(key)) continue;              // 只接受白名单里的字段
    const keys = key.split('.');
    let o = state.config;
    for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
    o[keys[keys.length - 1]] = patch[key];
  }
  state.ignoreWatchUntil = Date.now() + 1000;
  try { state.store.save(state.config); } catch (err) { console.error('[pet] 保存配置失败：' + err.message); }
  state.config = state.store.load();               // 重新读一遍，拿到夹过范围的值
  applyConfig();
  return state.config;
});

ipcMain.handle('settings:action', function (e, name) {
  if (name === 'openConfig') shell.showItemInFolder(state.store.configPath);
  else if (name === 'openSkins') shell.openPath(state.store.skinsDir);
  else if (name === 'reload') reloadConfig();
  else if (name === 'close' && state.settingsWin && !state.settingsWin.isDestroyed()) state.settingsWin.close();
  return true;
});

function start() {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();

  state.store = createStore(app.getPath('userData'));
  state.config = state.store.load();
  try {
    fs.mkdirSync(state.store.skinsDir, { recursive: true });
    if (!fs.existsSync(state.store.configPath)) state.store.save(state.config);
  } catch (e) { console.error('[pet] 初始化用户目录失败：' + e.message); }

  rebuildOverlays();
  state.timer = setInterval(tick, 8);
  try {
    state.watcher = fs.watch(state.store.dir, function (ev, name) {
      if (name === 'config.json' && Date.now() > state.ignoreWatchUntil) scheduleReload();
    });
  } catch (e) { console.error('[pet] 监听配置失败：' + e.message); }

  buildTray();
  applyConfig();

  screen.on('display-added', rebuildOverlays);
  screen.on('display-removed', rebuildOverlays);
  screen.on('display-metrics-changed', rebuildOverlays);

  if (E2E) state.e2eStart = Date.now();
  if (process.argv.indexOf('--settings') >= 0) openSettings();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', function () { setVisible(true); });
  app.on('window-all-closed', function () { /* 托盘常驻，不退出 */ });
  app.on('will-quit', function () {
    globalShortcut.unregisterAll();
    clearInterval(state.timer);
    clearTimeout(reloadTimer);
    if (state.watcher) state.watcher.close();
  });
  app.whenReady().then(start).catch(function (err) {
    console.error('[pet] 启动失败', err);
    app.exit(1);
  });
}
