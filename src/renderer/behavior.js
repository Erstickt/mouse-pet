/*
 * 猫的“脑子”：根据鼠标怎么动、猫怎么晃，决定当前的表情和动作。
 *
 * 状态：idle（贱笑待机） / swing（被甩起来） / dizzy（甩晕） / annoyed（晕完生气） / sleep（睡着）
 * 小动作：taunt（吐舌头嘲讽） / sideeye（斜眼） / butt（转身亮屁股）
 */
(function (root) {
  'use strict';

  var C = root.PetCat;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function Brain() {
    this.cfg = null;
    this.level = 2;
    this.lines = {};
    this.bubbleChance = 0.75;
    this.anticEvery = [11, 24];
    this.reset();
  }

  Brain.prototype.reset = function () {
    this.mode = 'idle';
    this.modeTime = 0;
    this.idleTime = 0;
    this.landedTime = 0;
    this.landedSaid = false;
    this.energy = 0;
    this.dizzyLeft = 0;
    this.antic = null;
    this.anticTime = 0;
    this.anticDur = 0;
    this.nextAntic = rand(6, 12);
    this.side = 1;
    this.blinkIn = rand(2, 5);
    this.blinkLeft = 0;
    this.turn = 0;          // 0 = 正面，1 = 背面
    this.turnTarget = 0;
    this.bubble = null;
    this.bubbleCool = 0;
    this.expr = C.cloneExpr(C.EXPR.smug);
    this.target = C.cloneExpr(C.EXPR.smug);
    this.exprName = 'smug';
    this.lax = null; this.lay = null;
    this.vx = 0; this.vy = 0; this.pvx = 0; this.pvy = 0;
    this.speed = 0;
    this.lastDir = 0;
    this.swingHold = 0;
    this.wasPinned = false;
    this.pokeT = 0;
  };

  Brain.prototype.configure = function (cfg) {
    this.cfg = cfg;
    var lv = clamp(Math.round(cfg.behavior.cheeky), 0, 3);
    this.level = lv;
    this.bubbleChance = [0, 0.4, 0.75, 1][lv];
    var e = this.anticEvery = [[0, 0], [22, 40], [11, 24], [6, 14]][lv];
    if (lv === 0 || this.nextAntic > e[1]) this.nextAntic = rand(e[0], e[1]);
    var src = (root.PetDefaults && root.PetDefaults.LINES) || {};
    var over = (cfg.speech && cfg.speech.lines) || {};
    var k;
    this.lines = {};
    for (k in src) this.lines[k] = src[k].slice();
    for (k in over) {
      if (Array.isArray(over[k]) && over[k].length) {
        this.lines[k] = over[k].filter(function (s) { return typeof s === 'string' && s.length > 0; });
      }
    }
  };

  Brain.prototype.enter = function (mode) {
    this.mode = mode;
    this.modeTime = 0;
  };

  // 冒一个气泡；返回是否真的说了
  Brain.prototype.say = function (cat) {
    var B = this.cfg.behavior;
    if (!B.speech || this.level === 0 || this.bubbleCool > 0) return false;
    if (Math.random() > this.bubbleChance) return false;
    var list = this.lines[cat];
    if (!list || !list.length) return false;
    var text = pick(list);
    var dur = 1.5 + text.length * 0.16;
    this.bubble = { text: text, age: 0, dur: dur };
    this.bubbleCool = dur + rand(1.5, 3);
    return true;
  };

  // 被鼠标戳了一下（按住猫的时候左键点在它身上）
  Brain.prototype.poke = function () {
    this.pokeT = 0.6;
    this.bubbleCool = 0;          // 被戳了就得立刻回嘴，不等上一句的冷却
    this.say('poke');
  };

  Brain.prototype.startAntic = function () {
    var r = Math.random();
    this.anticTime = 0;
    if (r < 0.48) {
      this.antic = 'taunt'; this.anticDur = 2.2;
      this.say('taunt');
    } else if (r < 0.76 && this.level >= 2 && this.cfg.behavior.antic) {
      this.antic = 'butt'; this.anticDur = 3.4;
      this.turnTarget = 1;
      this.say('butt');
    } else {
      this.antic = 'sideeye'; this.anticDur = 2.4;
      this.side = Math.random() < 0.5 ? -1 : 1;
    }
  };

  Brain.prototype.endAntic = function () {
    this.antic = null;
    this.turnTarget = 0;
    this.nextAntic = rand(this.anticEvery[0], this.anticEvery[1]);
  };

  Brain.prototype.update = function (dt, sim, ax, ay) {
    if (!this.cfg) return;
    // 两次回调的时间戳可能相同（dt = 0），直接做除法会算出 NaN，
    // 而 NaN 一旦进了速度，后面每一帧都恢复不了（猫再也不会晕、眼神也不跟着鼠标走）
    if (!(dt > 0)) dt = 1 / 240;
    var B = this.cfg.behavior, lv = this.level;
    this.modeTime += dt;
    if (this.bubbleCool > 0) this.bubbleCool -= dt;
    if (this.pokeT > 0) this.pokeT -= dt;
    if (this.bubble) {
      this.bubble.age += dt;
      if (this.bubble.age >= this.bubble.dur) this.bubble = null;
    }

    // ---- 鼠标速度（做一点平滑）----
    if (this.lax === null) { this.lax = ax; this.lay = ay; }
    var ivx = (ax - this.lax) / dt, ivy = (ay - this.lay) / dt;
    this.lax = ax; this.lay = ay;
    var k = Math.min(1, dt * 16);
    this.vx += (ivx - this.vx) * k;
    this.vy += (ivy - this.vy) * k;
    if (!isFinite(this.vx) || !isFinite(this.vy)) { this.vx = 0; this.vy = 0; this.pvx = 0; this.pvy = 0; }
    var speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    this.speed = speed;
    if (speed > 14) this.idleTime = 0; else this.idleTime += dt;

    // ---- 甩动能量：来回猛甩才会累积，单次快速移动不会晕 ----
    var jx = (this.vx - this.pvx) / dt, jy = (this.vy - this.pvy) / dt;
    this.pvx = this.vx; this.pvy = this.vy;
    var acc = Math.sqrt(jx * jx + jy * jy);
    this.acc = acc;
    if (B.dizzy > 0) {
      if (acc > 30000 / B.dizzy) this.energy += dt * 0.9;
      var dir = Math.abs(this.vx) > 180 ? (this.vx > 0 ? 1 : -1) : 0;
      if (dir !== 0) {
        if (this.lastDir !== 0 && dir !== this.lastDir) this.energy += 0.28;
        this.lastDir = dir;
      }
      this.energy *= Math.exp(-dt / 1.1);
    } else {
      this.energy = 0;
    }
    if (!isFinite(this.energy)) this.energy = 0;

    // 摆动时表情不该来回闪：一旦算“被甩起来”，就保持一小会儿
    var rawSwing = speed > 260 || Math.abs(sim.angVel) > 2.2 || sim.speed > 520;
    if (rawSwing) this.swingHold = 0.6; else if (this.swingHold > 0) this.swingHold -= dt;
    var swinging = rawSwing || this.swingHold > 0;
    var landed = sim.landed && sim.speed < 80 && Math.abs(sim.angVel) < 1.5;
    if (landed) {
      this.landedTime += dt;
      if (this.landedTime > 0.5 && !this.landedSaid) { this.landedSaid = true; this.say('landed'); }
    } else {
      this.landedTime = 0;
      this.landedSaid = false;
    }

    // ---- 转身动画 ----
    if (this.turn !== this.turnTarget) {
      var st = dt / 0.34;
      this.turn = this.turnTarget > this.turn ? Math.min(this.turnTarget, this.turn + st) : Math.max(this.turnTarget, this.turn - st);
    }

    // ---- 小动作 ----
    if (this.antic) {
      this.anticTime += dt;
      if (this.anticTime > this.anticDur || (this.antic !== 'taunt' && rawSwing)) this.endAntic();
    }

    // ---- 状态机 ----
    if (this.energy > 1 && this.mode !== 'dizzy') {
      this.enter('dizzy');
      this.dizzyLeft = 1.6;
      this.say('dizzy');
      if (this.antic) this.endAntic();
    }
    if (this.mode === 'dizzy') {
      this.dizzyLeft -= dt;
      if (this.dizzyLeft <= 0 && this.energy < 0.3) {
        this.enter('annoyed');
        this.say('annoyed');
      }
    } else if (this.mode === 'annoyed') {
      if (this.modeTime > 2.4) this.enter(swinging ? 'swing' : 'idle');
    } else if (swinging) {
      if (this.mode !== 'swing') {
        this.enter('swing');
        this.say('swing');
      }
    } else if (this.idleTime > B.sleepAfter && !this.antic) {
      if (this.mode !== 'sleep') {
        this.enter('sleep');
        this.say('sleep');
      }
    } else {
      if (this.mode !== 'idle') {
        if (this.mode === 'sleep') this.say('wake');
        this.enter('idle');
      }
      if (!this.antic && lv > 0 && this.idleTime > 1.2) {
        this.nextAntic -= dt;
        if (this.nextAntic <= 0) this.startAntic();
      }
    }

    // ---- 表情 ----
    var name;
    if (this.mode === 'dizzy') name = 'dizzy';
    else if (this.mode === 'annoyed') name = 'annoyed';
    else if (this.mode === 'swing') name = 'wheee';
    else if (this.mode === 'sleep') name = 'sleep';
    else if (this.antic === 'taunt') name = 'taunt';
    else if (this.antic === 'sideeye') name = 'sideeye';
    else if (this.landedTime > 0 && this.landedTime < 1.6) name = 'lookup';
    else name = lv === 0 ? 'calm' : 'smug';

    // 被鼠标按住：定住不动，盯着鼠标看
    if (sim.pinned) {
      if (!this.wasPinned) { this.wasPinned = true; this.say('wake'); }
      name = 'lookup';
    } else {
      this.wasPinned = false;
    }
    // 刚被戳了一下：不爽（盖过上面所有表情）
    if (this.pokeT > 0) name = 'annoyed';

    var T = C.EXPR[name], tg = this.target, i;
    for (i = 0; i < C.EXPR_KEYS.length; i++) tg[C.EXPR_KEYS[i]] = T[C.EXPR_KEYS[i]] || 0;
    tg.mouth = T.mouth;
    // 眼神跟着鼠标走
    if (name === 'smug') tg.pupilX = clamp(this.vx / 500, -1, 1) * 0.7;
    else if (name === 'sideeye') tg.pupilX = this.side;
    else if (name === 'lookup') {
      tg.pupilX = clamp((ax - sim.cx) / 220, -1, 1);
      tg.pupilY = clamp((ay - sim.cy) / 220, -1, 1);
    } else if (name === 'wheee') tg.pupilX = clamp(this.vx / 900, -1, 1) * 0.6;

    // 眨眼
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) { this.blinkLeft = 0.13; this.blinkIn = rand(2.2, 5.5); }
    if (this.blinkLeft > 0) {
      this.blinkLeft -= dt;
      if (name === 'smug' || name === 'calm' || name === 'sideeye' || name === 'lookup') tg.open = 0;
    }

    C.blendExpr(this.expr, tg, Math.min(1, dt * 14));
    this.exprName = name;
  };

  // 给图片皮肤用：当前该显示哪张图
  Brain.prototype.skinState = function () {
    if (this.turn > 0.5) return 'butt';
    if (this.antic === 'taunt') return 'taunt';
    if (this.mode === 'dizzy' || this.mode === 'annoyed' || this.mode === 'swing' || this.mode === 'sleep') return this.mode;
    if (this.landedTime > 0.5) return 'landed';
    return 'idle';
  };

  Object.defineProperty(Brain.prototype, 'back', { get: function () { return this.turn > 0.5; } });
  Object.defineProperty(Brain.prototype, 'squash', { get: function () { return Math.abs(Math.cos(this.turn * Math.PI)); } });
  Object.defineProperty(Brain.prototype, 'wiggle', { get: function () { return this.antic === 'butt' && this.turn >= 1 ? 1 : 0; } });

  root.PetBrain = { Brain: Brain };
})(typeof window !== 'undefined' ? window : globalThis);
