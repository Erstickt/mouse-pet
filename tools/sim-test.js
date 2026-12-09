/*
 * 开发工具：不开窗口，直接用脚本化的鼠标轨迹跑物理 + 行为状态机，检查逻辑。
 * 用法：node tools/sim-test.js
 */
'use strict';
const path = require('path');
const root = path.join(__dirname, '..', 'src');
['shared/defaults.js', 'shared/skins.js', 'renderer/physics.js', 'renderer/cat.js', 'renderer/behavior.js']
  .forEach((f) => require(path.join(root, f)));
const { RopeSim, DT } = globalThis.PetPhysics;
const { Brain } = globalThis.PetBrain;

function run(name, script, seconds, patch) {
  const cfg = JSON.parse(JSON.stringify(globalThis.PetDefaults.CONFIG));
  Object.assign(cfg.behavior, patch || {});
  const sim = new RopeSim();
  sim.configure({ length: cfg.rope.length, segments: cfg.rope.segments });
  const brain = new Brain();
  brain.configure(cfg);
  const floor = 800;
  let last = '', bad = false, maxAngle = 0, inverted = 0;
  const log = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    const p = script(t);
    sim.floorY = floor;
    sim.params.tailLift = brain.turn;
    sim.step(p[0], p[1], DT);
    brain.update(DT, sim, p[0], p[1]);
    if (Math.abs(sim.angle) > maxAngle) maxAngle = Math.abs(sim.angle);
    if (sim.cy < sim.y[sim.n] - 4) inverted += DT;
    const key = brain.mode + ' / ' + (brain.antic || '-') + ' / ' + brain.exprName + (brain.bubble ? ' / 「' + brain.bubble.text + '」' : '');
    if (key !== last) { log.push('  ' + t.toFixed(2).padStart(6) + 's  ' + key); last = key; }
    if (!isFinite(sim.cx) || !isFinite(sim.cy) || !isFinite(sim.angle)) { bad = true; break; }
  }
  console.log('== ' + name + ' ==');
  console.log(log.join('\n'));
  console.log('  end: angle=' + sim.angle.toFixed(3) + ' landed=' + sim.landed + ' speed=' + sim.speed.toFixed(1) +
    '  maxAngle=' + (maxAngle * 180 / Math.PI).toFixed(0) + '°  inverted=' + inverted.toFixed(2) + 's' + (bad ? '  !! NaN' : ''));
}

const rest = () => [500, 200];
run('静止 3 秒', rest, 3);
run('向右快速移动一次', (t) => (t < 0.5 ? [500, 200] : t < 0.8 ? [500 + (t - 0.5) / 0.3 * 300, 200] : [800, 200]), 4);
run('左右来回甩 1.5 秒', (t) => (t < 0.5 ? [500, 200] : t < 2 ? [500 + 200 * Math.sin(2 * Math.PI * 3 * (t - 0.5)), 200] : [500, 200]), 7);
run('慢速来回晃 2 秒（不该晕）', (t) => (t < 0.5 ? [500, 200] : t < 2.5 ? [500 + 120 * Math.sin(2 * Math.PI * 1.2 * (t - 0.5)), 200] : [500, 200]), 6);
run('静止 32 秒（应出现小动作并睡着）', rest, 32);
run('鼠标在屏幕底部（应落地）', () => [500, 700], 3);
run('贱萌程度 0（不应有小动作和气泡）', rest, 20, { cheeky: 0 });
run('鼠标瞬间上移 96 像素（不该倒挂）', (t) => (t < 0.5 ? [500, 296] : [500, 200]), 4);
run('鼠标瞬间右移 400 像素（不该倒挂）', (t) => (t < 0.5 ? [500, 200] : [900, 200]), 4);
run('快速向上划 600 像素（不该倒挂）', (t) => (t < 0.5 ? [500, 700] : t < 0.7 ? [500, 700 - (t - 0.5) / 0.2 * 600] : [500, 100]), 4);
run('鼠标画大圈 2 秒', (t) => (t < 0.5 ? [500, 200] : t < 2.5 ? [500 + 250 * Math.cos(2 * Math.PI * 2 * (t - 0.5)), 200 + 150 * Math.sin(2 * Math.PI * 2 * (t - 0.5))] : [750, 200]), 5);

// 回归：dt = 0 的帧（两次 rAF 时间戳相同）不能把状态机算成 NaN
{
  const cfg = JSON.parse(JSON.stringify(globalThis.PetDefaults.CONFIG));
  const sim = new RopeSim();
  sim.configure({ length: cfg.rope.length, segments: cfg.rope.segments });
  const brain = new Brain();
  brain.configure(cfg);
  for (let i = 0; i < 360; i++) {
    const p = [500 + (i % 2 ? 60 : 0), 200];
    sim.step(p[0], p[1], DT);
    brain.update(i % 3 === 0 ? 0 : DT, sim, p[0], p[1]);
  }
  const ok = isFinite(brain.speed) && isFinite(brain.energy) && isFinite(brain.vx) && isFinite(brain.acc);
  console.log('== dt 为 0 的帧不会算出 NaN ==');
  console.log('  speed=' + brain.speed.toFixed(1) + ' energy=' + brain.energy.toFixed(3) + ' acc=' + brain.acc.toFixed(0) + '  ' + (ok ? '✔' : '✘ NaN!'));
  if (!ok) process.exitCode = 1;
}

// 回归：被鼠标按住时猫定住不动，放开后恢复跟随
{
  const cfg = JSON.parse(JSON.stringify(globalThis.PetDefaults.CONFIG));
  const sim = new RopeSim();
  sim.configure({ length: cfg.rope.length, segments: cfg.rope.segments });
  sim.floorY = 800;
  for (let i = 0; i < 240; i++) sim.step(500, 200, DT);
  const x0 = sim.cx, y0 = sim.cy;
  sim.pinned = true;
  let moved = 0;
  for (let i = 0; i < 360; i++) {
    sim.step(500, 200 + i * 0.5, DT);          // 鼠标一路往下走，猫不该跟着动
    moved = Math.max(moved, Math.hypot(sim.cx - x0, sim.cy - y0));
  }
  sim.pinned = false;
  for (let i = 0; i < 720; i++) sim.step(500, 200, DT);
  const rest = Math.abs(sim.cy - (200 + cfg.rope.length + 44));
  const ok = moved < 0.01 && rest < 2;
  console.log('== 被鼠标按住时定住，放开后恢复 ==');
  console.log('  按住期间最大位移=' + moved.toFixed(4) + '  放开后离静止位置=' + rest.toFixed(2) + '  ' + (ok ? '✔' : '✘'));
  if (!ok) process.exitCode = 1;
}
