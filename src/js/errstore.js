/* ============================================================
 * errstore.js — 错字库（拼错的字记录、重考与错字关）
 *  - record：记录一次拼错（关卡、错在哪个位置、错选了什么）
 *  - 未清账错字满 20 个可开一批「错字关」，全部拼对后清账
 *  - 已清账的错字保留在库中供回顾
 * 依赖：questions.js（SafeStore）
 * ============================================================ */
'use strict';

const ErrCharStore = {
  KEY: 'pvzEduErrChars',
  THRESHOLD: 20,   // 未清账错字达到多少个，解锁一个错字关

  _POS_NAME: { initial: '声母', medial: '介母', final: '韵母', tone: '声调' },

  _blank() { return { version: 1, updatedAt: 0, chars: {}, batches: [] }; },

  _read() {
    try {
      const raw = SafeStore.get(this.KEY);
      const obj = raw ? JSON.parse(raw) : null;
      if (!obj || typeof obj !== 'object' || !obj.chars || typeof obj.chars !== 'object') return this._blank();
      if (!Array.isArray(obj.batches)) obj.batches = [];
      return obj;
    } catch (e) { return this._blank(); }
  },

  _write(d) {
    try {
      d.updatedAt = Date.now();
      SafeStore.set(this.KEY, JSON.stringify(d));
    } catch (e) { /* 无存储时仍可当场游玩 */ }
  },

  /** 记录一次拼错
   *  target: { h, py, parts }（parts 供错字关直接出题）
   *  opts: { levelName, grade, pos, wrongVal }
   */
  record(target, opts) {
    if (!target || !target.h) return;
    const o = opts || {};
    const d = this._read();
    let c = d.chars[target.h];
    if (!c) {
      c = {
        h: target.h, py: target.py || '', parts: target.parts || null,
        grade: o.grade || 0, wrong: 0, details: [], lastErr: 0, cleared: false,
      };
      d.chars[target.h] = c;
    }
    c.wrong++;
    c.details.push({
      level: o.levelName || '自由练习',
      pos: this._POS_NAME[o.pos] || o.pos || '?',
      wrongVal: o.wrongVal === undefined || o.wrongVal === null ? '' : String(o.wrongVal),
      time: Date.now(),
    });
    if (c.details.length > 50) c.details = c.details.slice(-50);
    c.lastErr = Date.now();
    // 再次出错则重新激活（已清账的错字又错了，重新计入未清账）
    c.cleared = false;
    this._write(d);
  },

  /** 未清账（待重考）的错字列表，按最近错误时间倒序 */
  activeChars() {
    const d = this._read();
    return Object.values(d.chars)
      .filter(c => !c.cleared)
      .sort((a, b) => (b.lastErr || 0) - (a.lastErr || 0));
  },

  activeCount() { return this.activeChars().length; },

  /** 全部错字（含已清账），按错误次数倒序 */
  list() {
    const d = this._read();
    return Object.values(d.chars)
      .sort((a, b) => (b.lastErr || 0) - (a.lastErr || 0));
  },

  /** 开一批错字关：未清账错字满 20 才允许；已有未清账批次则复用；返回批次与出题字，不足返回 null */
  openBatch() {
    const d = this._read();
    const active = Object.values(d.chars).filter(c => !c.cleared);
    if (!active.length) return null;
    let b = d.batches.find(x => !x.cleared);
    if (!b) {
      if (active.length < this.THRESHOLD) return null;
      b = {
        id: 'err-' + (d.batches.length + 1),
        name: '错字关（第' + (d.batches.length + 1) + '批）',
        count: active.length, time: Date.now(), cleared: false, chars: [],
      };
      d.batches.push(b);
    }
    // 刷新批次字表为当前未清账错字（中途新错的字一并纳入）
    b.count = active.length;
    b.chars = active.map(c => c.h);
    this._write(d);
    return {
      id: b.id, name: b.name,
      grade: active[0].grade || 2,
      chars: active.map(c => ({ h: c.h, py: c.py, parts: c.parts })),
    };
  },

  /** 错字关通过：该批错字标记清账 */
  clearBatch(id) {
    const d = this._read();
    const b = d.batches.find(x => x.id === id);
    if (!b) return 0;
    b.cleared = true;
    b.clearTime = Date.now();
    let n = 0;
    b.chars.forEach(h => {
      if (d.chars[h]) { d.chars[h].cleared = true; n++; }
    });
    this._write(d);
    return n;
  },

  batches() { return this._read().batches; },

  /** 清空错字库（含已清账记录与批次历史） */
  clearAll() { this._write(this._blank()); },

  /** 供存档导出/导入使用（与 LevelStore 存档合并导出） */
  snapshot() {
    return { errChars: this._read() };
  },
  importData(data) {
    let obj = data;
    if (typeof obj === 'string') obj = JSON.parse(obj);
    const src = obj && obj.errChars && typeof obj.errChars === 'object' ? obj.errChars : null;
    if (!src) throw new Error('错字库数据格式不正确');
    const clean = { version: 1, updatedAt: Date.now(), chars: {}, batches: [] };
    Object.keys(src.chars || {}).forEach(h => {
      const c = src.chars[h];
      if (!c || typeof c !== 'object' || !c.h) return;
      clean.chars[c.h] = {
        h: c.h, py: c.py || '', parts: c.parts || null,
        grade: Number.isFinite(+c.grade) ? +c.grade : 0,
        wrong: Math.max(0, Math.floor(+c.wrong || 0)),
        details: Array.isArray(c.details) ? c.details.slice(-50) : [],
        lastErr: Number.isFinite(+c.lastErr) ? +c.lastErr : 0,
        cleared: c.cleared === true,
      };
    });
    (src.batches || []).forEach(b => {
      if (!b || typeof b !== 'object' || !b.id) return;
      clean.batches.push({
        id: b.id, name: b.name || b.id, count: Math.max(0, Math.floor(+b.count || 0)),
        time: Number.isFinite(+b.time) ? +b.time : 0,
        cleared: b.cleared === true,
        clearTime: Number.isFinite(+b.clearTime) ? +b.clearTime : 0,
        chars: Array.isArray(b.chars) ? b.chars.filter(h => typeof h === 'string') : [],
      });
    });
    this._write(clean);
    return Object.keys(clean.chars).length;
  },
};
