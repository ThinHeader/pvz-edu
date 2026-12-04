/* ============================================
 * pinyin-quest.js — 拼音拼装面板（代替答题种植物）
 *
 * 玩法：出现一个汉字 → 玩家听到读音后，依次在卡片里选出
 *       声母 / 介母 / 韵母 / 声调。每选一项立刻校验，
 *       选错不算数（卡片变红、抖动、提示），
 *       四项全部选对才允许种下植物。
 * 错字规则：任意一项选错即判定该字"输错"，面板延迟关闭，
 *       错误详情（错在哪个位置、错选了什么）随 onDone 回传，
 *       由调用方记入错字库并安排该字重新出题。
 * 依赖：pinyin-core.js（PinyinBank / displayPy / TONE_MARK）
 * ============================================ */
'use strict';

const PinyinQuest = {
  // 易混声母 / 韵母，用来生成有教学价值的干扰项
  CONF_INIT: {
    b: ['p'], p: ['b'], d: ['t'], t: ['d'], g: ['k'], k: ['g'], j: ['q'], q: ['j'],
    zh: ['z', 'ch'], ch: ['c', 'zh'], sh: ['s'], z: ['zh'], c: ['ch'], s: ['sh'],
    n: ['l'], l: ['n'], f: ['h'], h: ['f'], m: ['n'], y: ['w'], w: ['y'], r: ['l'],
  },
  CONF_FIN: {
    a: ['ai', 'an'], o: ['ou', 'uo'], e: ['ei', 'er'], i: ['ie', 'in'], u: ['ü', 'ou'], 'ü': ['u', 'iu'],
    ai: ['a', 'ei'], ei: ['e', 'ie'], ui: ['iu', 'ei'], ao: ['ou', 'iao'], ou: ['ao', 'uo'],
    iu: ['ui', 'ie'], ie: ['üe', 'ei'], 'üe': ['ie', 'ui'], er: ['e', 'ei'],
    an: ['ang', 'ai'], en: ['eng', 'ei'], in: ['ing', 'ie'], un: ['ün', 'ui'], 'ün': ['un', 'in'],
    ang: ['an', 'iang'], eng: ['en', 'ong'], ing: ['in', 'eng'], ong: ['eng', 'ang'],
    ia: ['a', 'ie'], iao: ['ao', 'iu'], ian: ['an', 'iang'], iang: ['ang', 'ian'], iong: ['ong', 'ing'],
    ua: ['a', 'uo'], uo: ['o', 'ou'], uai: ['ai', 'ui'], uan: ['an', 'uang'], uang: ['ang', 'uan'], ueng: ['eng', 'ong'], 'üan': ['an', 'uan'],
  },

  _shuffle(a) { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; },
  _qe(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; },

  INITIAL_READ: {
    b: '波', p: '坡', m: '摸', f: '佛', d: '得', t: '特', n: '讷', l: '勒',
    g: '哥', k: '科', h: '喝', j: '鸡', q: '七', x: '西',
    zh: '知', ch: '吃', sh: '诗', r: '日', z: '资', c: '刺', s: '丝', y: '衣', w: '乌'
  },
  MEDIAL_READ: { i: '衣', u: '乌', 'ü': '迂' },
  FINAL_READ: {
    a: '啊', o: '喔', e: '鹅', i: '衣', u: '乌', 'ü': '迂', er: '儿',
    ai: '哀', ei: '欸', ao: '凹', ou: '欧', an: '恩', en: '恩', ang: '昂', eng: '亨', ong: '翁',
    ia: '呀', ie: '耶', iao: '腰', iu: '优', ian: '烟', iang: '央', in: '因', ing: '英', iong: '雍',
    ua: '哇', uo: '窝', uai: '歪', ui: '威', uan: '弯', uang: '汪', ueng: '翁',
    'üe': '约', 'üan': '冤', 'ün': '晕'
  },

  _speechParts(target) {
    const p = target.parts || target;
    const char = target.h || target.char || '';
    const initial = this.INITIAL_READ[p.initial];
    if (!initial) return char ? [char] : [];
    const medial = this.MEDIAL_READ[p.medial] || '';
    const final = this.FINAL_READ[p.final] || p.final || '';
    return [initial, medial + final, char].filter(Boolean);
  },

  // 离线单字音频通过 Web Audio 播放，音量可放大到语音接口的 2.8 倍。
  _ttsBuffers: new Map(),
  _ttsCacheLimit: 8,
  _ttsSource: null,
  _ttsGain: null,
  _ttsBoost: 2.8,

  _updateTtsGain() {
    if (this._ttsGain && SFX.ctx) {
      this._ttsGain.gain.setTargetAtTime(SFX.levels.tts / 100 * this._ttsBoost, SFX.ctx.currentTime, 0.02);
    }
  },

  _ensureTts() {
    const ac = SFX._ac();
    if (!ac) return null;
    if (!this._ttsGain) {
      this._ttsGain = ac.createGain();
      const limiter = ac.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      this._ttsGain.connect(limiter);
      limiter.connect(ac.destination);
    }
    this._updateTtsGain();
    return ac;
  },

  _cancelSpeech() {
    this._speakToken = (this._speakToken || 0) + 1;
    if (this._ttsSource) {
      try { this._ttsSource.stop(); } catch (e) {}
      this._ttsSource = null;
    }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    if (typeof SFX !== 'undefined') SFX.setDuck(false);
  },

  _cacheTtsBuffer(path, value) {
    this._ttsBuffers.delete(path);
    this._ttsBuffers.set(path, value);
    while (this._ttsBuffers.size > this._ttsCacheLimit) {
      this._ttsBuffers.delete(this._ttsBuffers.keys().next().value);
    }
  },

  _loadTtsBuffer(path) {
    if (this._ttsBuffers.has(path)) {
      const cached = this._ttsBuffers.get(path);
      this._cacheTtsBuffer(path, cached);
      return cached;
    }
    const ac = this._ensureTts();
    if (!ac) return Promise.reject(new Error('AudioContext unavailable'));
    const job = fetch(A(path))
      .then(r => { if (!r.ok) throw new Error('audio fetch failed'); return r.arrayBuffer(); })
      .then(buf => ac.decodeAudioData(buf))
      .then(audio => { this._cacheTtsBuffer(path, Promise.resolve(audio)); return audio; })
      .catch(err => { this._ttsBuffers.delete(path); throw err; });
    this._cacheTtsBuffer(path, job);
    return job;
  },

  _playTtsText(text, token) {
    const entry = typeof TTS_MANIFEST !== 'undefined' ? TTS_MANIFEST[text] : null;
    if (!entry) {
      const chars = [...String(text)];
      if (chars.length > 1 && chars.every(c => typeof TTS_MANIFEST !== 'undefined' && TTS_MANIFEST[c])) {
        return (async () => {
          for (const c of chars) {
            if (token !== this._speakToken || !(await this._playTtsText(c, token))) return false;
          }
          return true;
        })();
      }
      return Promise.resolve(false);
    }
    const ac = this._ensureTts();
    if (!ac) return Promise.resolve(false);
    return SFX.unlock().then(running => {
      if (!running || token !== this._speakToken) return false;
      return this._loadTtsBuffer(entry[0]).then(buffer => {
        if (token !== this._speakToken) return false;
        return new Promise(resolve => {
          const src = ac.createBufferSource();
          src.buffer = buffer;
          src.connect(this._ttsGain);
          this._ttsSource = src;
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            if (this._ttsSource === src) this._ttsSource = null;
            try { src.disconnect(); } catch (e) {}
            resolve(true);
          };
          src.onended = finish;
          try { src.start(0, entry[1], Math.max(0.05, entry[2] - entry[1])); }
          catch (e) { finish(); }
        });
      }).catch(() => false);
    }).catch(() => false);
  },

  _speakFallback(text) {
    return new Promise(resolve => {
      try {
        if (!window.speechSynthesis || !SFX.levels.tts) { resolve(); return; }
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN'; u.rate = 0.9; u.pitch = 1.05; u.volume = SFX.levels.tts / 100;
        let done = false;
        const finish = () => { if (done) return; done = true; resolve(); };
        u.onend = finish; u.onerror = finish;
        window.speechSynthesis.speak(u);
        setTimeout(finish, 3500);
      } catch (e) { resolve(); }
    });
  },

  _speak(target, onDone) {
    this._cancelSpeech();
    const token = this._speakToken;
    const parts = this._speechParts(target);
    if (!parts.length || !SFX.levels.tts) { if (onDone) onDone(); return; }
    SFX.setDuck(true);
    let finished = false;
    const finish = () => {
      if (finished || token !== this._speakToken) return;
      finished = true;
      clearTimeout(watchdog);
      SFX.setDuck(false);
      if (onDone) onDone();
    };
    const watchdog = setTimeout(finish, Math.max(6500, parts.length * 3400));
    (async () => {
      for (const text of parts) {
        if (token !== this._speakToken) return;
        const played = await this._playTtsText(text, token);
        if (token !== this._speakToken) return;
        if (!played) await this._speakFallback(text);
      }
      finish();
    })();
  },

  /**
   * 打开拼装面板
   * @param {Object} o { stage, grade, goal, recent, onDone(ok, stat) }
   */
  open(o) {
    const stage = o.stage;
    const target = o.target || PinyinBank.pick(o.grade || 2, o.recent || []);
    const t = target.parts;
    const want = {
      initial: t.initial || '无',
      medial: t.medial || '无',
      final: t.final,
      tone: t.tone,
    };
    const state = { locked: {}, wrong: {}, wrongTotal: 0, done: false, firstWrong: false };

    // ---------- 卡片池 ----------
    const allInit = INITIALS.slice();
    const pickN = (pool, n, exclude) => this._shuffle(pool.filter(x => exclude.indexOf(x) < 0)).slice(0, n);
    let initCards = [want.initial];
    if (want.initial !== '无') initCards = initCards.concat((this.CONF_INIT[want.initial] || []).slice(0, 2));
    initCards = initCards.concat(pickN(allInit, 9 - initCards.length, initCards.concat(['无'])));
    if (initCards.indexOf('无') < 0) initCards.push('无');

    let finCards = [want.final].concat((this.CONF_FIN[want.final] || []).filter(f => BASE_FINALS.indexOf(f) >= 0).slice(0, 2));
    finCards = finCards.concat(pickN(BASE_FINALS, 9 - finCards.length, finCards));

    // ---------- DOM ----------
    const modal = this._qe('div', 'py-modal');
    const box = this._qe('div', 'py-box');
    modal.appendChild(box);

    const head = this._qe('div', 'py-head');
    head.appendChild(this._qe('div', 'py-title',
      '拼出「<b>' + target.h + '</b>」的读音 · <span class="py-goal">' + (o.goal || '种下植物') + '</span>'));
    const tools = this._qe('div', 'py-tools');
    const sayBtn = this._qe('button', 'py-say', '🔊 三段读');
    const xBtn = this._qe('button', 'py-x', '✕');
    tools.append(sayBtn, xBtn);
    head.appendChild(tools);
    box.appendChild(head);

    // 四个空位
    const slots = this._qe('div', 'py-slots');
    const slotEl = {};
    [['initial', '声母'], ['medial', '介母'], ['final', '韵母'], ['tone', '声调']].forEach(([k, label], i) => {
      if (i) slots.appendChild(this._qe('span', 'py-op', '+'));
      const s = this._qe('div', 'py-slot', '<i>' + label + '</i><b>?</b>');
      s.dataset.k = k;
      slotEl[k] = s;
      slots.appendChild(s);
    });
    slots.appendChild(this._qe('span', 'py-op', '='));
    const resultEl = this._qe('div', 'py-result', '?');
    slots.appendChild(resultEl);
    box.appendChild(slots);

    // 卡片区
    const rows = this._qe('div', 'py-rows');
    const rowCards = {};
    const makeRow = (k, label, cards) => {
      const row = this._qe('div', 'py-row');
      row.appendChild(this._qe('span', 'py-lab', label));
      const wrap = this._qe('div', 'py-cards');
      wrap.dataset.k = k;
      cards.forEach(v => {
        const b = this._qe('button', 'py-card' + (v === '无' ? ' none' : ''),
          k === 'tone' ? ('<span class="tm">' + TONE_CH.a[v] + '</span><span class="tn">' + TONE_NAME[v] + '</span>') : v);
        b.dataset.v = v;
        b.onclick = () => onPick(k, String(v), b);
        wrap.appendChild(b);
      });
      rowCards[k] = wrap;
      row.appendChild(wrap);
      rows.appendChild(row);
    };
    makeRow('initial', '声母', this._shuffle(initCards));
    makeRow('medial', '介母', ['无', 'i', 'u', 'ü']);
    makeRow('final', '韵母', this._shuffle(finCards));
    makeRow('tone', '声调', [1, 2, 3, 4]);
    box.appendChild(rows);

    const foot = this._qe('div', 'py-foot');
    const hint = this._qe('span', 'py-hint', '先听三段拆读，再按 声母 → 介母 → 韵母 → 声调 拼出来');
    const cancelBtn = this._qe('button', 'py-cancel', '先不种');
    foot.append(hint, cancelBtn);
    box.appendChild(foot);

    stage.appendChild(modal);
    setTimeout(() => this._speak(target), 220);

    // ---------- 交互 ----------
    const preview = () => {
      const L = state.locked;
      if (!L.initial && !L.medial && !L.final) return '?';
      const ini = L.initial === '无' ? '' : (L.initial || '');
      const med = L.medial === '无' ? '' : (L.medial || '');
      const fin = L.final || '';
      if (!fin) return (ini + med) || '?';
      return displayPy({ initial: ini, medial: med, final: fin, tone: L.tone || 0 });
    };

    const refresh = () => {
      resultEl.textContent = preview();
      resultEl.classList.toggle('full', !!(state.locked.initial && state.locked.medial && state.locked.final && state.locked.tone));
    };

    const showHint = (k) => {
      const label = { initial: '声母', medial: '介母', final: '韵母', tone: '声调' }[k];
      const v = k === 'tone' ? (TONE_MARK[want.tone] + ' ' + TONE_NAME[want.tone]) : want[k];
      hint.innerHTML = '提示：' + label + '是 <b>' + v + '</b>（闪动的卡片）';
      hint.classList.add('on');
      const wrap = rowCards[k];
      if (!wrap) return;
      const btn = [...wrap.querySelectorAll('.py-card')].find(b => b.dataset.v === String(want[k]));
      if (btn) {
        btn.classList.add('hot');
        setTimeout(() => btn.classList.remove('hot'), 2200);
      }
    };

    const onKey = (e) => { if (e.key === 'Escape') close(false); };

    const close = (ok) => {
      if (state.done) return;
      state.done = true;
      document.removeEventListener('keydown', onKey);
      if (!ok) this._cancelSpeech();
      modal.classList.add('out');
      setTimeout(() => modal.remove(), 120);
      o.onDone(ok, { tries: state.wrongTotal + 1, firstTry: state.wrongTotal === 0, char: target.h, py: target.py, wrong: state.wrongDetail || null });
    };

    /** 拼错关闭：保留错误详情回传，供调用方记错字并安排重考 */
    const wrongClose = () => {
      close(false);
    };

    const success = () => {
      box.classList.add('win');
      hint.classList.add('on');
      let note = '🎉 拼对了：' + target.py + '（' + target.h + '）';
      if (/^[jqxy]/.test(t.initial) && /^ü/.test(t.final)) note += ' · j q x 遇到 ü，两点要省略';
      else if (!t.initial) note += ' · 这个字没有声母，直接由韵母注音';
      hint.innerHTML = note;
      SFX.correct();
      this._speak(target);
      resultEl.classList.add('ok');
      // 拼对后立即进入种植流程，只保留极短的绿色成功反馈。
      setTimeout(() => close(true), 90);
    };

    const onPick = (k, v, btn) => {
      if (state.done || state.locked[k]) return;
      if (v === String(want[k])) {
        state.locked[k] = v;
        slotEl[k].classList.add('ok');
        slotEl[k].querySelector('b').innerHTML = k === 'tone'
          ? ('<span class="tm">' + TONE_CH.a[v] + '</span>')
          : v;
        btn.classList.add('ok');
        refresh();
        SFX.plant();
        if (Object.keys(state.locked).length === 4) success();
      } else {
        state.wrong[k] = (state.wrong[k] || 0) + 1;
        state.wrongTotal++;
        btn.classList.add('bad');
        setTimeout(() => btn.classList.remove('bad'), 420);
        box.classList.add('shake');
        setTimeout(() => box.classList.remove('shake'), 320);
        SFX.wrong();
        if (!state.firstWrong) {
          state.firstWrong = true;
          hint.innerHTML = '拼错了，这个字稍后会重新考你，注意听读音再选';
          hint.classList.add('on');
        }
        if (state.wrong[k] >= 2) showHint(k);
        // 错字规则：任意一项选错即判定该字输错，记录详情并延迟关闭面板
        state.wrongDetail = state.wrongDetail || { pos: k, wrongVal: v };
        setTimeout(wrongClose, 900);
      }
    };

    sayBtn.onclick = () => this._speak(target);
    cancelBtn.onclick = () => close(false);
    xBtn.onclick = () => close(false);
    document.addEventListener('keydown', onKey);

    return { modal, char: target.h, pinyin: target.py, close };
  },
};
