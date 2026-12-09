/*
 * Electron 渲染进程的入口：把画布交给 Overlay，然后什么都不用管。
 */
(function () {
  'use strict';

  var ov = new PetOverlay(document.getElementById('pet'), window.petApi);
  window.__ov = ov;
  ov.start();

  // 猫被按住时这一块才接收鼠标事件：右键让主进程弹菜单，左键戳一下猫
  window.addEventListener('mousedown', function (e) {
    if (!ov.hit) return;
    if (e.button === 0) ov.brain.poke();
  });
  window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (ov.hit && typeof window.petMenu === 'function') window.petMenu();
  });

  // 把状态报给主进程（端到端测试会读）
  setInterval(function () {
    if (typeof window.petReport !== 'function') return;
    var s = ov.sim, b = ov.brain;
    window.petReport({
      mode: b.mode, expr: b.exprName, antic: b.antic,
      energy: b.energy, speed: b.speed, acc: b.acc || 0,
      imageSkin: !!ov.skin, hit: ov.hit, pinned: ov.sim.pinned,
      bubble: b.bubble ? b.bubble.text : '',
      angle: s.angle, landed: s.landed, cx: s.cx, cy: s.cy, hx: s.x[s.n], hy: s.y[s.n],
      visible: ov.visible, ready: ov.ready, poke: b.pokeT > 0
    });
  }, 100);
})();
