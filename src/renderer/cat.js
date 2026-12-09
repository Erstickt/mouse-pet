/*
 * 猫、绳子、气泡的绘制（Canvas 2D，纯矢量，无外部素材）。
 * 局部坐标：原点在挂点（背带扣），y 轴指向屁股，头在 -y 方向。
 * 长度单位是“单位”，实际像素 = 单位 × scale。
 */
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;
  var OUT = 2.6;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- 颜色 ---------- */
  function hexToRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length === 8) h = h.slice(0, 6);
    var n = parseInt(h, 16);
    if (isNaN(n)) return [128, 128, 128];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    function c(v) { var s = clamp(Math.round(v), 0, 255).toString(16); return s.length < 2 ? '0' + s : s; }
    return '#' + c(r) + c(g) + c(b);
  }
  function shade(hex, amt) {
    var c = hexToRgb(hex);
    if (amt >= 0) return rgbToHex(c[0] + (255 - c[0]) * amt, c[1] + (255 - c[1]) * amt, c[2] + (255 - c[2]) * amt);
    return rgbToHex(c[0] * (1 + amt), c[1] * (1 + amt), c[2] * (1 + amt));
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  /* ---------- 表情 ----------
   * open/lower: 上下眼睑闭合程度；slant: 眼睑倾斜（正 = 凶，负 = 贱兮兮的耷拉）；
   * pupilW: 0 竖瞳，1 圆瞳；happy: 闭眼时画成笑眼；spiral: 蚊香眼；
   * snot/zzz: 鼻涕泡和 Zzz；earFlat: 飞机耳
   */
  var EXPR = {
    smug:    { open: 0.50, lower: 0.10, slant: -0.14, pupilX: 0, pupilY: -0.10, pupilW: 0.32, mouth: 'smirk', fang: 1, tongue: 0, blush: 0.4, sweat: 0, anger: 0, earFlat: 0, happy: 0, spiral: 0, snot: 0, zzz: 0 },
    calm:    { open: 0.88, lower: 0, slant: 0, pupilX: 0, pupilY: 0, pupilW: 0.75, mouth: 'w', fang: 0, tongue: 0, blush: 0.25, sweat: 0, anger: 0, earFlat: 0, happy: 0, spiral: 0, snot: 0, zzz: 0 },
    sideeye: { open: 0.50, lower: 0.10, slant: -0.14, pupilX: 1, pupilY: -0.05, pupilW: 0.32, mouth: 'smirk', fang: 1, tongue: 0, blush: 0.4, sweat: 0, anger: 0, earFlat: 0, happy: 0, spiral: 0, snot: 0, zzz: 0 },
    taunt:   { open: 0, lower: 0, slant: 0, pupilX: 0, pupilY: 0, pupilW: 0.3, mouth: 'open', fang: 0, tongue: 1, blush: 0.7, sweat: 0, anger: 0, earFlat: 0, happy: 1, spiral: 0, snot: 0, zzz: 0 },
    wheee:   { open: 1, lower: 0, slant: -0.05, pupilX: 0, pupilY: 0, pupilW: 1, mouth: 'open', fang: 0, tongue: 0.5, blush: 0.3, sweat: 0, anger: 0, earFlat: 0.35, happy: 0, spiral: 0, snot: 0, zzz: 0 },
    dizzy:   { open: 1, lower: 0, slant: 0, pupilX: 0, pupilY: 0, pupilW: 0.3, mouth: 'wavy', fang: 0, tongue: 0, blush: 0, sweat: 1, anger: 0, earFlat: 0.85, happy: 0, spiral: 1, snot: 0, zzz: 0 },
    annoyed: { open: 0.42, lower: 0.38, slant: 0.85, pupilX: 0, pupilY: 0, pupilW: 0.05, mouth: 'flat', fang: 0, tongue: 0, blush: 0, sweat: 0, anger: 1, earFlat: 0.3, happy: 0, spiral: 0, snot: 0, zzz: 0 },
    sleep:   { open: 0, lower: 0, slant: 0, pupilX: 0, pupilY: 0, pupilW: 0.3, mouth: 'small', fang: 0, tongue: 0, blush: 0.2, sweat: 0, anger: 0, earFlat: 0, happy: 0, spiral: 0, snot: 1, zzz: 1 },
    lookup:  { open: 0.95, lower: 0, slant: 0, pupilX: 0, pupilY: -0.9, pupilW: 0.85, mouth: 'w', fang: 0, tongue: 0, blush: 0.15, sweat: 0, anger: 0, earFlat: 0, happy: 0, spiral: 0, snot: 0, zzz: 0 }
  };
  var EXPR_KEYS = ['open', 'lower', 'slant', 'pupilX', 'pupilY', 'pupilW', 'fang', 'tongue', 'blush', 'sweat', 'anger', 'earFlat', 'happy', 'spiral', 'snot', 'zzz'];

  function cloneExpr(e) {
    var o = { mouth: e.mouth };
    for (var i = 0; i < EXPR_KEYS.length; i++) o[EXPR_KEYS[i]] = e[EXPR_KEYS[i]] || 0;
    return o;
  }
  function blendExpr(cur, target, t) {
    for (var i = 0; i < EXPR_KEYS.length; i++) {
      var k = EXPR_KEYS[i];
      cur[k] = lerp(cur[k], target[k] || 0, t);
    }
    cur.mouth = target.mouth;
    return cur;
  }

  /* ---------- 配色 ---------- */
  function resolveLook(skinId, overrides) {
    var all = (root.PetSkins && root.PetSkins.BUILTIN) || {};
    var base = all[skinId] || all.orange, look = {}, k;
    for (k in base) look[k] = base[k];
    if (overrides) {
      for (k in overrides) {
        if (typeof overrides[k] === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(overrides[k])) look[k] = overrides[k];
      }
    }
    look.paw = look.paw || look.fur2;
    return look;
  }

  /* ---------- 基础形状 ---------- */
  function outline(ctx, look, w) {
    ctx.strokeStyle = look.outline;
    ctx.lineWidth = w || OUT;
    ctx.stroke();
  }
  function ellipse(ctx, x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU);
  }
  function blob(ctx, color, x, y, rx, ry, rot) {
    ellipse(ctx, x, y, rx, ry, rot);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function heart(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.95);
    ctx.bezierCurveTo(x - r * 1.7, y - r * 0.15, x - r * 0.8, y - r * 1.35, x, y - r * 0.4);
    ctx.bezierCurveTo(x + r * 0.8, y - r * 1.35, x + r * 1.7, y - r * 0.15, x, y + r * 0.95);
    ctx.closePath();
  }
  function star(ctx, x, y, r, rot) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = rot + i * Math.PI / 5, rr = i % 2 === 0 ? r : r * 0.45;
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function bodyPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(-13, 1);
    ctx.bezierCurveTo(-23, 9, -29, 32, -27, 52);
    ctx.bezierCurveTo(-25, 71, -13, 80, 0, 80);
    ctx.bezierCurveTo(13, 80, 25, 71, 27, 52);
    ctx.bezierCurveTo(29, 32, 23, 9, 13, 1);
    ctx.closePath();
  }
  function headPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -33);
    ctx.bezierCurveTo(22, -33, 39, -22, 40, -4);
    ctx.bezierCurveTo(40, 4, 42, 9, 47, 14);
    ctx.bezierCurveTo(42, 16, 40, 17, 38, 19);
    ctx.bezierCurveTo(34, 29, 18, 34, 0, 34);
    ctx.bezierCurveTo(-18, 34, -34, 29, -38, 19);
    ctx.bezierCurveTo(-40, 17, -42, 16, -47, 14);
    ctx.bezierCurveTo(-42, 9, -40, 4, -40, -4);
    ctx.bezierCurveTo(-39, -22, -22, -33, 0, -33);
    ctx.closePath();
  }

  /* ---------- 身体 ---------- */
  function drawBody(ctx, look, back, time, opt) {
    var s, j;
    bodyPath(ctx);
    ctx.fillStyle = look.fur;
    ctx.fill();
    ctx.save();
    bodyPath(ctx);
    ctx.clip();
    if (!back) {
      if (look.pattern !== 'calico') blob(ctx, look.fur2, 0, 47, 15, 29, 0);
      if (look.pattern === 'tabby') {
        ctx.strokeStyle = look.stripe; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
        for (s = -1; s <= 1; s += 2) {
          for (j = 0; j < 3; j++) {
            ctx.beginPath();
            ctx.moveTo(s * 31, 31 + j * 13);
            ctx.quadraticCurveTo(s * 23, 34 + j * 13, s * 18, 35 + j * 13);
            ctx.stroke();
          }
        }
      } else if (look.pattern === 'calico') {
        blob(ctx, look.patchA, -20, 30, 17, 21, 0.2);
        blob(ctx, look.patchB, 19, 54, 15, 19, -0.3);
      }
    } else {
      if (look.pattern === 'tabby') {
        ctx.strokeStyle = look.stripe; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
        for (j = 0; j < 4; j++) {
          ctx.beginPath(); ctx.moveTo(-9, 26 + j * 10); ctx.lineTo(9, 26 + j * 10); ctx.stroke();
        }
      } else if (look.pattern === 'calico') {
        blob(ctx, look.patchB, -19, 34, 16, 20, 0.2);
        blob(ctx, look.patchA, 20, 50, 14, 17, -0.3);
      } else if (look.pattern === 'tuxedo') {
        blob(ctx, look.fur2, 0, 72, 22, 16, 0);
      }
    }
    ctx.restore();
    bodyPath(ctx);
    outline(ctx, look);
  }

  // 亮屁股：两瓣 + 爱心（画在尾巴上面，尾巴从两瓣中间翘出来）
  function drawButt(ctx, look, time, opt) {
    var s;
    var wig = Math.sin(time * 13) * 2.6 * (opt.wiggle || 0);
    for (s = -1; s <= 1; s += 2) {
      ellipse(ctx, s * 9.4 + wig, 67, 13.6, 14, 0);
      ctx.fillStyle = look.fur; ctx.fill();
      outline(ctx, look);
    }
    heart(ctx, wig * 1.4, 68, 6);
    ctx.fillStyle = look.pattern === 'tuxedo' ? '#ffb3c1' : (look.pattern === 'point' ? '#f3e3cc' : look.fur2);
    ctx.fill();
    ctx.strokeStyle = look.outline; ctx.lineWidth = 1.6; ctx.stroke();
  }

  function drawHarness(ctx, look, back) {
    var s;
    ctx.lineCap = 'round';
    function strap(pathFn, w) {
      ctx.beginPath(); pathFn();
      ctx.strokeStyle = look.outline; ctx.lineWidth = w + 3.4; ctx.stroke();
      ctx.beginPath(); pathFn();
      ctx.strokeStyle = look.harness; ctx.lineWidth = w; ctx.stroke();
    }
    if (!back) {
      for (s = -1; s <= 1; s += 2) {
        (function (s) {
          strap(function () { ctx.moveTo(s * 9, 2); ctx.lineTo(s * 11.5, 23); }, 4.4);
        })(s);
      }
      strap(function () { ctx.moveTo(-22, 22); ctx.quadraticCurveTo(0, 30, 22, 22); }, 5);
      // 铃铛
      ellipse(ctx, 0, 28.5, 5, 5, 0);
      ctx.fillStyle = look.trim; ctx.fill();
      ctx.strokeStyle = look.outline; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-2.6, 29.6); ctx.lineTo(2.6, 29.6);
      ctx.moveTo(0, 29.6); ctx.lineTo(0, 32.4);
      ctx.lineWidth = 1.3; ctx.stroke();
      ellipse(ctx, -1.6, 26.6, 1.2, 1.2, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    } else {
      strap(function () { ctx.moveTo(-23, 24); ctx.quadraticCurveTo(0, 31, 23, 24); }, 5);
      strap(function () { ctx.moveTo(0, 2); ctx.lineTo(0, 27); }, 4.4);
      ellipse(ctx, 0, 9, 4.2, 4.2, 0);
      ctx.strokeStyle = '#d4d7dd'; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.strokeStyle = look.outline; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  function drawLimb(ctx, px, py, tip, side, w, look, isLeg) {
    var dx = tip.x - px, dy = tip.y - py;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var sign = (nx * side) >= 0 ? 1 : -1;
    var bend = isLeg ? 5.5 : 4.5;
    var cx = (px + tip.x) / 2 + nx * bend * sign, cy = (py + tip.y) / 2 + ny * bend * sign;
    function path() { ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(cx, cy, tip.x, tip.y); }
    ctx.lineCap = 'round';
    path(); ctx.strokeStyle = look.outline; ctx.lineWidth = w + 5; ctx.stroke();
    path(); ctx.strokeStyle = look.fur; ctx.lineWidth = w; ctx.stroke();
    if (!isLeg) {
      // 前爪是从身体里伸出来的：把肩膀处的轮廓抹掉
      ellipse(ctx, px, py, w / 2 + 2.2, w / 2 + 2.2, 0);
      ctx.fillStyle = look.fur; ctx.fill();
    }
    // 爪子
    if (isLeg) ellipse(ctx, tip.x + side * 1.6, tip.y + 1.2, 8.4, 6.6, side * 0.28);
    else ellipse(ctx, tip.x, tip.y + 1, 7, 7, 0);
    ctx.fillStyle = look.paw; ctx.fill();
    outline(ctx, look, OUT * 0.9);
  }

  function drawTail(ctx, tail, look, raised) {
    var n = tail.length, i;
    if (n < 2) return;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function segW(i) { return lerp(raised ? 12 : 13, 7.5, i / (n - 2)); }
    function path(i) {
      var a = tail[i], b = tail[i + 1];
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      ctx.beginPath();
      if (i === 0) ctx.moveTo(a.x, a.y);
      else { var p = tail[i - 1]; ctx.moveTo((p.x + a.x) / 2, (p.y + a.y) / 2); ctx.quadraticCurveTo(a.x, a.y, mx, my); }
      if (i === n - 2) ctx.lineTo(b.x, b.y);
    }
    for (i = 0; i < n - 1; i++) {
      path(i); ctx.strokeStyle = look.outline; ctx.lineWidth = segW(i) + 5; ctx.stroke();
    }
    for (i = 0; i < n - 1; i++) {
      path(i);
      var col = look.fur;
      if (look.pattern === 'tabby' && i % 2 === 1) col = look.stripe;
      if (i >= n - 3 && look.tailTip) col = look.tailTip;
      ctx.strokeStyle = col; ctx.lineWidth = segW(i); ctx.stroke();
    }
  }

  /* ---------- 头 ---------- */
  function drawEar(ctx, side, look, flat, back, color, twitch) {
    ctx.save();
    ctx.translate(side * 25, -21);
    ctx.rotate(side * (0.22 + flat * 0.72 + twitch));
    ctx.beginPath();
    ctx.moveTo(-14, 8);
    ctx.quadraticCurveTo(-10, -12, 1, -27);
    ctx.quadraticCurveTo(11, -12, 14, 8);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    outline(ctx, look);
    if (!back) {
      ctx.beginPath();
      ctx.moveTo(-7.5, 5);
      ctx.quadraticCurveTo(-5, -8, 1, -18);
      ctx.quadraticCurveTo(6, -8, 7.5, 5);
      ctx.closePath();
      ctx.fillStyle = look.earInner; ctx.fill();
    }
    ctx.restore();
  }

  function headPattern(ctx, look, back) {
    var p = look.pattern, s;
    if (p === 'tabby') {
      ctx.strokeStyle = look.stripe; ctx.lineCap = 'round'; ctx.lineWidth = 4.4;
      ctx.beginPath(); ctx.moveTo(0, -35); ctx.lineTo(0, -19); ctx.stroke();
      for (s = -1; s <= 1; s += 2) {
        ctx.beginPath(); ctx.moveTo(s * 10, -34); ctx.quadraticCurveTo(s * 9.5, -27, s * 7.5, -21); ctx.stroke();
        ctx.lineWidth = 3.6;
        ctx.beginPath(); ctx.moveTo(s * 44, 1); ctx.lineTo(s * 31, 4.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * 46, 10); ctx.lineTo(s * 34, 12); ctx.stroke();
        ctx.lineWidth = 4.4;
      }
    } else if (p === 'tuxedo') {
      if (!back) {
        ctx.fillStyle = look.fur2;
        ctx.beginPath();
        ctx.moveTo(0, -27);
        ctx.bezierCurveTo(7, -12, 15, 0, 25, 12);
        ctx.lineTo(27, 40); ctx.lineTo(-27, 40); ctx.lineTo(-25, 12);
        ctx.bezierCurveTo(-15, 0, -7, -12, 0, -27);
        ctx.closePath();
        ctx.fill();
      }
    } else if (p === 'calico') {
      blob(ctx, look.patchA, -28, -17, 25, 23, -0.4);
      blob(ctx, look.patchB, 29, -23, 20, 18, 0.5);
    } else if (p === 'point') {
      if (!back) {
        var g = ctx.createRadialGradient(0, 9, 4, 0, 9, 35);
        g.addColorStop(0, rgba(look.point, 0.95));
        g.addColorStop(0.55, rgba(look.point, 0.72));
        g.addColorStop(1, rgba(look.point, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-48, -32, 96, 72);
      }
    }
    if (!back && p !== 'point' && p !== 'tuxedo' && p !== 'calico') {
      blob(ctx, look.fur2, 0, 17, 15.5, 10.5, 0);
    }
  }

  function drawEye(ctx, x, y, side, look, ex, time) {
    var rx = 9.6, ry = 10.6, i;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (ex.spiral > 0.5) {
      // 蚊香眼
      ctx.strokeStyle = look.outline; ctx.lineWidth = 2.1;
      ctx.beginPath();
      var rot = time * 9 * side;
      for (i = 0; i <= 64; i++) {
        var a = (i / 64) * 2.6 * TAU + rot, r = (i / 64) * 9.4;
        var sx = x + Math.cos(a) * r, sy = y + Math.sin(a) * r * 1.05;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      return;
    }
    if (ex.open < 0.12) {
      ctx.strokeStyle = look.outline; ctx.lineWidth = 2.7;
      ctx.beginPath();
      if (ex.happy > 0.5) { ctx.moveTo(x - 9.5, y + 3.5); ctx.quadraticCurveTo(x, y - 8.5, x + 9.5, y + 3.5); }
      else { ctx.moveTo(x - 9.5, y - 1); ctx.quadraticCurveTo(x, y + 6.5, x + 9.5, y - 1); }
      ctx.stroke();
      return;
    }
    var yTop = y - ry + (1 - ex.open) * 2 * ry * 0.86;
    var yBot = y + ry - ex.lower * 2 * ry * 0.5;
    var mTop = -side * ex.slant * 0.34;
    var mBot = side * ex.slant * 0.12;
    var ext = rx + 4;
    function band() {
      ctx.beginPath();
      ctx.moveTo(x - ext, yTop - mTop * ext);
      ctx.lineTo(x + ext, yTop + mTop * ext);
      ctx.lineTo(x + ext, yBot + mBot * ext);
      ctx.lineTo(x - ext, yBot - mBot * ext);
      ctx.closePath();
    }
    ctx.save();
    band(); ctx.clip();
    ellipse(ctx, x, y, rx, ry, 0); ctx.clip();
    ctx.fillStyle = look.eye;
    ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
    // 瞳孔
    var pw = lerp(1.9, 6.4, ex.pupilW), ph = lerp(7.4, 8.0, ex.pupilW);
    var pxx = x + ex.pupilX * 3.8, pyy = y + ex.pupilY * 3.2;
    ellipse(ctx, pxx, pyy, pw, ph, 0);
    ctx.fillStyle = '#1d1a1c'; ctx.fill();
    ellipse(ctx, pxx - pw * 0.45 - 0.6, pyy - 3.4, lerp(1.3, 2.2, ex.pupilW), lerp(1.3, 2.2, ex.pupilW), 0);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    // 上眼睑的阴影
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.moveTo(x - ext, yTop - mTop * ext); ctx.lineTo(x + ext, yTop + mTop * ext);
    ctx.lineTo(x + ext, yTop + mTop * ext + 3.2); ctx.lineTo(x - ext, yTop - mTop * ext + 3.2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // 眼眶
    ctx.save();
    band(); ctx.clip();
    ellipse(ctx, x, y, rx, ry, 0);
    ctx.strokeStyle = look.outline; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
    // 上眼睑线
    ctx.strokeStyle = look.outline; ctx.lineWidth = 2.9;
    ctx.beginPath();
    ctx.moveTo(x - ext, yTop - mTop * ext); ctx.lineTo(x + ext, yTop + mTop * ext);
    ctx.stroke();
    if (ex.lower > 0.05) {
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - rx, yBot - mBot * rx); ctx.lineTo(x + rx, yBot + mBot * rx);
      ctx.stroke();
    }
  }

  function drawTongue(ctx, look, ex, time, y0) {
    var tl = ex.tongue;
    if (tl < 0.03) return;
    ctx.save();
    ctx.translate(0, y0);
    ctx.rotate(Math.sin(time * 15) * 0.2 * tl);
    var th = 4 + 10 * tl, tw = 5.4;
    ctx.beginPath();
    ctx.moveTo(-tw, -1);
    ctx.lineTo(-tw, th - tw);
    ctx.bezierCurveTo(-tw, th + 2.2, tw, th + 2.2, tw, th - tw);
    ctx.lineTo(tw, -1);
    ctx.closePath();
    ctx.fillStyle = look.tongue; ctx.fill();
    ctx.strokeStyle = look.outline; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 1.5); ctx.lineTo(0, th - 2.5);
    ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }

  function drawMouth(ctx, look, ex, time) {
    var ny = 13.6, m = ex.mouth;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = look.outline; ctx.lineWidth = 2.2;
    var openPath = function () {
      ctx.beginPath();
      ctx.moveTo(-9.5, ny + 1.5);
      ctx.quadraticCurveTo(0, ny + 4.8, 9.5, ny + 1.5);
      ctx.bezierCurveTo(9.5, ny + 14.5, -9.5, ny + 14.5, -9.5, ny + 1.5);
      ctx.closePath();
    };
    if (m === 'open') {
      openPath();
      ctx.fillStyle = '#7a2b3b'; ctx.fill();
      ctx.stroke();
      drawTongue(ctx, look, ex, time, ny + 6);
      return;
    }
    drawTongue(ctx, look, ex, time, ny + 2.2);
    ctx.beginPath();
    if (m === 'smirk') {
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(-2.6, ny + 6.2, -9, ny + 3);
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(5.2, ny + 8.6, 14, ny - 0.6);
      ctx.moveTo(14, ny - 0.6); ctx.quadraticCurveTo(15.6, ny - 2.2, 16.2, ny - 4.8);
    } else if (m === 'w') {
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(-2.6, ny + 6.4, -9.5, ny + 2.8);
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(2.6, ny + 6.4, 9.5, ny + 2.8);
    } else if (m === 'small') {
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(-1.4, ny + 3.6, -5, ny + 2);
      ctx.moveTo(0, ny); ctx.quadraticCurveTo(1.4, ny + 3.6, 5, ny + 2);
    } else if (m === 'wavy') {
      var ph = Math.sin(time * 9) * 1.2;
      ctx.moveTo(-12, ny + 5 + ph);
      ctx.quadraticCurveTo(-9, ny + 0.5, -6, ny + 5);
      ctx.quadraticCurveTo(-3, ny + 9.5, 0, ny + 5);
      ctx.quadraticCurveTo(3, ny + 0.5, 6, ny + 5);
      ctx.quadraticCurveTo(9, ny + 9.5, 12, ny + 5 - ph);
    } else {
      ctx.moveTo(-7.5, ny + 6.4); ctx.quadraticCurveTo(0, ny + 3.4, 7.5, ny + 6.4);
    }
    ctx.stroke();
    // 小尖牙
    if (ex.fang > 0.05 && (m === 'smirk' || m === 'w')) {
      var f = ex.fang, fx = m === 'smirk' ? 6.6 : 4.2, fy = m === 'smirk' ? ny + 4.1 : ny + 3.8;
      ctx.beginPath();
      ctx.moveTo(fx - 2.1 * f, fy + 0.5);
      ctx.lineTo(fx + 2.1 * f, fy - 0.5);
      ctx.lineTo(fx + 0.3 * f, fy + 5.2 * f);
      ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = 1.3; ctx.stroke();
    }
  }

  function drawFace(ctx, look, ex, time) {
    var s, i;
    drawEye(ctx, -16.5, -1, -1, look, ex, time);
    drawEye(ctx, 16.5, -1, 1, look, ex, time);
    if (ex.blush > 0.02) {
      ctx.fillStyle = rgba('#ff6b81', 0.4 * Math.min(1, ex.blush));
      for (s = -1; s <= 1; s += 2) { ellipse(ctx, s * 28, 12.5, 7.5, 4.2, 0); ctx.fill(); }
    }
    // 胡须
    ctx.strokeStyle = rgba(look.outline, 0.75);
    ctx.lineWidth = 1.15; ctx.lineCap = 'round';
    var wy = [8, 14.5, 21], wx = [40, 42, 39];
    for (s = -1; s <= 1; s += 2) {
      for (i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(s * 22, 13.5 + i * 1.2); ctx.lineTo(s * wx[i], wy[i]); ctx.stroke();
      }
    }
    // 鼻子
    ctx.beginPath();
    ctx.moveTo(-3.4, 9);
    ctx.quadraticCurveTo(0, 7.6, 3.4, 9);
    ctx.quadraticCurveTo(1.6, 12.6, 0, 13.6);
    ctx.quadraticCurveTo(-1.6, 12.6, -3.4, 9);
    ctx.closePath();
    ctx.fillStyle = look.nose; ctx.fill();
    ctx.strokeStyle = look.outline; ctx.lineWidth = 1.2; ctx.stroke();
    drawMouth(ctx, look, ex, time);
  }

  function drawHeadFx(ctx, look, ex, time) {
    var i;
    if (ex.sweat > 0.05) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ex.sweat);
      ctx.translate(37, -22 + Math.sin(time * 3) * 1.2);
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.bezierCurveTo(5, 0, 5, 5, 0, 5);
      ctx.bezierCurveTo(-5, 5, -5, 0, 0, -7);
      ctx.closePath();
      ctx.fillStyle = '#a9dcff'; ctx.fill();
      ctx.strokeStyle = '#4a90c2'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    }
    if (ex.anger > 0.05) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ex.anger);
      ctx.translate(33, -31);
      var pulse = 1 + 0.12 * Math.sin(time * 14);
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = '#e5484d'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(-4.6, -4.6, 5, Math.PI * 0.95, Math.PI * 1.55); ctx.stroke();
      ctx.beginPath(); ctx.arc(4.6, -4.6, 5, Math.PI * 1.45, Math.PI * 2.05); ctx.stroke();
      ctx.beginPath(); ctx.arc(4.6, 4.6, 5, Math.PI * 1.95, Math.PI * 2.55); ctx.stroke();
      ctx.beginPath(); ctx.arc(-4.6, 4.6, 5, Math.PI * 0.45, Math.PI * 1.05); ctx.stroke();
      ctx.restore();
    }
    if (ex.spiral > 0.5) {
      for (i = 0; i < 3; i++) {
        var a = time * 4.2 + i * TAU / 3;
        star(ctx, Math.cos(a) * 34, -45 + Math.sin(a) * 9, 5.2, time * 3 + i);
        ctx.fillStyle = '#ffd23f'; ctx.fill();
        ctx.strokeStyle = look.outline; ctx.lineWidth = 1.4; ctx.stroke();
      }
    }
    if (ex.zzz > 0.05) {
      ctx.fillStyle = look.outline;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (i = 0; i < 3; i++) {
        var ph = (time * 0.45 + i / 3) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * Math.min(1, ex.zzz);
        ctx.font = '800 ' + (8 + ph * 9).toFixed(1) + 'px "Arial Rounded MT Bold", "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('Z', 30 + ph * 26, -30 - ph * 30);
      }
      ctx.globalAlpha = 1;
    }
    if (ex.snot > 0.05) {
      var r = (5.5 + 4 * (0.5 + 0.5 * Math.sin(time * 1.7))) * Math.min(1, ex.snot);
      ellipse(ctx, 5 + r * 0.6, 13 + r * 0.3, r, r, 0);
      ctx.fillStyle = 'rgba(178,224,255,0.55)'; ctx.fill();
      ctx.strokeStyle = 'rgba(110,170,225,0.95)'; ctx.lineWidth = 1.3; ctx.stroke();
      ellipse(ctx, 5 + r * 0.25, 13 - r * 0.05, r * 0.25, r * 0.25, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    }
  }

  function drawHead(ctx, look, ex, time, back) {
    var flat = ex.earFlat || 0;
    var earL = look.fur, earR = look.fur;
    if (look.pattern === 'calico') { earL = look.patchA; earR = look.patchB; }
    if (look.pattern === 'point') { earL = earR = look.point; }
    // 偶尔抖一下耳朵
    var tw = Math.max(0, Math.sin(time * 0.9) - 0.93) * 3.2;
    drawEar(ctx, -1, look, flat, back, earL, tw);
    drawEar(ctx, 1, look, flat, back, earR, 0);
    headPath(ctx);
    ctx.fillStyle = look.fur; ctx.fill();
    ctx.save();
    headPath(ctx); ctx.clip();
    headPattern(ctx, look, back);
    ctx.restore();
    headPath(ctx);
    outline(ctx, look);
    if (!back) drawFace(ctx, look, ex, time);
    drawHeadFx(ctx, look, ex, time);
  }

  /* ---------- 整只猫 ----------
   * pose: { x, y, angle, limbs: [{x,y}×4], tail: [{x,y}] }（世界坐标）
   * opt:  { scale, back, squash, wiggle }
   */
  function drawCat(ctx, pose, look, ex, time, opt) {
    var s = opt.scale;
    var ca = Math.cos(pose.angle), sa = Math.sin(pose.angle);
    var squash = opt.squash == null ? 1 : Math.max(0.05, opt.squash);
    function L(p) {
      var dx = (p.x - pose.x) / s, dy = (p.y - pose.y) / s;
      return { x: dx * ca - dy * sa, y: dx * sa + dy * ca };
    }
    var limbs = pose.limbs.map(L), tail = pose.tail.map(L);
    var back = !!opt.back, i;

    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(-pose.angle);
    ctx.scale(s * squash, s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    if (!back) drawTail(ctx, tail, look, false);
    drawLimb(ctx, -14, 61, limbs[2], -1, 11.5, look, true);
    drawLimb(ctx, 14, 61, limbs[3], 1, 11.5, look, true);
    drawBody(ctx, look, back, time, opt);
    drawHarness(ctx, look, back);
    drawLimb(ctx, -15, 16, limbs[0], -1, 10.5, look, false);
    drawLimb(ctx, 15, 16, limbs[1], 1, 10.5, look, false);
    if (back) {
      drawTail(ctx, tail, look, true);
      drawButt(ctx, look, time, opt);
    }

    // 头：比身体更愿意保持水平
    ctx.save();
    ctx.rotate(pose.angle * 0.45);
    ctx.translate(0, -20);
    drawHead(ctx, look, ex, time, back);
    ctx.restore();
    ctx.restore();
    void i;
  }

  /* ---------- 绳子 ---------- */
  function drawRope(ctx, xs, ys, n, look, width) {
    var i, d, ux, uy, nx, ny, pos;
    function path() {
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (var j = 1; j < n; j++) {
        ctx.quadraticCurveTo(xs[j], ys[j], (xs[j] + xs[j + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
      }
      ctx.lineTo(xs[n], ys[n]);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = look.outline; ctx.lineWidth = width + 2.4; ctx.stroke();
    path(); ctx.strokeStyle = look.color; ctx.lineWidth = width; ctx.stroke();
    // 拧绳的斜纹
    ctx.strokeStyle = look.shade; ctx.lineWidth = Math.max(1, width * 0.42);
    var step = width * 2.3, acc = step * 0.5;
    for (i = 1; i <= n; i++) {
      var dx = xs[i] - xs[i - 1], dy = ys[i] - ys[i - 1];
      d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-6) continue;
      ux = dx / d; uy = dy / d; nx = -uy; ny = ux;
      pos = step - acc;
      while (pos < d) {
        var cx = xs[i - 1] + ux * pos, cy = ys[i - 1] + uy * pos;
        ctx.beginPath();
        ctx.moveTo(cx - nx * width * 0.4 - ux * width * 0.32, cy - ny * width * 0.4 - uy * width * 0.32);
        ctx.lineTo(cx + nx * width * 0.4 + ux * width * 0.32, cy + ny * width * 0.4 + uy * width * 0.32);
        ctx.stroke();
        pos += step;
      }
      acc = (acc + d) % step;
    }
  }

  function ropeLook(color, outlineColor) {
    return { color: color, outline: outlineColor || shade(color, -0.55), shade: shade(color, -0.22) };
  }

  /* ---------- 气泡 ---------- */
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /*
   * opt: { fontSize, font, pop (0..1 弹出进度), alpha, minX, maxX, minY, maxY }
   * 返回气泡外框（世界坐标），用于局部重绘。
   */
  function drawBubble(ctx, text, ax, ay, look, opt) {
    var size = opt.fontSize, padX = size * 0.8, h = size * 1.95;
    ctx.font = '600 ' + size + 'px ' + opt.font;
    var tw = ctx.measureText(text).width, w = tw + padX * 2;
    var bx = ax + 16, by = ay - h - 12;
    bx = clamp(bx, opt.minX + 4, Math.max(opt.minX + 4, opt.maxX - w - 4));
    by = clamp(by, opt.minY + 4, Math.max(opt.minY + 4, opt.maxY - h - 4));
    var k = Math.max(0.05, opt.pop);
    ctx.save();
    ctx.globalAlpha = clamp(opt.alpha, 0, 1);
    // 以尖角为缩放中心
    ctx.translate(ax, ay);
    ctx.scale(k, k);
    ctx.translate(-ax, -ay);
    var tx = clamp(ax + 6, bx + 16, bx + w - 16);
    ctx.beginPath();
    roundRect(ctx, bx, by, w, h, h * 0.42);
    ctx.moveTo(tx - 7, by + h - 1.5);
    ctx.lineTo(ax + 3, ay - 3);
    ctx.lineTo(tx + 7, by + h - 1.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = look.outline; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tx - 6.2, by + h - 3.2, 12.4, 4);
    ctx.fillStyle = '#2b2b2b';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w / 2, by + h / 2 + size * 0.04);
    ctx.restore();
    return { x: bx - 6, y: by - 6, w: w + 12, h: h + 12 + (ay - by - h) + 8 };
  }

  root.PetCat = {
    EXPR: EXPR, EXPR_KEYS: EXPR_KEYS, cloneExpr: cloneExpr, blendExpr: blendExpr,
    resolveLook: resolveLook, shade: shade, rgba: rgba,
    drawCat: drawCat, drawRope: drawRope, ropeLook: ropeLook, drawBubble: drawBubble
  };
})(typeof window !== 'undefined' ? window : globalThis);
