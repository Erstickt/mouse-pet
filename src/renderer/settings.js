/*
 * 设置窗口：把配置用图形界面改掉，改完立刻生效。
 * 只通过 window.settingsApi 和主进程通信。
 */
(function () {
  'use strict';

  var api = window.settingsApi;
  var CHEEKY = ['0 乖', '1 收敛', '2 默认', '3 放肆'];
  var cfg = null;
  var skins = [];

  function $(id) { return document.getElementById(id); }

  function say(text) {
    $('msg').textContent = text || '';
  }

  function render() {
    var box = $('skins'), seg = $('cheeky'), i;
    box.textContent = '';
    skins.forEach(function (s) {
      var b = document.createElement('button');
      b.textContent = s.name + (s.custom ? '（自定义）' : '');
      if (cfg.cat.skin === s.id) b.className = 'on';
      b.onclick = function () { set({ 'cat.skin': s.id }); };
      box.appendChild(b);
    });

    seg.textContent = '';
    for (i = 0; i < CHEEKY.length; i++) {
      (function (level) {
        var b = document.createElement('button');
        b.textContent = CHEEKY[level];
        if (Math.round(cfg.behavior.cheeky) === level) b.className = 'on';
        b.onclick = function () { set({ 'behavior.cheeky': level }); };
        seg.appendChild(b);
      })(i);
    }

    $('len').value = cfg.rope.length;
    $('lenOut').textContent = cfg.rope.length + ' 像素';
    $('size').value = cfg.cat.size;
    $('sizeOut').textContent = Number(cfg.cat.size).toFixed(1) + ' 倍';
    $('speech').checked = !!cfg.behavior.speech;
    $('login').checked = !!cfg.pet.openAtLogin;
    if (document.activeElement !== $('hotkey')) $('hotkey').value = cfg.pet.hotkey || '';
  }

  function set(patch) {
    return api.set(patch).then(function (c) {
      cfg = c;
      return api.get();
    }).then(function (d) {
      cfg = d.config;
      skins = d.skins;
      render();
      say('已保存');
    }).catch(function (err) {
      say('保存失败：' + err.message);
    });
  }

  api.get().then(function (d) {
    cfg = d.config;
    skins = d.skins;
    render();
  });

  // 托盘菜单或手改配置文件时，这里跟着更新
  api.onConfig(function (c, list) {
    cfg = c;
    if (list) skins = list;
    render();
  });

  $('len').oninput = function () { $('lenOut').textContent = this.value + ' 像素'; };
  $('len').onchange = function () { set({ 'rope.length': Number(this.value) }); };
  $('size').oninput = function () { $('sizeOut').textContent = Number(this.value).toFixed(1) + ' 倍'; };
  $('size').onchange = function () { set({ 'cat.size': Number(this.value) }); };
  $('speech').onchange = function () { set({ 'behavior.speech': this.checked }); };
  $('login').onchange = function () { set({ 'pet.openAtLogin': this.checked }); };
  $('hotkey').onchange = function () { set({ 'pet.hotkey': this.value.trim() }); };
  $('hotkey').onkeydown = function (e) { if (e.key === 'Enter') this.blur(); };

  Array.prototype.forEach.call(document.querySelectorAll('[data-act]'), function (b) {
    b.onclick = function () {
      api.action(b.getAttribute('data-act')).then(function () {
        if (b.getAttribute('data-act') === 'reload') say('已重载');
      });
    };
  });
})();
