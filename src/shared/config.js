/*
 * 配置读写（只在主进程里用）。
 * 用户配置在 <userData>/config.json，和 src/shared/defaults.js 里的默认值合并：
 * 只接受类型一致的字段，数值夹到合理范围内，写错了也不会崩。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

require('./defaults.js');
require('./skins.js');

const DEFAULTS = globalThis.PetDefaults.CONFIG;
const BUILTIN_SKINS = globalThis.PetSkins.BUILTIN;

// 数值范围 [最小, 最大]
const RANGE = {
  'rope.length': [30, 1200],
  'rope.segments': [6, 48],
  'rope.width': [1, 14],
  'rope.anchorX': [-400, 400],
  'rope.anchorY': [-400, 400],
  'cat.size': [0.4, 3],
  'physics.gravity': [0.1, 3],
  'physics.damping': [0.5, 2],
  'physics.swing': [0.2, 2.5],
  'behavior.cheeky': [0, 3],
  'behavior.sleepAfter': [3, 600],
  'behavior.dizzy': [0, 3]
};
const INTEGER = { 'rope.segments': true, 'behavior.cheeky': true };

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function freeDict(id, uv) {
  const out = {};
  if (!isObj(uv)) return out;
  if (id === 'cat.colors') {
    for (const k of Object.keys(uv)) {
      if (typeof uv[k] === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(uv[k])) out[k] = uv[k];
    }
  } else if (id === 'speech.lines') {
    for (const k of Object.keys(uv)) {
      if (Array.isArray(uv[k])) out[k] = uv[k].filter((s) => typeof s === 'string' && s.length > 0);
    }
  }
  return out;
}

function merge(def, user, prefix) {
  const out = {};
  for (const key of Object.keys(def)) {
    const dv = def[key];
    const uv = isObj(user) ? user[key] : undefined;
    const id = prefix ? prefix + '.' + key : key;
    if (Array.isArray(dv)) {
      out[key] = Array.isArray(uv) ? uv.slice() : dv.slice();
    } else if (isObj(dv)) {
      // 默认值是空对象的字段（cat.colors / speech.lines）当自由字典处理
      out[key] = Object.keys(dv).length === 0 ? freeDict(id, uv) : merge(dv, uv, id);
    } else if (typeof dv === 'number') {
      let v = typeof uv === 'number' && isFinite(uv) ? uv : dv;
      const r = RANGE[id];
      if (r) v = Math.min(r[1], Math.max(r[0], v));
      if (INTEGER[id]) v = Math.round(v);
      out[key] = v;
    } else if (typeof dv === 'boolean') {
      out[key] = typeof uv === 'boolean' ? uv : dv;
    } else {
      out[key] = typeof uv === 'string' ? uv : dv;
    }
  }
  return out;
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function createStore(baseDir) {
  const configPath = path.join(baseDir, 'config.json');
  const skinsDir = path.join(baseDir, 'skins');

  function load() {
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (e) { raw = null; }
    return merge(DEFAULTS, raw, '');
  }

  function save(cfg) {
    const out = merge(DEFAULTS, cfg, '');
    out['//'] = 'DSH Mouse Pet 配置。改完保存即可生效。字段说明见 README；删掉某个字段就回到默认值。';
    fs.mkdirSync(baseDir, { recursive: true });
    const tmp = configPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, configPath);
  }

  // 自定义皮肤：<skins>/<名字>/skin.json + 图片
  function listSkins() {
    const out = [];
    let names = [];
    try { names = fs.readdirSync(skinsDir); } catch (e) { return out; }
    for (const id of names) {
      if (!SAFE_ID.test(id)) continue;
      const file = path.join(skinsDir, id, 'skin.json');
      try {
        const m = JSON.parse(fs.readFileSync(file, 'utf8'));
        out.push({ id: id, name: typeof m.name === 'string' && m.name ? m.name : id });
      } catch (e) { /* 不是皮肤目录，跳过 */ }
    }
    return out;
  }

  function loadSkin(id) {
    if (!SAFE_ID.test(String(id || ''))) return null;
    const dir = path.join(skinsDir, id);
    let m;
    try { m = JSON.parse(fs.readFileSync(path.join(dir, 'skin.json'), 'utf8')); } catch (e) { return null; }
    if (!isObj(m)) return null;
    const num2 = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
    const anchor = Array.isArray(m.anchor) ? [num2(m.anchor[0], 0.5), num2(m.anchor[1], 0.1)] : [0.5, 0.1];
    const com = Array.isArray(m.com) ? [num2(m.com[0], 0.5), num2(m.com[1], 0.6)] : [0.5, 0.6];
    const frames = {};
    const states = isObj(m.states) ? m.states : {};
    for (const state of Object.keys(states)) {
      const list = Array.isArray(states[state]) ? states[state] : [states[state]];
      const urls = [];
      for (const f of list) {
        if (typeof f !== 'string' || !f) continue;
        const abs = path.resolve(dir, f);
        if (!abs.startsWith(dir + path.sep)) continue;           // 不许跳出皮肤目录
        if (!fs.existsSync(abs)) continue;
        urls.push(pathToFileURL(abs).href);
      }
      if (urls.length) frames[state] = urls;
    }
    if (!frames.idle || !frames.idle.length) return null;        // 至少要有待机图
    return {
      manifest: { anchor: anchor, com: com, scale: num2(m.scale, 1), fps: num2(m.fps, 6) },
      frames: frames
    };
  }

  return { dir: baseDir, configPath: configPath, skinsDir: skinsDir, load: load, save: save, listSkins: listSkins, loadSkin: loadSkin };
}

module.exports = { createStore: createStore, merge: merge, DEFAULTS: DEFAULTS, BUILTIN_SKINS: BUILTIN_SKINS };
