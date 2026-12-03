/* ============================================
 * audio.js — 原版草坪音乐 + Web Audio 合成音效
 * 音乐与图片一起内嵌，断网可玩
 * ============================================================ */
'use strict';

const SFX = {
  ctx: null,
  master: null,
  muted: false,
  volume: 1.65,
  music: null,
  musicWanted: false,
  lastGroan: 0,
  ducked: false,
  levels: { music: 24, sfx: 100, tts: 100 },

  _loadLevels() {
    try {
      const saved = JSON.parse(localStorage.getItem('pvzEduAudioLevels') || '{}');
      ['music', 'sfx', 'tts'].forEach(k => {
        const n = Number(saved[k]);
        if (Number.isFinite(n)) this.levels[k] = Math.max(0, Math.min(100, n));
      });
    } catch (e) { /* 存储不可用时使用默认音量 */ }
  },

  setLevel(key, value) {
    if (!(key in this.levels)) return;
    const n = Math.max(0, Math.min(100, Number(value) || 0));
    this.levels[key] = n;
    if (key === 'music' && this.music) this.music.volume = n / 100 * (this.ducked ? 0.35 : 1);
    if (key === 'sfx' && this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume * n / 100 * (this.ducked ? 0.45 : 1), this.ctx.currentTime, 0.02);
    if (key === 'tts' && typeof PinyinQuest !== 'undefined') PinyinQuest._updateTtsGain();
    try { localStorage.setItem('pvzEduAudioLevels', JSON.stringify(this.levels)); } catch (e) {}
  },

  setDuck(on) {
    this.ducked = !!on;
    if (this.music) this.music.volume = this.levels.music / 100 * (this.ducked ? 0.35 : 1);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume * this.levels.sfx / 100 * (this.ducked ? 0.45 : 1), this.ctx.currentTime, 0.03);
  },

  _ac() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume * this.levels.sfx / 100 * (this.ducked ? 0.45 : 1);
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
      } catch (e) { return null; }
    }
    return this.ctx;
  },

  unlock() {
    const ac = this._ac(); if (!ac) return Promise.resolve(false);
    if (ac.state === 'running') return Promise.resolve(true);
    return ac.resume().then(() => ac.state === 'running').catch(() => false);
  },

  startMusic() {
    this.musicWanted = true;
    if (this.muted) return;
    if (!this.music) {
      this.music = new Audio(A('audio/grasswalk.mp3'));
      this.music.loop = true;
      this.music.preload = 'auto';
      this.music.volume = this.levels.music / 100 * (this.ducked ? 0.35 : 1);
    }
    if (this.music.paused) {
      const p = this.music.play();
      if (p && p.catch) p.catch(() => {});
    }
  },

  pauseMusic() { if (this.music) this.music.pause(); },
  resumeMusic() { if (this.musicWanted && !this.muted) this.startMusic(); },
  stopMusic() {
    this.musicWanted = false;
    if (this.music) { this.music.pause(); this.music.currentTime = 0; }
  },

  _noise(dur, vol, freq, when = 0, filterType = 'lowpass') {
    if (this.muted) return;
    const ac = this._ac(); if (!ac || ac.state !== 'running') return;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), gain = ac.createGain(), filter = ac.createBiquadFilter();
    src.buffer = buf;
    filter.type = filterType; filter.frequency.value = freq; filter.Q.value = filterType === 'bandpass' ? 3 : 0.8;
    const t0 = ac.currentTime + when;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master || ac.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  },

  _tone(freq, dur, type = 'sine', vol = 0.15, when = 0, slide = 0) {
    if (this.muted) return;
    const ac = this._ac(); if (!ac) return;
    // 预览 iframe / 浏览器自动播放策略可能挂起音频；恢复后再排程，避免首声被吞。
    if (ac.state !== 'running') {
      ac.resume().then(() => { if (ac.state === 'running') this._tone(freq, dur, type, vol, when, slide); }).catch(() => {});
      return;
    }
    const t0 = ac.currentTime + when;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master || ac.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  },

  groan(pitch = 1) {
    if (this.muted) return;
    const ac = this._ac(); if (!ac || ac.state !== 'running') return;
    const now = performance.now();
    if (now - this.lastGroan < 1400) return; // 多只僵尸同时出现时不叠成噪音
    this.lastGroan = now;
    const t0 = ac.currentTime, dur = 0.85;
    const osc = ac.createOscillator(), gain = ac.createGain(), filter = ac.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72 * pitch, t0);
    osc.frequency.linearRampToValueAtTime(96 * pitch, t0 + 0.22);
    osc.frequency.linearRampToValueAtTime(58 * pitch, t0 + dur);
    filter.type = 'lowpass'; filter.frequency.setValueAtTime(680, t0); filter.frequency.linearRampToValueAtTime(280, t0 + dur);
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.09);
    gain.gain.setValueAtTime(0.18, t0 + 0.42);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(filter); filter.connect(gain); gain.connect(this.master || ac.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
    this._noise(0.7, 0.12, 520 * pitch, 0.04, 'bandpass');
  },

  correct() { [523, 659, 784].forEach((f, i) => this._tone(f, 0.16, 'triangle', 0.18, i * 0.09)); },
  wrong() { this._tone(330, 0.25, 'sine', 0.12); this._tone(262, 0.3, 'sine', 0.1, 0.15); },
  plant() { this._tone(220, 0.12, 'square', 0.08); this._tone(440, 0.1, 'square', 0.06, 0.08); },
  shoot() { this._tone(700, 0.08, 'square', 0.05, 0, -200); },
  hit() { this._noise(0.09, 0.16, 1200); this._tone(150, 0.1, 'sawtooth', 0.12, 0, -60); },
  chomp() { this._noise(0.13, 0.24, 760); this._tone(95, 0.14, 'triangle', 0.16); },
  zombieDown() { this._noise(0.32, 0.2, 520); this._tone(180, 0.3, 'sawtooth', 0.16, 0, -130); },
  sun() { this._tone(880, 0.1, 'triangle', 0.12); this._tone(1175, 0.12, 'triangle', 0.1, 0.08); },
  wave() { [392, 392, 392].forEach((f, i) => this._tone(f, 0.15, 'square', 0.1, i * 0.2)); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.25, 'triangle', 0.18, i * 0.18)); },
  lose() { [400, 350, 300, 250].forEach((f, i) => this._tone(f, 0.3, 'sawtooth', 0.12, i * 0.22)); },
  summon() { this._tone(180, 0.15, 'sawtooth', 0.1, 0, 80); },
  buff() { [660, 880, 990].forEach((f, i) => this._tone(f, 0.12, 'triangle', 0.15, i * 0.08)); },
};

SFX._loadLevels();

// 任意点击/触摸/按键都尝试解锁，覆盖 iframe 预览与移动端后台恢复场景。
document.addEventListener('pointerdown', () => { SFX.unlock(); SFX.resumeMusic(); }, true);
document.addEventListener('keydown', () => { SFX.unlock(); SFX.resumeMusic(); }, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) SFX.pauseMusic(); else SFX.resumeMusic();
});
