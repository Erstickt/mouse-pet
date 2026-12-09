/*
 * 绳子 + 猫的物理模拟。
 * - 固定步长 Verlet 积分 + 位置约束求解
 * - 绳子只抗拉、不抗压（可以松弛）；猫身是“挂点 → 重心”的一根刚性连杆
 * - 四肢是挂在身上的小摆，尾巴是带弹性的链条
 */
(function (root) {
  'use strict';

  var DT = 1 / 120;
  var TAU = Math.PI * 2;
  var SIT = 0.06;   // 落地后每次约束迭代把身体扶正的比例

  function lerp(a, b, t) { return a + (b - a) * t; }

  // 四肢（单位坐标：原点 = 挂点，y 轴指向屁股）
  var LIMBS = [
    { ox: -15, oy: 16, len: 32, restX: -0.20, restY: 0.98, paw: 6.8, side: -1 },
    { ox: 15, oy: 16, len: 32, restX: 0.20, restY: 0.98, paw: 6.8, side: 1 },
    { ox: -14, oy: 61, len: 28, restX: -0.30, restY: 0.95, paw: 7.6, side: -1 },
    { ox: 14, oy: 61, len: 28, restX: 0.30, restY: 0.95, paw: 7.6, side: 1 }
  ];

  // 尾巴的静止形状（相对尾巴根部）：自然下垂 / 翘起来
  var TAIL_DOWN = [[0, 0], [5, 7], [11, 15], [14, 25], [12, 35], [5, 42], [-4, 44]];
  var TAIL_UP = [[0, 0], [-3, -9], [-2, -19], [3, -27], [10, -31], [17, -27], [18, -19]];
  var TAIL_N = TAIL_DOWN.length;

  function RopeSim() {
    this.params = {
      length: 170,      // 绳长（像素）
      segments: 16,     // 绳段数
      gravity: 2400,    // 重力加速度（像素/秒²）
      ropeDamp: 0.988,  // 绳子每步的速度保留系数
      catDamp: 0.990,   // 猫每步的速度保留系数
      righting: 36,     // 猫把头转回朝上的力度
      couple: 3,        // 翻正力矩在挂点上的反作用比例
      maxSpeed: 800,    // 猫的最大速度（像素/秒），决定摆动幅度
      maxRopeSpeed: 3000,
      catScale: 1,      // 猫的缩放
      comDist: 44,      // 挂点到重心的距离（像素）
      bottom: 36,       // 重心到屁股底部的距离（像素）
      headClear: 6,
      limbBias: 70,
      tailK: 420, tailKT: 90, tailSway: 260,
      slackGravity: 0.4, // 绳子松弛时猫的重力比例：越小掉得越慢，鼠标越容易按住它
      tailLift: 0       // 0 = 尾巴下垂，1 = 尾巴翘起（背面亮屁股时用）
    };
    this.ax = 0; this.ay = 0;
    this.avx = 0; this.avy = 0;
    this.floorY = 1e9;
    this.time = 0;
    this.landed = false; this.landedTime = 0;
    this.pinned = false;   // 被鼠标按住时定住不动
    this.angle = 0; this.angVel = 0; this.speed = 0;
    this.cx = 0; this.cy = 0; this.pcx = 0; this.pcy = 0;
    this._alloc();
  }

  RopeSim.prototype._alloc = function () {
    var n = this.params.segments, i;
    this.n = n;
    this.x = new Float64Array(n + 1); this.y = new Float64Array(n + 1);
    this.px = new Float64Array(n + 1); this.py = new Float64Array(n + 1);
    this.limbs = LIMBS.map(function () { return { x: 0, y: 0, px: 0, py: 0 }; });
    this.tail = [];
    for (i = 0; i < TAIL_N; i++) this.tail.push({ x: 0, y: 0, px: 0, py: 0 });
    this.tailSeg = [];
    for (i = 1; i < TAIL_N; i++) {
      var dx = TAIL_DOWN[i][0] - TAIL_DOWN[i - 1][0], dy = TAIL_DOWN[i][1] - TAIL_DOWN[i - 1][1];
      this.tailSeg.push(Math.sqrt(dx * dx + dy * dy));
    }
    this._inited = false;
  };

  RopeSim.prototype.configure = function (p) {
    var P = this.params;
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) P[k] = p[k];
    P.segments = Math.max(6, Math.min(48, Math.round(P.segments)));
    P.length = Math.max(30, P.length);
    if (P.segments !== this.n) this._alloc();
  };

  // 身体局部坐标（单位）→ 世界坐标（像素）
  RopeSim.prototype._toWorld = function (lx, ly) {
    var P = this.params, n = this.n;
    var ang = Math.atan2(this.cx - this.x[n], this.cy - this.y[n]);
    var ca = Math.cos(ang), sa = Math.sin(ang), S = P.catScale;
    this._tx = this.x[n] + (lx * ca + ly * sa) * S;
    this._ty = this.y[n] + (-lx * sa + ly * ca) * S;
  };

  RopeSim.prototype._placeLimbs = function () {
    var P = this.params, i;
    for (i = 0; i < LIMBS.length; i++) {
      var d = LIMBS[i], lb = this.limbs[i];
      this._toWorld(d.ox, d.oy);
      var pvx = this._tx, pvy = this._ty;
      this._toWorld(d.ox + d.restX * d.len, d.oy + d.restY * d.len);
      lb.x = lb.px = this._tx; lb.y = lb.py = this._ty;
      this._toWorld(0, lerp(72, 56, P.tailLift));
      var bx = this._tx, by = this._ty;
      if (i === 0) {
        for (var j = 0; j < TAIL_N; j++) {
          var rx = lerp(TAIL_DOWN[j][0], TAIL_UP[j][0], P.tailLift);
          var ry = lerp(TAIL_DOWN[j][1], TAIL_UP[j][1], P.tailLift);
          this._toWorld(rx, ry + lerp(72, 56, P.tailLift));
          this.tail[j].x = this.tail[j].px = this._tx;
          this.tail[j].y = this.tail[j].py = this._ty;
        }
      }
      void pvx; void pvy; void bx; void by;
    }
  };

  RopeSim.prototype.reset = function (ax, ay) {
    var P = this.params, n = this.n, seg = P.length / n;
    this.ax = ax; this.ay = ay;
    for (var i = 0; i <= n; i++) {
      this.x[i] = this.px[i] = ax;
      this.y[i] = this.py[i] = ay + i * seg;
    }
    this.cx = this.pcx = ax;
    this.cy = this.pcy = ay + P.length + P.comDist;
    if (this.cy + P.bottom > this.floorY) this.cy = this.pcy = this.floorY - P.bottom;
    this._placeLimbs();
    this._inited = true;
  };

  RopeSim.prototype.step = function (ax, ay, dt) {
    if (!this._inited) this.reset(ax, ay);
    dt = dt || DT;
    var P = this.params, n = this.n, S = P.catScale, i, it;
    var g = P.gravity * dt * dt;
    var seg = P.length / n, L2 = P.comDist;
    var x = this.x, y = this.y, px = this.px, py = this.py;
    var floorY = this.floorY;
    var pinned = this.pinned;

    // 挂点的速度：主进程每 8 毫秒才采样一次鼠标，一步一步看会一跳一跳的，
    // 平滑一下再用，否则"鼠标正往下走"这个判断会一半步长成立、一半不成立
    this.avx += ((ax - this.ax) / dt - this.avx) * 0.12;
    this.avy += ((ay - this.ay) / dt - this.avy) * 0.12;
    this.ax = ax; this.ay = ay;

    // 积分
    for (i = 1; i <= n; i++) {
      if (pinned && i === n) continue;            // 猫被定住：挂点不动
      var vx = (x[i] - px[i]) * P.ropeDamp, vy = (y[i] - py[i]) * P.ropeDamp;
      px[i] = x[i]; py[i] = y[i];
      x[i] += vx; y[i] += vy + g;
    }
    var cvx = (this.cx - this.pcx) * P.catDamp;
    var cvy = (this.cy - this.pcy) * P.catDamp;
    // 猫的本能：不管被怎么甩，都要把头转回朝上（绕挂点的角度弹簧）
    var phi = Math.atan2(this.cx - x[n], this.cy - y[n]);
    var tang = -P.righting * phi * L2 * dt * dt;
    // 鼠标正在往下够猫（绳子松了、鼠标在猫上方）时，猫掉得慢一点，这样容易按住它。
    // 其余情况照常掉：猫被甩到鼠标上方时不会倒着挂很久。
    var rx0 = ax - x[n], ry0 = ay - y[n];
    var slack = rx0 * rx0 + ry0 * ry0 < P.length * P.length * 0.94;
    var cg = (slack && ry0 < 0 && this.avy > 40) ? g * P.slackGravity : g;
    if (!pinned) {
      cvx += tang * Math.cos(phi);
      cvy -= tang * Math.sin(phi);
      // 反作用力作用在挂点上（挂点比重心轻），这样落地时能自己坐起来
      x[n] -= tang * Math.cos(phi) * P.couple;
      y[n] += tang * Math.sin(phi) * P.couple;
    }
    this.pcx = this.cx; this.pcy = this.cy;
    if (!pinned) { this.cx += cvx; this.cy += cvy + cg; }

    var landed = false, dx, dy, d, k;
    x[0] = px[0] = ax; y[0] = py[0] = ay;

    for (it = 0; it < 10; it++) {
      // 绳段：只在被拉长时收紧
      for (i = 0; i < n; i++) {
        dx = x[i + 1] - x[i]; dy = y[i + 1] - y[i];
        d = Math.sqrt(dx * dx + dy * dy);
        if (d > seg) {
          k = (d - seg) / d;
          if (i === 0) { x[1] -= dx * k; y[1] -= dy * k; }
          else if (pinned && i === n - 1) { x[i] += dx * k; y[i] += dy * k; }   // 猫被定住：只动绳子的这一端
          else { k *= 0.5; x[i] += dx * k; y[i] += dy * k; x[i + 1] -= dx * k; y[i + 1] -= dy * k; }
        }
      }
      // 猫身连杆：挂点轻、重心重
      if (!pinned) {
        dx = this.cx - x[n]; dy = this.cy - y[n];
        d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        k = (d - L2) / d;
        x[n] += dx * k * 0.8; y[n] += dy * k * 0.8;
        this.cx -= dx * k * 0.2; this.cy -= dy * k * 0.2;
      }
      // 长程约束：任何一点离鼠标不超过绳长，绳子不会被拉长
      for (i = 1; i <= n; i++) {
        if (pinned && i === n) continue;
        dx = x[i] - ax; dy = y[i] - ay;
        d = Math.sqrt(dx * dx + dy * dy);
        var md = i * seg;
        if (d > md) { k = md / d; x[i] = ax + dx * k; y[i] = ay + dy * k; }
      }
      if (!pinned) {
        dx = this.cx - ax; dy = this.cy - ay;
        d = Math.sqrt(dx * dx + dy * dy);
        var md2 = P.length + L2;
        if (d > md2) { k = md2 / d; this.cx = ax + dx * k; this.cy = ay + dy * k; }
      }
      // 地面
      if (this.cy + P.bottom > floorY) { this.cy = floorY - P.bottom; landed = true; }
      if (y[n] + P.headClear > floorY) y[n] = floorY - P.headClear;
      for (i = 1; i < n; i++) if (y[i] + 2 > floorY) y[i] = floorY - 2;
      // 落地后绳子松了：猫以屁股为轴坐正（把挂点抬到重心正上方）
      if (landed) {
        x[n] += (this.cx - x[n]) * SIT;
        y[n] += (this.cy - L2 - y[n]) * SIT;
      }
    }

    if (landed) {
      // 落地：水平方向有摩擦，竖直方向不弹
      this.pcx = this.cx - (this.cx - this.pcx) * 0.86;
      this.pcy = this.cy;
    }

    // 限速：被绳子猛拽时不会一下子飞过头顶
    var maxV = P.maxSpeed * dt, dvx = this.cx - this.pcx, dvy = this.cy - this.pcy;
    var vv = dvx * dvx + dvy * dvy;
    if (vv > maxV * maxV) {
      var sc = maxV / Math.sqrt(vv);
      this.pcx = this.cx - dvx * sc;
      this.pcy = this.cy - dvy * sc;
    }
    var maxR = P.maxRopeSpeed * dt;
    for (i = 1; i <= n; i++) {
      var rvx = x[i] - px[i], rvy = y[i] - py[i], r2 = rvx * rvx + rvy * rvy;
      if (r2 > maxR * maxR) {
        var rs = maxR / Math.sqrt(r2);
        px[i] = x[i] - rvx * rs;
        py[i] = y[i] - rvy * rs;
      }
    }

    var ang = Math.atan2(this.cx - x[n], this.cy - y[n]);
    var ca = Math.cos(ang), sa = Math.sin(ang);
    var nxp = this.x[n], nyp = this.y[n];

    // 四肢
    for (i = 0; i < LIMBS.length; i++) {
      var def = LIMBS[i], lb = this.limbs[i];
      var pvx = nxp + (def.ox * ca + def.oy * sa) * S;
      var pvy = nyp + (-def.ox * sa + def.oy * ca) * S;
      var len = def.len * S;
      var tvx = (lb.x - lb.px) * 0.965, tvy = (lb.y - lb.py) * 0.965;
      lb.px = lb.x; lb.py = lb.y;
      lb.x += tvx; lb.y += tvy + g * 0.9;
      var tx = pvx + (def.restX * ca + def.restY * sa) * len;
      var ty = pvy + (-def.restX * sa + def.restY * ca) * len;
      lb.x += (tx - lb.x) * P.limbBias * dt * dt;
      lb.y += (ty - lb.y) * P.limbBias * dt * dt;
      var ddx = lb.x - pvx, ddy = lb.y - pvy;
      var dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1e-6;
      lb.x = pvx + ddx / dd * len; lb.y = pvy + ddy / dd * len;
      // 爪子碰到地面：沿着地面往外滑，腿自然弯成坐姿
      var maxY = floorY - def.paw * S * 0.85;
      if (lb.y > maxY) {
        lb.y = maxY;
        var gap = maxY - pvy;
        if (gap < len) {
          var span = Math.sqrt(len * len - gap * gap);
          var sgn = ddx >= 0 ? 1 : -1;
          if (Math.abs(ddx) < 1) sgn = def.side;
          lb.x = pvx + span * sgn;
        }
        lb.px = lb.x - (lb.x - lb.px) * 0.6;
      }
    }

    // 尾巴
    var lift = P.tailLift, baseY = lerp(72, 56, lift);
    var bx = nxp + (0 * ca + baseY * sa) * S;
    var by = nyp + (-0 * sa + baseY * ca) * S;
    for (i = 0; i < TAIL_N; i++) {
      var tp = this.tail[i];
      var rx = lerp(TAIL_DOWN[i][0], TAIL_UP[i][0], lift);
      var ry = lerp(TAIL_DOWN[i][1], TAIL_UP[i][1], lift);
      var ttx = bx + (rx * ca + ry * sa) * S;
      var tty = by + (-rx * sa + ry * ca) * S;
      var kk = lerp(P.tailK, P.tailKT, i / (TAIL_N - 1));
      var vvx = (tp.x - tp.px) * 0.94, vvy = (tp.y - tp.py) * 0.94;
      tp.px = tp.x; tp.py = tp.y;
      tp.x += vvx + (ttx - tp.x) * kk * dt * dt;
      tp.y += vvy + (tty - tp.y) * kk * dt * dt + g * 0.2;
      // 轻轻摆动
      tp.x += Math.sin(this.time * 2.6 + i * 0.7) * P.tailSway * (i / TAIL_N) * dt * dt;
    }
    this.tail[0].x = bx; this.tail[0].y = by;
    for (it = 0; it < 3; it++) {
      for (i = 1; i < TAIL_N; i++) {
        var a = this.tail[i - 1], b = this.tail[i];
        dx = b.x - a.x; dy = b.y - a.y;
        d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        k = this.tailSeg[i - 1] * S / d;
        b.x = a.x + dx * k; b.y = a.y + dy * k;
        if (b.y > floorY - 3) b.y = floorY - 3;
      }
    }

    // 派生量
    var da = ang - this.angle;
    if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU;
    this.angVel = lerp(this.angVel, da / dt, 0.08);
    this.angle = ang;
    var sp = Math.sqrt((this.cx - this.pcx) * (this.cx - this.pcx) + (this.cy - this.pcy) * (this.cy - this.pcy)) / dt;
    this.speed = lerp(this.speed, sp, 0.08);
    this.landed = landed;
    this.landedTime = landed ? this.landedTime + dt : 0;
    this.time += dt;
  };

  // 猫头中心的世界坐标（给气泡等用）
  RopeSim.prototype.headPoint = function () {
    var P = this.params, n = this.n;
    var ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    this._hx = this.x[n] + (-20 * sa) * P.catScale;
    this._hy = this.y[n] + (-20 * ca) * P.catScale;
  };

  root.PetPhysics = { RopeSim: RopeSim, DT: DT, LIMBS: LIMBS };
})(typeof window !== 'undefined' ? window : globalThis);
