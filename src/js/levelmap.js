/* ============================================================
 * levelmap.js — 1–6 年级爬山地图、年级内小关与过关存档
 * 规则：同学年生字去重；两拼在前，三拼/单拼在后；
 *       普通关约 20 字，最后一关固定 40 字（不足则按实际字数）。
 * ============================================================ */
'use strict';

const LevelMap = {
  _data: null,

  build() {
    if (this._data) return this._data;
    const data = {};
    for (let grade = 1; grade <= 6; grade++) {
      const seen = new Set();
      const chars = [];
      RENJIAO_LISTS.filter(L => L.grade === grade).forEach(L => {
        L.chars.forEach(it => {
          if (!it.h || seen.has(it.h)) return;
          seen.add(it.h);
          const parts = parsePinyin(it.p || PINYIN_DICT[it.h] || '');
          if (!parts || !parts.final || !parts.tone) return;
          const kind = !parts.initial && !parts.medial ? 'single' : (parts.medial ? 'three' : 'two');
          chars.push({ h: it.h, py: displayPy(parts), parts, kind });
        });
      });
      const rank = { two: 0, three: 1, single: 2 };
      chars.sort((a, b) => rank[a.kind] - rank[b.kind]);

      // 先给末关预留 40 字，再把其余字尽量均匀分成约 20 字的小关。
      const chunks = [];
      if (chars.length <= 40) {
        chunks.push(chars);
      } else {
        const rest = chars.length - 40;
        const n = Math.ceil(rest / 20);
        let at = 0;
        for (let i = 0; i < n; i++) {
          const left = rest - at;
          const size = Math.ceil(left / (n - i));
          chunks.push(chars.slice(at, at + size));
          at += size;
        }
        chunks.push(chars.slice(at));
      }
      data[grade] = chunks.map((list, i) => ({
        id: grade + '-' + (i + 1),
        grade,
        index: i + 1,
        name: grade + '年级第' + (i + 1) + '关',
        chars: list,
        count: list.length,
        final: i === chunks.length - 1,
        duration: Math.max(180, list.length * 15),
      }));
    }
    this._data = data;
    return data;
  },

  levels(grade) { return this.build()[grade] || []; },
  level(grade, index) { return this.levels(grade)[index - 1] || null; },
  totalLevels() {
    const d = this.build();
    return Object.keys(d).reduce((n, k) => n + d[k].length, 0);
  },
};

const LevelStore = {
  KEY: 'pvzEduLevelProgress',
  SLOT_KEY: 'pvzEduLevelSaves',

  _read() {
    try {
      const raw = SafeStore.get(this.KEY);
      const obj = raw ? JSON.parse(raw) : {};
      if (!obj || typeof obj !== 'object') return {};
      // v2 存档为 {version, updatedAt, levels}；旧版直接是 { "1-1": {...} }。
      return obj.levels && typeof obj.levels === 'object' ? obj.levels : obj;
    } catch (e) { return {}; }
  },

  _write(levels) {
    try {
      SafeStore.set(this.KEY, JSON.stringify({ version: 2, updatedAt: Date.now(), levels }));
    } catch (e) { /* 无存储时仍可当场游玩，并可导出 JSON 备份 */ }
  },

  get(id) {
    const r = this._read()[id];
    return r && typeof r === 'object' ? r : null;
  },

  list(grade) {
    const all = this._read();
    return LevelMap.levels(grade).map(L => ({ level: L, record: all[L.id] || null }));
  },

  // 只认从 1-1 开始连续通过的记录，避免旧版/导入的跳关记录虚增过关数。
  _effective(all) {
    const valid = new Set();
    let stopped = false;
    for (let g = 1; g <= 6 && !stopped; g++) {
      for (const L of LevelMap.levels(g)) {
        const r = all[L.id];
        if (!r || r.passed !== true) { stopped = true; break; }
        valid.add(L.id);
      }
    }
    return valid;
  },

  isPassed(id) {
    return this._effective(this._read()).has(id);
  },

  summary(source) {
    const all = source || this._read();
    const valid = this._effective(all);
    let orphan = 0;
    Object.keys(all).forEach(id => {
      if (all[id] && all[id].passed === true && !valid.has(id)) orphan++;
    });
    return { passed: valid.size, orphan, records: Object.keys(all).length };
  },

  progress(grade) {
    const all = this._read();
    const valid = this._effective(all);
    const rows = LevelMap.levels(grade);
    let passed = 0, current = 0;
    for (let i = 0; i < rows.length; i++) {
      if (valid.has(rows[i].id)) passed++;
      else { current = i; break; }
    }
    return { passed, total: rows.length, current };
  },

  isUnlocked(grade, index) {
    const levels = LevelMap.levels(grade);
    if (!levels[index - 1]) return false;
    if (grade === 1 && index === 1) return true;
    const prev = index > 1
      ? levels[index - 2]
      : LevelMap.levels(grade - 1).slice(-1)[0];
    return !!(prev && this.isPassed(prev.id));
  },

  record(level, rep) {
    if (!level || !level.id) return;
    const all = this._read();
    const old = all[level.id] || { attempts: 0, clears: 0, passed: false };
    const py = rep.pinyin || { total: 0, ok: 0 };
    const accuracy = py.total ? Math.round(py.ok / py.total * 100) : 0;
    const next = {
      attempts: (old.attempts || 0) + 1,
      clears: (old.clears || 0) + (rep.win ? 1 : 0),
      passed: !!(old.passed || rep.win),
      lastWin: !!rep.win,
      lastTime: Date.now(),
      lastDuration: rep.duration || 0,
      lastAccuracy: accuracy,
      bestTime: rep.win ? Math.min(old.bestTime || Infinity, rep.duration || 0) : (old.bestTime || null),
      bestAccuracy: Math.max(old.bestAccuracy || 0, accuracy),
    };
    all[level.id] = next;
    this._write(all);
  },

  snapshot() {
    return { game: '拼音拼读保卫战', version: 2, savedAt: Date.now(), levels: this._read() };
  },

  importData(data) {
    let obj = data;
    if (typeof obj === 'string') obj = JSON.parse(obj);
    if (!obj || typeof obj !== 'object') throw new Error('存档格式不正确');
    const src = obj.levels && typeof obj.levels === 'object' ? obj.levels : obj;
    const valid = new Set();
    for (let g = 1; g <= 6; g++) LevelMap.levels(g).forEach(L => valid.add(L.id));
    const clean = {};
    Object.keys(src).forEach(id => {
      if (!valid.has(id)) return;
      const r = src[id];
      if (!r || typeof r !== 'object') return;
      const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
      clean[id] = {
        attempts: Math.max(0, num(r.attempts)),
        clears: Math.max(0, num(r.clears)),
        passed: r.passed === true,
        lastWin: r.lastWin === true,
        lastTime: num(r.lastTime),
        lastDuration: Math.max(0, num(r.lastDuration)),
        lastAccuracy: Math.max(0, Math.min(100, num(r.lastAccuracy))),
        bestTime: r.bestTime == null ? null : Math.max(0, num(r.bestTime)),
        bestAccuracy: Math.max(0, Math.min(100, num(r.bestAccuracy))),
      };
    });
    this._write(clean);
    return Object.keys(clean).length;
  },

  lastSaved() {
    try {
      const raw = SafeStore.get(this.KEY);
      const obj = raw ? JSON.parse(raw) : null;
      return obj && obj.updatedAt ? +obj.updatedAt : 0;
    } catch (e) { return 0; }
  },

  _readSlots() {
    try {
      const raw = SafeStore.get(this.SLOT_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  },

  saveSlot(index) {
    const slots = this._readSlots();
    slots[index] = { savedAt: Date.now(), data: this.snapshot() };
    SafeStore.set(this.SLOT_KEY, JSON.stringify(slots));
    return slots[index];
  },

  loadSlot(index) {
    const slot = this._readSlots()[index];
    if (!slot || !slot.data) throw new Error('这个存档位还是空的');
    return this.importData(slot.data);
  },

  slotInfo(index) { return this._readSlots()[index] || null; },

  resetAll() { this._write({}); },
};
