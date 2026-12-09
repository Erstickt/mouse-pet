/*
 * 叠加层：一张透明画布，物理 + 行为 + 绘制。
 * 只通过 api 和外界通信，所以既能在 Electron 里跑，也能在浏览器预览页里跑。
 *
 * api: {
 *   init(): Promise<{ config, displays, displayId, skin? }>
 *   onConfig(cb), onDisplays(cb), onCursor(cb), onVisible(cb)
 * }
 */
(function (root) {
  'use strict';

  var P = root.PetPhysics, C = root.PetCat, B = root.PetBrain;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function Overlay(canvas, api) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.api = api;
    this.sim = new P.RopeSim();
    this.brain = new B.Brain();
    this.cfg = null;
    this.displays = [];
    this.displayId = null;
    this.me = null;
    this.ox = 0; this.oy = 0;
    this.dpr = 1;
    this.cursor = { x: 0, y: 0 };
    this.hasCursor = false;
    this.visible = true;
    this.ready = false;
    this.dirty = null;
    this.acc = 0;
    this.last = 0;
    this.scale = 1;
    this.look = null;
    this.rope = null;
    this.ropeWidth = 3;
    this.anchor = { x: 0, y: 0 };
    this.skin = null;
    this.hit = false;          // 鼠标是否按在猫身上（按住了才让这一块变成可点击的）
    this._pcx = NaN; this._pcy = NaN;
    this.font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    this._frame = this.frame.bind(this);
  }

  Overlay.prototype.start = function () {
    var self = this;
    window.addEventListener('resize', function () { self.resize(); });
    this.resize();
    this.api.onCursor(function (x, y) { self.cursor.x = x; self.cursor.y = y; self.hasCursor = true; });
    this.api.onDisplays(function (d) { self.displays = d; self.locate(); });
    this.api.onVisible(function (v) { self.visible = v; });
    this.api.onConfig(function (cfg, skin) { self.applyConfig(cfg, skin); });
    this.api.init().then(function (init) {
      self.displays = init.displays || [];
      self.displayId = init.displayId;
      self.locate();
      self.applyConfig(init.config, init.skin);
      if (init.cursor) {
        self.cursor.x = init.cursor.x; self.cursor.y = init.cursor.y; self.hasCursor = true;
      }
      if (!self.hasCursor && self.me) {
        self.cursor.x = self.me.bounds.x + self.me.bounds.width / 2;
        self.cursor.y = self.me.bounds.y + self.me.bounds.height * 0.3;
      }
      self.ready = true;
      self.last = performance.now();
      requestAnimationFrame(self._frame);
    });
  };

  Overlay.prototype.locate = function () {
    for (var i = 0; i < this.displays.length; i++) {
      if (this.displays[i].id === this.displayId) {
        this.me = this.displays[i];
        this.ox = this.me.bounds.x;
        this.oy = this.me.bounds.y;
        this.resize();
        return;
      }
    }
  };

  Overlay.prototype.resize = function () {
    var dpr = window.devicePixelRatio || 1;
    var w = Math.max(1, Math.round(window.innerWidth * dpr));
    var h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
      this.canvas.style.width = window.innerWidth + 'px';
      this.canvas.style.height = window.innerHeight + 'px';
    }
    this.dpr = dpr;
    this.dirty = null;
  };

  // 载入自定义图片皮肤：{ manifest: { anchor:[x,y], com:[x,y], scale, fps }, frames: { 状态: [图片地址...] } }
  Overlay.prototype.loadSkin = function (skin) {
    var imgs = {};
    Object.keys(skin.frames || {}).forEach(function (state) {
      imgs[state] = skin.frames[state].map(function (src) { var im = new Image(); im.src = src; return im; });
    });
    this.skin = { m: skin.manifest, imgs: imgs };
  };

  Overlay.prototype.applyConfig = function (cfg, skin) {
    this.cfg = cfg;
    var h = this.me ? this.me.bounds.height : 1080;
    var auto = cfg.cat.autoScale ? clamp(h / 1080, 0.85, 1.5) : 1;
    var S = this.scale = cfg.cat.size * auto;
    this.look = C.resolveLook(cfg.cat.skin, cfg.cat.colors);
    this.rope = C.ropeLook(cfg.rope.color, cfg.rope.outline || null);
    this.ropeWidth = clamp(cfg.rope.width * (0.6 + 0.4 * S), 1, 14);
    this.anchor.x = cfg.rope.anchorX; this.anchor.y = cfg.rope.anchorY;
    if (cfg.speech.font) this.font = cfg.speech.font;

    var comDist = 44 * S, bottom = 36 * S;
    this.skin = null;
    if (skin && skin.frames) {
      this.loadSkin(skin);
      var m = skin.manifest, im = skin.frames.idle && skin.frames.idle[0];
      var k = S * (m.scale || 1);
      if (im && im.naturalWidth) {
        var ax = m.anchor[0] * im.naturalWidth, ay = m.anchor[1] * im.naturalHeight;
        var cx = m.com[0] * im.naturalWidth, cy = m.com[1] * im.naturalHeight;
        comDist = Math.sqrt((cx - ax) * (cx - ax) + (cy - ay) * (cy - ay)) * k;
        bottom = Math.max(8, im.naturalHeight - cy) * k;
      }
    }
    this.sim.configure({
      length: cfg.rope.length,
      segments: cfg.rope.segments,
      gravity: 2400 * cfg.physics.gravity,
      ropeDamp: Math.pow(0.988, cfg.physics.damping),
      catDamp: Math.pow(0.990, cfg.physics.damping),
      righting: 40,
      maxSpeed: 800 * clamp(cfg.physics.swing, 0.2, 2.5),
      catScale: S,
      comDist: comDist,
      bottom: bottom
    });
    this.brain.configure(cfg);
  };

  // 点 (x, y) 在哪块屏幕上；不在任何屏幕上就取最近的一块
  Overlay.prototype.displayAt = function (x, y) {
    var ds = this.displays, best = null, bestD = Infinity;
    for (var i = 0; i < ds.length; i++) {
      var b = ds[i].bounds;
      if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) return ds[i];
      var dx = x < b.x ? b.x - x : (x >= b.x + b.width ? x - (b.x + b.width) : 0);
      var dy = y < b.y ? b.y - y : (y >= b.y + b.height ? y - (b.y + b.height) : 0);
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = ds[i]; }
    }
    return best;
  };

  Overlay.prototype.frame = function (now) {
    requestAnimationFrame(this._frame);
    if (!this.ready) return;
    var dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    var sim = this.sim;
    var ax = this.cursor.x + this.anchor.x, ay = this.cursor.y + this.anchor.y;
    var d = this.displayAt(ax, ay);
    if (d) sim.floorY = d.workArea.y + d.workArea.height - 6;
    this.acc += dt;
    var n = 0;
    while (this.acc >= P.DT && n < 10) {
      sim.params.tailLift = this.brain.turn;
      sim.step(ax, ay, P.DT);
      this.acc -= P.DT;
      n++;
    }
    if (n === 10) this.acc = 0;
    this.updateHit(sim, dt);
    this.brain.update(dt, sim, ax, ay);
    this.draw(now / 1000);
  };

  // 抓猫：鼠标从上面往下够到猫身上，猫就僵住不动（猫挂在鼠标下面，不定住的话鼠标永远追不上它），
  // 同时通知主进程把这一块变成可点击的；鼠标离开后再放开。
  Overlay.prototype.updateHit = function (sim, dt) {
    var S = this.scale, n = sim.n;
    var mx = (sim.x[n] + sim.cx) / 2, my = (sim.y[n] + sim.cy) / 2;
    var dx = this.cursor.x - mx, dy = this.cursor.y - my;
    var d = Math.sqrt(dx * dx + dy * dy);
    var r = 72 * S;
    var vx = this.brain.vx || 0, vy = this.brain.vy || 0;
    var speed = this.brain.speed || 0;
    if (!(dt > 0)) dt = 1 / 240;
    var cvx = 0, cvy = 0;
    if (this._pcx === this._pcx) { cvx = (sim.cx - this._pcx) / dt; cvy = (sim.cy - this._pcy) / dt; }
    this._pcx = sim.cx; this._pcy = sim.cy;
    // 鼠标相对猫的接近速度（沿"鼠标 → 猫"方向）：猫自己晃到鼠标旁边不算数
    var closing = d > 1 ? ((vx - cvx) * -dx + (vy - cvy) * -dy) / d : 0;

    if (!sim.pinned) {
      // 只有"鼠标正往下够到猫"才算抓猫：猫得端正地挂着，鼠标正在往下走、离猫很近、而且在靠近它。
      // 被甩得横过来或者倒着的猫抓不住，所以平时鼠标从猫旁边路过不会把它卡住。
      var upright = Math.abs(sim.angle) < 0.9;
      var reach = upright && Math.abs(dx) < r && vy > 40 && speed < 1200 && closing > 30;
      if (reach && d < r + 40) sim.pinned = true;
    } else {
      var ax = this.cursor.x + this.anchor.x, ay = this.cursor.y + this.anchor.y;
      var rx = ax - sim.x[n], ry = ay - sim.y[n];
      var stretched = Math.sqrt(rx * rx + ry * ry) > sim.params.length + 6;
      if (d > r + 36 || stretched || speed > 2000) sim.pinned = false;
    }

    // 只有真的按住猫的时候才让这一块变成可点击的，否则猫晃过鼠标旁边会吞掉用户的点击
    var grab = sim.pinned && d < r;
    if (grab !== this.hit) {
      this.hit = grab;
      if (typeof window.petHit === 'function') window.petHit(grab);
    }
  };

  Overlay.prototype.drawImageSkin = function (ctx, pose, t) {
    var sk = this.skin, m = sk.m;
    var state = this.brain.skinState();
    var list = sk.imgs[state] || sk.imgs.idle;
    if (!list || !list.length) return;
    var im = list[Math.floor(t * (m.fps || 6)) % list.length];
    if (!im.complete || !im.naturalWidth) return;
    var k = this.scale * (m.scale || 1);
    var w = im.naturalWidth * k, h = im.naturalHeight * k;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(-pose.angle);
    ctx.scale(Math.max(0.05, this.brain.squash), 1);
    ctx.drawImage(im, -m.anchor[0] * w, -m.anchor[1] * h, w, h);
    ctx.restore();
  };

  Overlay.prototype.draw = function (t) {
    var ctx = this.ctx, dpr = this.dpr, sim = this.sim, S = this.scale, brain = this.brain;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.dirty) ctx.clearRect(this.dirty.x, this.dirty.y, this.dirty.w, this.dirty.h);
    this.dirty = null;
    if (!this.visible) return;
    ctx.setTransform(dpr, 0, 0, dpr, -this.ox * dpr, -this.oy * dpr);

    var n = sim.n, i;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    function grow(x, y) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }

    // 绳子
    C.drawRope(ctx, sim.x, sim.y, n, this.rope, this.ropeWidth);
    for (i = 0; i <= n; i++) grow(sim.x[i], sim.y[i]);

    // 猫
    var pose = { x: sim.x[n], y: sim.y[n], angle: sim.angle, limbs: sim.limbs, tail: sim.tail };
    var ext = 150 * S + 24;
    grow(pose.x - ext, pose.y - ext); grow(pose.x + ext, pose.y + ext);
    if (this.skin) {
      this.drawImageSkin(ctx, pose, t);
    } else {
      C.drawCat(ctx, pose, this.look, brain.expr, t, {
        scale: S, back: brain.back, squash: brain.squash, wiggle: brain.wiggle
      });
    }

    // 气泡：只画在猫头所在的那块屏幕上
    var b = brain.bubble;
    if (b) {
      sim.headPoint();
      var bx = sim._hx + 22 * S, by = sim._hy - 30 * S;
      var bd = this.displayAt(bx, by);
      if (bd && bd.id === this.displayId) {
        var age = b.age, pop = Math.min(1, age / 0.2);
        pop = 1 + 2.2 * Math.pow(pop - 1, 3) + 1.2 * Math.pow(pop - 1, 2);   // 略微过冲的弹出
        var alpha = age > b.dur - 0.25 ? Math.max(0, (b.dur - age) / 0.25) : 1;
        var r = C.drawBubble(ctx, b.text, bx, by, this.look, {
          fontSize: Math.round(15 * (0.75 + 0.25 * S)), font: this.font, pop: pop, alpha: alpha,
          minX: bd.bounds.x, maxX: bd.bounds.x + bd.bounds.width,
          minY: bd.bounds.y, maxY: bd.bounds.y + bd.bounds.height
        });
        grow(r.x, r.y); grow(r.x + r.w, r.y + r.h);
      }
    }

    var pad = 8;
    // clearRect uses canvas pixel coordinates after the transform is reset.
    var left = Math.floor((x0 - pad - this.ox) * dpr);
    var top = Math.floor((y0 - pad - this.oy) * dpr);
    var right = Math.ceil((x1 + pad - this.ox) * dpr);
    var bottom = Math.ceil((y1 + pad - this.oy) * dpr);
    this.dirty = {
      x: left, y: top, w: right - left, h: bottom - top
    };
  };

  root.PetOverlay = Overlay;
})(typeof window !== 'undefined' ? window : globalThis);
