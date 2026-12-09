/*
 * 预加载脚本：把渲染进程需要的接口安全地暴露出去。
 * petApi / petHit / petMenu 给叠加层用，settingsApi 给设置窗口用。
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function on(channel, cb) {
  ipcRenderer.on(channel, function (event, a, b) { cb(a, b); });
}

contextBridge.exposeInMainWorld('petApi', {
  init: function () { return ipcRenderer.invoke('pet:init'); },
  onConfig: function (cb) { on('pet:config', cb); },
  onDisplays: function (cb) { on('pet:displays', cb); },
  onCursor: function (cb) { on('pet:cursor', cb); },
  onVisible: function (cb) { on('pet:visible', cb); }
});

// 鼠标按在猫身上 / 在猫身上右键
contextBridge.exposeInMainWorld('petHit', function (hit) { ipcRenderer.send('pet:hit', hit); });
contextBridge.exposeInMainWorld('petMenu', function () { ipcRenderer.send('pet:menu'); });

// 渲染进程把当前状态报给主进程（端到端测试用）
contextBridge.exposeInMainWorld('petReport', function (state) { ipcRenderer.send('pet:report', state); });

contextBridge.exposeInMainWorld('settingsApi', {
  get: function () { return ipcRenderer.invoke('settings:get'); },
  set: function (patch) { return ipcRenderer.invoke('settings:set', patch); },
  action: function (name) { return ipcRenderer.invoke('settings:action', name); },
  onConfig: function (cb) { on('settings:config', cb); }
});
