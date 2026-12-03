/* ============================================
 * pinyin-core.js — 拼音解析内核 + 汉字拼音题库
 *  - 把带调拼音拆成「声母 / 介母 / 韵母 / 声调」四段
 *  - 标调、jqx 遇 ü 去两点、n/l 遇 ü 保留两点
 *  - 统编教材 2468 个生字按音节结构分难度，供拼读种植物使用
 * 依赖：js/banks.js（BANKS）、js/questions.js（QuestionEngine，可选）
 * ============================================ */
'use strict';

// 带调字符表
const TONE_CH = {
  a: ['a', 'ā', 'á', 'ǎ', 'à'],
  o: ['o', 'ō', 'ó', 'ǒ', 'ò'],
  e: ['e', 'ē', 'é', 'ě', 'è'],
  i: ['i', 'ī', 'í', 'ǐ', 'ì'],
  u: ['u', 'ū', 'ú', 'ǔ', 'ù'],
  'ü': ['ü', 'ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

const INITIALS = ['zh','ch','sh','b','p','m','f','d','t','n','l','g','k','h','j','q','x','r','z','c','s','y','w'];
const MEDIALS = ['i', 'u', 'ü'];
const FINALS = ['a','o','e','i','u','ü','ai','ei','ui','ao','ou','iu','ie','üe','er','an','en','in','un','ün',
  'ang','eng','ing','ong','ia','iao','ian','iang','iong','ua','uo','uai','uan','uang','ueng','üan'];
const COMPOUND_FINALS = { ia:1, iao:1, ian:1, iang:1, iong:1, ua:1, uo:1, uai:1, uan:1, uang:1, ueng:1, 'üan':1 };

// 合法音节表（用于校验拆分是否成立）
const SYL_TEXT = 'a e o ai an ao ba bi bo bu ca ce ' +
'ci cu da de di du ei en er fa fo fu ' +
'ga ge gu ha he hu ji ju ka ke ku la ' +
'le li lu lü ma me mi mo mu na ne ni ' +
'nu nü ou pa pi po pu qi qu re ri ru ' +
'sa se si su ta te ti tu wa wo wu xi ' +
'xu ya ye yi yu za ze zi zu ang bai ban ' +
'bao bei ben bie bin cai can cao cen cha che chi ' +
'chu cou cui cun cuo dai dan dao dei den die diu ' +
'dou dui dun duo eng fan fei fen fou gai gan gao ' +
'gei gen gou gua gui gun guo hai han hao hei hen ' +
'hou hua hui hun huo jia jie jin jiu jue jun kai ' +
'kan kao ken kou kua kui kun kuo lai lan lao lei ' +
'lia lie lin liu lou lun luo lüe mai man mao mei ' +
'men mie min miu mou nai nan nao nei nen nie nin ' +
'niu nou nun nuo nüe pai pan pao pei pen pie pin ' +
'pou qia qie qin qiu que qun ran rao ren rou rua ' +
'rui run ruo sai san sao sen sha she shi shu sou ' +
'sui sun suo tai tan tao tie tou tui tun tuo wai ' +
'wan wei wen xia xie xin xiu xue xun yan yao yin ' +
'you yue yun zai zan zao zei zen zha zhe zhi zhu ' +
'zou zui zun zuo bang beng bian biao bing cang ceng chai ' +
'chan chao chen chou chua chui chun chuo cong cuan dang deng ' +
'dian diao ding dong duan fang feng gang geng gong guai guan ' +
'hang heng hong huai huan jian jiao jing juan kang keng kong ' +
'kuai kuan lang leng lian liao ling long luan mang meng mian ' +
'miao ming nang neng nian niao ning nong nuan pang peng pian ' +
'piao ping qian qiao qing quan rang reng rong ruan sang seng ' +
'shai shan shao shei shen shou shua shui shun shuo song suan ' +
'tang teng tian tiao ting tong tuan wang weng xian xiao xing ' +
'xuan yang ying yong yuan zang zeng zhai zhan zhao zhen zhou ' +
'zhua zhui zhun zhuo zong zuan chang cheng chong chuai chuan guang ' +
'huang jiang jiong kuang liang niang qiang qiong shang sheng shuai shuan ' +
'xiang xiong zhang zheng zhong zhuai zhuan chuang shuang zhuang ';
const VALID_D = {}, VALID_R = {};
SYL_TEXT.split(/\s+/).forEach(s => {
  if (!s) return;
  VALID_D[s] = 1; VALID_R[s] = 1;
  if (/^[jqxy]/.test(s) && s.indexOf('u') >= 0) VALID_R[s.replace('u', 'ü')] = 1;
});

/* ---------------- 标调与显示 ---------------- */
function markTone(raw, tone) {
  if (!tone) return raw;
  let idx = -1;
  if (raw.indexOf('a') >= 0) idx = raw.indexOf('a');
  else if (raw.indexOf('o') >= 0) idx = raw.indexOf('o');
  else if (raw.indexOf('e') >= 0) idx = raw.indexOf('e');
  else if (raw.indexOf('iu') >= 0) idx = raw.indexOf('iu') + 1;
  else if (raw.indexOf('ui') >= 0) idx = raw.indexOf('ui') + 1;
  else { for (let i = raw.length - 1; i >= 0; i--) { if ('iuü'.indexOf(raw[i]) >= 0) { idx = i; break; } } }
  if (idx < 0 || !TONE_CH[raw[idx]]) return raw;
  return raw.slice(0, idx) + TONE_CH[raw[idx]][tone] + raw.slice(idx + 1);
}

function rawPy(p) { return (p.initial || '') + (p.medial || '') + (p.final || ''); }

function displayPy(p) {
  let out = markTone(rawPy(p), p.tone || 0);
  // j q x 遇 ü，两点省略
  if (/^[jqxy]/.test(p.initial || '')) {
    out = out.replace(/[üǖǘǚǜ]/g, c => ({ 'ü': 'u', 'ǖ': 'ū', 'ǘ': 'ú', 'ǚ': 'ǔ', 'ǜ': 'ù' }[c]));
  }
  return out;
}

function legal(p) {
  if (!p.final) return false;
  return !!(VALID_R[rawPy(p)] || VALID_D[displayPy(p)]);
}

function normalizePy(s) {
  if (!s) return '';
  s = String(s).trim().toLowerCase().replace(/v/g, 'ü').replace(/u:/g, 'ü');
  let tone = 0, out = '';
  for (const c of s) {
    let hit = null;
    Object.keys(TONE_CH).forEach(k => { const arr = TONE_CH[k]; for (let t = 1; t <= 4; t++) if (arr[t] === c) hit = [k, t]; });
    if (hit) { out += hit[0]; tone = hit[1]; } else out += c;
  }
  const m = out.match(/([1-4])$/);
  if (m) { tone = parseInt(m[1], 10); out = out.slice(0, -1); }
  return out + '|' + tone;
}

/** 把带调拼音拆成 {initial, medial, final, tone}
 *  规则：ian / iang / ua / uo / uan / uang / üan… 这类其实是「介母 + 韵母」，
 *  遇到 ian、uang 等组合时优先拆出介母（mián → m + i + an），
 *  而 ui / iu / un / ün 属于复韵母整体，不拆介母（duì → d + ui）。 */
function parsePinyin(input) {
  const [base, t] = normalizePy(input).split('|');
  const tone = parseInt(t, 10) || 0;
  if (!base) return null;
  let ini = '';
  const sorted = INITIALS.slice().sort((a, b) => b.length - a.length);
  for (const s of sorted) { if (base.indexOf(s) === 0) { ini = s; break; } }
  let rest = base.slice(ini.length);
  if (/^[jqxy]/.test(ini) && rest.indexOf('u') === 0) rest = 'ü' + rest.slice(1);
  let plain = null, medialOne = null;
  for (let mi = 0; mi <= MEDIALS.length; mi++) {
    const med = mi === 0 ? '' : MEDIALS[mi - 1];
    if (med && rest.indexOf(med) !== 0) continue;
    const fin = rest.slice(med.length);
    if (!fin || FINALS.indexOf(fin) < 0) continue;
    const p = { initial: ini, medial: med, final: fin, tone };
    if (!legal(p)) continue;
    if (!med) plain = p;
    else if (!medialOne) medialOne = p;
  }
  // ian/iang/ua/uo/uai/uan/uang/ueng/üan/ia/iao/iong 等组合：教材按三拼处理
  if (plain && medialOne && COMPOUND_FINALS[plain.final]) return medialOne;
  if (plain) return plain;
  if (medialOne) return medialOne;
  if (!rest && ini) return { initial: ini, medial: '', final: '', tone };
  return null;
}

/** 可作「韵母」卡片的基础韵母（不含 ian/uang 这类介母组合） */
const BASE_FINALS = FINALS.filter(f => !COMPOUND_FINALS[f]);

const TONE_MARK = ['', 'ˉ', 'ˊ', 'ˇ', 'ˋ'];
const TONE_NAME = ['', '一声', '二声', '三声', '四声'];

/** 汉字 → 拼音四段；失败返回 null */
function splitChar(char) {
  const py = PINYIN_DICT[char];
  if (!py) return null;
  const p = parsePinyin(py);
  if (!p || !p.final) return null;
  return Object.assign({ char, py }, p);
}

/* ============================================================
 * PinyinBank — 汉字拼音题库
 * 数据来源：统编（人教）教材 2468 生字 + 内置常用字 + 自定义题库
 * 难度按音节结构划分：两拼 → 三拼（带介母）→ 含 ü / 整体认读
 * ============================================================ */
const PinyinBank = {
  _all: null,
  _cache: {},

  build() {
    if (this._all) return this._all;
    const out = [], seen = {};
    const push = (h, p) => {
      if (!h || seen[h]) return;
      const parts = p ? parsePinyin(p) : parsePinyin(PINYIN_DICT[h] || '');
      if (!parts || !parts.final || !parts.tone) return;
      seen[h] = 1;
      out.push({ h, py: displayPy(parts), parts, kind: parts.medial ? 'three' : 'two' });
    };
    Object.keys(PINYIN_DICT).forEach(h => push(h, PINYIN_DICT[h]));
    (BANKS.pinyin.chars || []).forEach(it => push(it.h, it.p));
    try { (QuestionEngine.custom.pinyinChars || []).forEach(it => push(it.h, it.p)); } catch (e) { /* 题库未就绪时忽略 */ }
    try { (QuestionEngine.custom.wordListChars || []).forEach(it => push(it.h, it.p)); } catch (e) { /* 题库未就绪时忽略 */ }
    this._all = out;
    this._cache = {};
    return out;
  },

  /** 按年级取可用字池：低年级只考常用两拼，高年级才出现介母（三拼） */
  pool(grade) {
    if (this._cache[grade]) return this._cache[grade];
    const all = this.build();
    const SIMPLE_FINALS = ['a','o','e','i','u','ü','ai','ei','ao','ou','an','en','ang','eng','ing','ong','er'];
    let pool;
    if (grade <= 2) pool = all.filter(x => x.kind === 'two' && SIMPLE_FINALS.indexOf(x.parts.final) >= 0);
    else if (grade === 3) pool = all.filter(x => x.kind === 'two');
    else pool = all;
    if (pool.length < 12) pool = all;
    this._cache[grade] = pool;
    return pool;
  },

  /** 随机取一个字，尽量不与最近用过的重复；四年级以上提高三拼出现比例 */
  pick(grade, recent) {
    const pool = this.pool(grade);
    let source = pool;
    if (grade >= 4) {
      this._three = this._three || pool.filter(x => x.kind === 'three');
      if (this._three.length && Math.random() < 0.45) source = this._three;
    }
    const avoid = new Set(recent || []);
    for (let i = 0; i < 30; i++) {
      const it = source[Math.floor(Math.random() * source.length)];
      if (!avoid.has(it.h)) return it;
    }
    return source[Math.floor(Math.random() * source.length)];
  },

  count() { return this.build().length; },
};
