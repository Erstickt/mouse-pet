/*
 * 端到端测试：真的把 Electron 应用跑起来，用脚本化的鼠标轨迹驱动，
 * 检查渲染进程上报的状态，并在关键节点截图。
 * 用法：npm run e2e    截图和状态在 .tmp/e2e/
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, '.tmp', 'e2e');
const electron = require('electron');   // 在 Node 里 require('electron') 拿到的是可执行文件路径

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cursor = { x: 400, y: 300, shot: '' };
let driver = () => [cursor.x, cursor.y];

function writeCursor() {
  const tmp = path.join(dir, 'cursor.json.tmp');
  fs.writeFileSync(tmp, JSON.stringify(cursor));
  fs.renameSync(tmp, path.join(dir, 'cursor.json'));
}

function status() {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'status.json'), 'utf8')); } catch (e) { return null; }
}

function report() {
  const s = status();
  if (!s) return null;
  const ids = Object.keys(s.reports);
  return ids.length ? s.reports[ids[0]] : null;
}

async function waitFor(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(100);
  }
  return false;
}

const results = [];
function check(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✔ ' : '  ✘ ') + name + (extra ? '  ' + extra : ''));
}

async function shot(name) {
  cursor.shot = name;
  writeCursor();
  await sleep(700);
}

async function main() {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  writeCursor();

  // 子进程的输出走管道再转发，这样脚本退出时不会因为子进程占着终端而卡住
  // 设了 DSH_PET_E2E_BIN 就测那个可执行文件（比如打包好的应用），否则测开发版
  const bin = process.env.DSH_PET_E2E_BIN;
  const child = spawn(bin || electron, bin ? [] : [root], {
    env: Object.assign({}, process.env, { DSH_PET_E2E: dir, DSH_PET_E2E_SECONDS: '40' }),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true
  });
  child.stdout.on('data', (d) => process.stdout.write('[app] ' + d));
  child.stderr.on('data', (d) => process.stderr.write('[app] ' + d));
  let childCode = null;
  child.on('exit', (code) => { childCode = code; });
  const watchdog = setTimeout(() => {
    console.error('  !! 测试超时（90 秒）');
    try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { /* 已经退出 */ }
    process.exit(2);
  }, 90000);
  const timer = setInterval(() => {
    const p = driver();
    cursor.x = p[0]; cursor.y = p[1];
    writeCursor();
  }, 16);

  let failed = false;
  try {
    const up = await waitFor(() => {
      const r = report();
      return r && r.ready;
    }, 20000);
    check('应用启动，叠加层就绪', up);
    if (!up) {
      throw new Error(childCode === null ? '应用没有起来' : '应用提前退出，退出码 ' + childCode + '（可能已有实例在运行）');
    }

    const s = status();
    const b = s.displays[0].bounds, w = s.displays[0].workArea;
    const cx = Math.round(b.x + b.width / 2), cy = Math.round(b.y + b.height * 0.35);
    check('每块屏幕一个窗口', s.windows.length === s.displays.length, '窗口 ' + s.windows.length + ' / 屏幕 ' + s.displays.length);

    // 1) 静止：猫挂在鼠标正下方（刚启动时鼠标会跳一下，等摆动停下来再量）
    driver = () => [cx, cy];
    await sleep(3200);
    let r = report();
    check('静止时是贱笑待机', r.mode === 'idle' && r.expr === 'smug', r.mode + ' / ' + r.expr);
    check('猫挂在鼠标正下方', Math.abs(r.cx - cx) < 20 && r.cy > cy + 150 && r.cy < cy + 260,
      '猫 (' + r.cx.toFixed(0) + ', ' + r.cy.toFixed(0) + ') 鼠标 (' + cx + ', ' + cy + ')');
    await shot('rest');

    // 2) 来回猛甩：应该晕，然后生气
    const t0 = Date.now();
    driver = () => [cx + 230 * Math.sin(2 * Math.PI * 3 * (Date.now() - t0) / 1000), cy];
    const seen = new Set();
    const peak = { energy: 0, speed: 0, acc: 0 };
    const sample = (q) => {
      if (!q) return;
      seen.add(q.mode);
      if (q.energy > peak.energy) peak.energy = q.energy;
      if (q.speed > peak.speed) peak.speed = q.speed;
      if (q.acc > peak.acc) peak.acc = q.acc;
    };
    for (let i = 0; i < 24; i++) { await sleep(100); sample(report()); }
    driver = () => [cx, cy];
    // 晕 1.6 秒 + 能量衰减到阈值以下才进入"生气"，所以要多观察一会儿
    for (let i = 0; i < 40; i++) { await sleep(100); sample(report()); }
    const peakText = '峰值 energy=' + peak.energy.toFixed(2) + ' speed=' + peak.speed.toFixed(0) + ' acc=' + peak.acc.toFixed(0);
    check('猛甩之后会晕', seen.has('dizzy'), Array.from(seen).join(',') + '  ' + peakText);
    check('晕完会生气', seen.has('annoyed'), Array.from(seen).join(','));
    await shot('after-swing');

    // 3) 鼠标放到屏幕底部：猫应该落地并坐正
    const bottom = Math.round(w.y + w.height - 40);
    driver = () => [cx, bottom];
    await sleep(2500);
    r = report();
    check('鼠标在底部时猫落地', r.landed, 'landed=' + r.landed);
    check('落地后坐正（头朝上）', Math.abs(r.angle) < 0.2, 'angle=' + r.angle.toFixed(3));
    await shot('landed');

    // 4) 再提起来：猫回到鼠标下面
    driver = () => [cx, cy];
    await sleep(3200);
    r = report();
    check('提起来后重新挂住', !r.landed && Math.abs(r.cx - cx) < 20 && r.cy > cy + 150,
      '猫 (' + r.cx.toFixed(0) + ', ' + r.cy.toFixed(0) + ') 鼠标 (' + cx + ', ' + cy + ') landed=' + r.landed);
    await shot('hang');

    // 5) 抓猫：鼠标往下够到猫身上，猫定住，那一块变成可点击
    const midY = Math.round((r.hy + r.cy) / 2);          // 猫身中心
    const t1 = Date.now();
    driver = () => {
      const k = Math.min(1, (Date.now() - t1) / 300);
      return [cx, Math.round(cy + (midY - cy) * k)];
    };
    const grabbed = await waitFor(() => { const q = report(); return q && q.pinned && q.hit; }, 2000);
    await sleep(400);
    r = report();
    check('鼠标够到猫身上时猫定住', grabbed && r.pinned === true && r.hit === true, 'pinned=' + r.pinned + ' hit=' + r.hit);
    const pinX = r.cx, pinY = r.cy;
    driver = () => [cx + 8, midY + 8];                   // 鼠标在猫身上再挪一点，猫不该跟着跑
    await sleep(600);
    r = report();
    check('按住期间猫不跟着跑', Math.abs(r.cx - pinX) < 3 && Math.abs(r.cy - pinY) < 3,
      '猫 (' + r.cx.toFixed(0) + ', ' + r.cy.toFixed(0) + ') 按住时 (' + pinX.toFixed(0) + ', ' + pinY.toFixed(0) + ')');
    check('猫所在区域变成可点击', status().clickable.length > 0, 'clickable=' + JSON.stringify(status().clickable));

    // 6) 在猫身上右键：弹出菜单
    cursor.rightclick = 'a';
    const menuUp = await waitFor(() => status() && status().menuCount >= 1, 2500);
    check('在猫身上右键会弹出菜单', menuUp, 'menuCount=' + status().menuCount);
    cursor.rightclick = '';
    cursor.closeMenu = 'a';
    await sleep(400);

    // 6b) 在猫身上左键：猫会不爽
    cursor.leftclick = 'a';
    const poked = await waitFor(() => { const q = report(); return q && q.poke === true && q.expr === 'annoyed'; }, 1500);
    r = report();
    check('左键戳猫会不爽', poked, 'poke=' + r.poke + ' expr=' + r.expr);
    cursor.leftclick = '';

    // 7) 设置窗口
    cursor.openSettings = 'a';
    const opened = await waitFor(() => status() && status().settingsOpen === true, 3000);
    check('能打开设置窗口', opened);
    cursor.shot = 'settings';
    await sleep(900);
    cursor.closeSettings = 'a';
    cursor.openSettings = '';
    const closed = await waitFor(() => status() && status().settingsOpen === false, 3000);
    check('设置窗口能关闭', closed);

    // 8) 鼠标离开后猫恢复跟随
    driver = () => [cx, cy];
    await sleep(2800);
    r = report();
    check('鼠标离开后猫恢复跟随', r.pinned === false && !r.landed && Math.abs(r.cy - (cy + 210)) < 30,
      'pinned=' + r.pinned + ' 猫 y=' + r.cy.toFixed(0));
  } catch (e) {
    failed = true;
    console.error('  !! ' + e.message);
  } finally {
    clearInterval(timer);
    clearTimeout(watchdog);
    try { process.kill(-child.pid, 'SIGKILL'); } catch (e) {
      try { child.kill('SIGKILL'); } catch (e2) { /* 已经退出 */ }
    }
  }


  const bad = results.filter((x) => !x.ok);
  console.log('\n' + (results.length - bad.length) + ' / ' + results.length + ' 通过');
  process.exit(failed || bad.length ? 1 : 0);
}

main();
