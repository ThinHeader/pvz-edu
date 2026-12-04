/* ============================================
 * main.js — 界面导航 / 配置 / 题库管理 / 统计 / 结算
 * ============================================ */
'use strict';

// ---------------- 屏幕切换 ----------------
const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];

function show(id) {
  $$('.screen').forEach(s => s.classList.add('hidden'));
  $('#screen-' + id).classList.remove('hidden');
}

// 通用导航按钮
$$('[data-nav]').forEach(b => b.onclick = () => {
  show(b.dataset.nav);
  if (b.dataset.nav === 'stats') renderStats();
  if (b.dataset.nav === 'bank') renderBankInfo();
  if (b.dataset.nav === 'errbank') renderErrBank();
  if (b.dataset.nav === 'map') renderWorldMap();
  if (b.dataset.nav === 'save') renderSavePanel();
});

// ---------------- 声音设置 ----------------
let audioSettingsResume = false;
function openAudioSettings() {
  const panel = $('#audio-settings');
  if (!panel.classList.contains('hidden')) return;
  panel.classList.remove('hidden');
  document.querySelectorAll('[data-audio-level]').forEach(input => {
    const key = input.dataset.audioLevel;
    input.value = SFX.levels[key];
    $('#' + input.id + '-val').textContent = Math.round(SFX.levels[key]) + '%';
  });
  audioSettingsResume = !!(window.gameInstance && !window.gameInstance.over && !window.gameInstance.paused);
  if (audioSettingsResume) window.gameInstance.togglePause();
}
function closeAudioSettings() {
  $('#audio-settings').classList.add('hidden');
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (audioSettingsResume && window.gameInstance && !window.gameInstance.over && window.gameInstance.paused) {
    window.gameInstance.togglePause();
  }
  audioSettingsResume = false;
}
window.openAudioSettings = openAudioSettings;
window.closeAudioSettings = closeAudioSettings;
$$('[data-audio-settings]').forEach(b => b.onclick = openAudioSettings);
$('#audio-settings-x').onclick = closeAudioSettings;
$('#audio-settings-close').onclick = closeAudioSettings;
$('#audio-settings').onclick = e => { if (e.target.id === 'audio-settings') closeAudioSettings(); };
$$('[data-audio-level]').forEach(input => input.addEventListener('input', () => {
  const key = input.dataset.audioLevel;
  SFX.setLevel(key, input.value);
  $('#' + input.id + '-val').textContent = Math.round(input.value) + '%';
}));
$('#audio-test-tts').onclick = () => PinyinQuest._speak({
  h: '文', py: 'wén', parts: { initial: 'w', medial: '', final: 'en', tone: 2 }
});

// ---------------- 全屏切换 ----------------
function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    (document.documentElement.requestFullscreen && document.documentElement.requestFullscreen() || Promise.resolve()).catch(() => {});
  }
}
window.toggleFullscreen = toggleFullscreen;
document.addEventListener('fullscreenchange', () => {
  $$('.fs-btn').forEach(b => b.textContent = document.fullscreenElement ? '⛶ 取消全屏' : '⛶ 全屏');
  setTimeout(() => { if (window.gameInstance) gameInstance._fitScale(); }, 60);
});
$$('.fs-btn').forEach(b => b.onclick = toggleFullscreen);

// ---------------- 分段选择器 ----------------
function segInit(id, onChange) {
  const box = $(id);
  box.querySelectorAll('button').forEach(b => b.onclick = () => {
    box.querySelectorAll('button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    if (onChange) onChange(b.dataset.v);
  });
}
const segVal = id => $(id).querySelector('.active').dataset.v;

// ---------------- 配置页 ----------------
const CFG = {
  subject: 'pinyin', mode: 'solo', grade: 2,
  zspeed: 1, ppower: 1, answer: 'choice', duration: 180,
};

segInit('#cfg-subject', v => { CFG.subject = v; syncSubjectUI(); });
segInit('#cfg-mode', v => {
  CFG.mode = v;
  $('#mode-hint').textContent = v === 'solo'
    ? (CFG.subject === 'pinyin'
      ? '单人生存：点植物 → 点草地 → 拼对声母/介母/韵母/声调才种得下，守住 5 行草坪！'
      : '单人生存：答题种植物、答对强化攻击，守住 5 行草坪！')
    : '双人对战：左屏玩家1（植物方）、右屏玩家2（僵尸方），同题竞速，快者获得战场优势！';
  $('#row-answer').style.display = v === 'solo' && CFG.subject === 'english' ? '' : 'none';
});
segInit('#cfg-grade', v => { CFG.grade = +v; });
segInit('#cfg-zspeed', v => { CFG.zspeed = +v; });
segInit('#cfg-ppower', v => { CFG.ppower = +v; });
segInit('#cfg-answer', v => { CFG.answer = v; });
segInit('#cfg-duration', v => { CFG.duration = +v; });

// 科目切换时联动显示
$('#cfg-subject').addEventListener('click', () => {
  $('#row-answer').style.display = CFG.mode === 'solo' && CFG.subject === 'english' ? '' : 'none';
  syncSubjectUI();
});

/** 拼音科目：显示拼读说明、禁用双人对战（对战的种植物来自答题，与拼读规则冲突） */
function syncSubjectUI() {
  const py = CFG.subject === 'pinyin';
  const rp = $('#row-pyrule');
  if (rp) rp.style.display = py ? '' : 'none';
  // 英语答题形式只在「英语 + 单人」时才有意义
  const ra = $('#row-answer');
  if (ra) ra.style.display = (CFG.mode === 'solo' && CFG.subject === 'english') ? '' : 'none';

  const bb = $('#btn-mode-battle');
  if (bb) {
    if (py && CFG.mode === 'battle') {
      CFG.mode = 'solo';
      $('#cfg-mode').querySelectorAll('button').forEach(x => x.classList.toggle('active', x.dataset.v === 'solo'));
      $('#row-answer').style.display = 'none';
    }
    bb.disabled = py;
    bb.title = py ? '拼音模式只支持单人生存：拼对拼音才种得下植物' : '';
    bb.classList.toggle('disabled', py);
  }
  if (py) {
    $('#mode-hint').textContent = CFG.mode === 'solo'
      ? '单人生存：点植物 → 点草地 → 拼对声母/介母/韵母/声调才种得下，守住 5 行草坪！'
      : '双人对战：左屏玩家1（植物方）、右屏玩家2（僵尸方），同题竞速，快者获得战场优势！';
  }
}

$('#btn-start').onclick = () => startGame();

function startGame() {
  show('game');
  const opts = {
    mode: CFG.mode, subject: CFG.subject, grade: CFG.grade,
    zombieSpeedMul: CFG.zspeed, plantPowerMul: CFG.ppower,
    answerMode: CFG.answer, duration: CFG.duration,
    onFinish: showResult,
    onQuit: () => show('menu'),
  };
  window.gameInstance = new EduGame($('#game-root'), opts);
}
var gameInstance = null;

// ---------------- 结算报告 ----------------
function showResult(rep) {
  show('result');
  const box = $('#result-body');
  const winText = rep.level
    ? (rep.win ? '🎉 ' + rep.level.name + '闯关成功！' : '💪 本关还没完成，再试一次！')
    : (rep.mode === 'battle'
      ? (rep.win === 'p1' ? '🛡 玩家1（植物方）获胜！基地守住了！' : '🧟 玩家2（僵尸方）获胜！攻陷了基地！')
      : (rep.win ? '🎉 挑战成功！你守住了草坪！' : '😢 僵尸吃掉了你的脑子…再试一次！'));
  const subjName = { pinyin: '拼音', english: '英语', math: '数学' }[rep.subject];

  let html = `<h2>📋 对局报告</h2>
    <p style="font-size:22px;margin:10px 0;"><b>${winText}</b></p>
    <p>科目：${subjName} · 年级难度：${rep.grade} · 时长：${Math.floor(rep.duration / 60)} 分 ${rep.duration % 60} 秒 · 击杀僵尸：${rep.kills}</p>`;

  if (rep.mode === 'battle' && rep.battle) {
    const b = rep.battle;
    html += `<table class="stat-table"><tr><th></th><th>玩家1 · 植物方</th><th>玩家2 · 僵尸方</th></tr>
      <tr><td><b>得分</b></td><td>${b.p1.score}</td><td>${b.p2.score}</td></tr>
      <tr><td><b>答题数</b></td><td>${b.p1.total}</td><td>${b.p2.total}</td></tr>
      <tr><td><b>正确率</b></td><td>${b.p1.acc}%</td><td>${b.p2.acc}%</td></tr>
      <tr><td><b>平均答题速度</b></td><td>${b.p1.avgT} 秒</td><td>${b.p2.avgT} 秒</td></tr>
      <tr><td><b>召唤单位</b></td><td>${b.p1.summons} 个植物</td><td>${b.p2.summons} 个僵尸</td></tr>
      <tr><td><b>基地剩余血量</b></td><td colspan="2">${b.baseHp} / 5</td></tr></table>`;
    html += `<p class="cfg-hint">速度更快的一方：${(b.p1.avgT && (!b.p2.avgT || b.p1.avgT <= b.p2.avgT)) ? '玩家1' : '玩家2'}（平均答题用时更短，获得的战场优势次数更多）</p>`;
  } else if (rep.subject === 'pinyin' && rep.pinyin) {
    const py = rep.pinyin;
    html += `<p style="margin-top:12px;font-size:18px;">拼读统计：共拼字 <b>${py.total}</b> 次，成功种下 <b>${py.ok}</b> 次，一次拼对率 <span class="acc-big">${py.firstTryRate}%</span>，平均 <b>${py.avgTries}</b> 次/字</p>
      <p class="cfg-hint">一次拼对率高，说明声母 / 介母 / 韵母分辨得清楚；平均次数偏高时，先听读音，再拆「声母 + 介母 + 韵母 + 声调」。</p>`;
  } else {
    html += `<p style="margin-top:12px;font-size:18px;">答题统计：共 <b>${rep.questions.total}</b> 题，正确 <b>${rep.questions.right}</b> 题，正确率 <span class="acc-big">${rep.questions.acc}%</span></p>`;
  }

  let levelNext = null;
  if (rep.level) {
    if (rep.level.isErrLevel) {
      html += `<p class="cfg-hint">${rep.win ? '🎉 错字关通过，本批 ' + rep.level.count + ' 个错字已清账！' : '本批错字仍未清账，可以再挑战。'}错字记录可在「🔤 错字库」中回顾。</p>`;
    } else {
      html += `<p class="cfg-hint">本关拼对 <b>${rep.level.cleared}/${rep.level.count}</b> 字 · 过关情况已登记到「题库管理 → 关卡情况」。</p>`;
      levelNext = LevelMap.level(rep.level.grade, rep.level.index + 1);
    }
  }
  html += `<div class="btn-row">
    <button class="mbtn big" id="btn-again">🔄 ${rep.level ? (rep.level.isErrLevel ? '再挑战错字关' : '再玩本关') : '再来一局'}</button>
    ${levelNext ? '<button class="mbtn" id="btn-next">➡️ 下一关</button>' : ''}
    <button class="mbtn ghost" id="btn-home">${rep.level ? (rep.level.isErrLevel ? '🔤 返回错字库' : '🗺️ 返回关卡地图') : '🏠 返回主页'}</button>
  </div>`;
  box.innerHTML = html;
  $('#btn-again').onclick = () => {
    if (!rep.level) { startGame(); return; }
    if (rep.level.isErrLevel) startErrLevel();
    else startLevelGame(LevelMap.level(rep.level.grade, rep.level.index));
  };
  $('#btn-home').onclick = () => {
    if (!rep.level) { show('menu'); return; }
    if (rep.level.isErrLevel) renderErrBank();
    else renderGradeMap(rep.level.grade);
  };
  const btnNext = $('#btn-next');
  if (btnNext && levelNext) btnNext.onclick = () => startLevelGame(levelNext);
}

// ---------------- 题库管理 ----------------
let bankSubject = 'pinyin';
segInit('#bank-subject', v => { bankSubject = v; renderBankInfo(); });

function renderBankInfo() {
  const c = QuestionEngine.customCount();
  const names = { pinyin: '拼音', english: '英语', math: '数学' };
  $('#bank-count').textContent =
    `当前自定义题量：拼音 ${c.pinyin} 条 · 英语 ${c.english} 条 · 数学 ${c.math} 条`;
  const t = BANK_TEMPLATE[bankSubject];
  $('#bank-template').textContent =
    `${t.desc}\n示例：\n` + JSON.stringify(t.example, null, 2);
  renderBankLevels();
  renderBankWordLists();
}

// ---------- 关卡情况（按年级聚合整局记录） ----------
function renderBankLevels() {
  const box = $('#bank-levels');
  if (!box) return;
  const rounds = StatStore.roundsList();
  const byGrade = {};
  for (let g = 1; g <= 6; g++) byGrade[g] = { played: 0, win: 0, last: null, best: 0 };
  rounds.forEach(r => {
    const g = +r.grade || 0;
    if (!byGrade[g]) return;
    byGrade[g].played++;
    if (r.win) byGrade[g].win++;
    byGrade[g].last = r;
    const py = r.pyTotal ? r.pyOk / r.pyTotal : 0;
    if (py > byGrade[g].best) byGrade[g].best = py;
  });
  let html = '<table class="stat-table bank-level-table"><tr><th>关卡</th><th>状态</th><th>玩过</th><th>过关</th><th>未过关</th><th>过关率</th><th>最近成绩</th></tr>';
  for (let g = 1; g <= 6; g++) {
    const s = byGrade[g];
    const st = s.played === 0 ? '<span class="lv-tag none">未挑战</span>'
      : (s.win > 0 ? '<span class="lv-tag pass">已过关</span>' : '<span class="lv-tag fail">未过关</span>');
    const rate = s.played ? Math.round(s.win / s.played * 100) + '%' : '—';
    const last = s.last
      ? `${s.last.win ? '✓' : '✗'} · 时长${s.last.duration}s · 击杀${s.last.kills}${s.last.pyTotal ? ` · 拼字${s.last.pyOk}/${s.last.pyTotal}` : ''}`
      : '—';
    html += `<tr><td><b>${g} 年级</b></td><td>${st}</td><td>${s.played}</td><td>${s.win}</td><td>${s.played - s.win}</td><td>${rate}</td><td class="lv-last">${last}</td></tr>`;
  }
  html += '</table>';
  if (!rounds.length) html += '<p class="cfg-hint" style="margin:6px 0 0;">还没有整局记录：自由练习通关（守住草坪）即记为「过关」。</p>';

  html += '<div class="bank-level-details">';
  for (let g = 1; g <= 6; g++) {
    const rows = LevelStore.list(g);
    const passed = LevelStore.progress(g).passed;
    html += `<details class="bank-grade-detail"><summary><b>${g}年级小关登记</b><span>${passed}/${rows.length} 关已过关</span></summary><div class="level-chip-grid">`;
    rows.forEach(({ level, record }) => {
      const ok = LevelStore.isPassed(level.id);
      const cls = ok ? 'pass' : (record ? 'fail' : 'none');
      const txt = ok ? '已过关' : (record ? '未过关' : '未挑战');
      const extra = record ? ` · 共${record.attempts || 1}次` : '';
      html += `<span class="level-chip ${cls}" title="${level.name}：${level.count}字${extra}"><b>第${level.index}关</b>${txt}<small>${level.count}字${extra}</small></span>`;
    });
    html += '</div></details>';
  }
  html += '</div>';
  box.innerHTML = html;
}

// ---------- 教材词表（人教版 12 册 + 沪教版备份） ----------
function renderBankWordLists() {
  const box = $('#bank-wordlists');
  const hBox = $('#bank-hujiao');
  if (!box) return;
  if (typeof RENJIAO_LISTS === 'undefined') { box.innerHTML = '<p class="cfg-hint">词表数据未加载</p>'; if (hBox) hBox.innerHTML = ''; return; }
  const imported = {};
  QuestionEngine.wordLists().forEach(r => { imported[r.id] = r; });
  let html = '<div class="wl-grid">';
  RENJIAO_LISTS.forEach(L => {
    const rec = imported[L.id];
    const n = rec ? rec.n : 0;
    const tag = rec
      ? `<span class="wl-tag on">已导入 ${n} 字</span>`
      : `<span class="wl-tag off">未导入</span>`;
    html += `<div class="wl-item">
      <div class="wl-name">${L.name} <small>（${L.chars.length} 字）</small></div>
      ${tag}
      <div class="wl-ops">
        <button class="mbtn tiny wl-import" data-id="${L.id}">${rec ? '重新导入' : '导入'}</button>
        ${rec ? '<button class="mbtn tiny ghost wl-remove" data-id="' + L.id + '">移除</button>' : ''}
      </div>
    </div>`;
  });
  html += '</div>';
  const allImported = RENJIAO_LISTS.every(L => imported[L.id]);
  html += `<div class="btn-row" style="margin-top:10px;">
    <button class="mbtn tiny" id="btn-wl-import-all">${allImported ? '全部重新导入' : '一次导入全部 12 册'}</button>
    <button class="mbtn tiny ghost" id="btn-wl-remove-all">移除全部词表</button>
  </div>`;
  box.innerHTML = html;

  box.querySelectorAll('.wl-import').forEach(b => b.onclick = () => importWordListById(b.dataset.id));
  box.querySelectorAll('.wl-remove').forEach(b => b.onclick = () => {
    const L = RENJIAO_LISTS.find(x => x.id === b.dataset.id);
    if (confirm(`确定从题库移除「${L.name}」的 ${L.chars.length} 个字吗？（与其它词表重复的字保留）`)) {
      const n = QuestionEngine.removeWordList(b.dataset.id);
      alert(`已移除 ${n} 个字`);
      renderBankInfo();
    }
  });
  const bAll = $('#btn-wl-import-all');
  if (bAll) bAll.onclick = () => {
    let sum = 0;
    try {
      RENJIAO_LISTS.forEach(L => { sum += QuestionEngine.importWordList(L); });
      alert(`✅ 全部词表导入完成，本次新增 ${sum} 个字`);
    } catch (e) { alert('❌ 导入失败：' + e.message); }
    renderBankInfo();
  };
  const bRmAll = $('#btn-wl-remove-all');
  if (bRmAll) bRmAll.onclick = () => {
    if (confirm('确定移除全部已导入词表吗？')) {
      RENJIAO_LISTS.slice().reverse().forEach(L => { try { QuestionEngine.removeWordList(L.id); } catch (e) {} });
      renderBankInfo();
    }
  };

  // 沪教版原词库备份区
  if (hBox && typeof HUJIAO_BACKUP !== 'undefined') {
    const rec = imported['hujiao-backup'];
    hBox.innerHTML = `<div class="wl-item">
      <div class="wl-name">${HUJIAO_BACKUP_META.name} <small>（${HUJIAO_BACKUP.length} 字）</small></div>
      ${rec ? `<span class="wl-tag on">已恢复 ${rec.n} 字</span>` : '<span class="wl-tag off">未恢复</span>'}
      <div class="wl-ops">
        <button class="mbtn tiny wl-hj" id="btn-hj-restore">恢复进题库</button>
        ${rec ? '<button class="mbtn tiny ghost" id="btn-hj-remove">移除</button>' : ''}
      </div>
    </div>`;
    $('#btn-hj-restore').onclick = () => {
      try {
        const n = QuestionEngine.restoreHujiaoBackup();
        alert(`✅ 原词库备份已恢复，本次新增 ${n} 个字`);
      } catch (e) { alert('❌ 恢复失败：' + e.message); }
      renderBankInfo();
    };
    const rm = $('#btn-hj-remove');
    if (rm) rm.onclick = () => {
      if (confirm('确定移除恢复的原词库备份吗？')) { QuestionEngine.removeWordList('hujiao-backup'); renderBankInfo(); }
    };
  }
}

function importWordListById(id) {
  const L = RENJIAO_LISTS.find(x => x.id === id);
  if (!L) return;
  try {
    const n = QuestionEngine.importWordList(L);
    alert(`✅ 「${L.name}」导入完成，本次新增 ${n} 个字（重复字自动去重）`);
  } catch (e) { alert('❌ 导入失败：' + e.message); }
  renderBankInfo();
}

$('#btn-bank-import').onclick = () => {
  try {
    const raw = $('#bank-text').value.trim();
    if (!raw) return alert('请先选择 JSON 文件或粘贴题库内容');
    const data = JSON.parse(raw);
    const n = QuestionEngine.importBank(bankSubject, data);
    alert(`✅ 导入成功！${names()[bankSubject]}题库新增 ${n} 条`);
    $('#bank-text').value = '';
    renderBankInfo();
  } catch (e) {
    alert('❌ 导入失败：' + e.message);
  }
};
function names() { return { pinyin: '拼音', english: '英语', math: '数学' }; }

$('#btn-bank-clear').onclick = () => {
  if (confirm('确定清空' + names()[bankSubject] + '的自定义题库吗？')) {
    QuestionEngine.clearCustom(bankSubject);
    renderBankInfo();
  }
};

$('#bank-file').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => { $('#bank-text').value = reader.result; };
  reader.readAsText(f, 'utf-8');
};

// ---------------- 学习统计 ----------------
function renderStats() {
  const box = $('#stats-body');
  const rep = StatStore.report();
  const rnd = rep.rounds || { total: 0, win: 0, winRate: 0 };
  if (!rep.total && !rnd.total) {
    box.innerHTML = '<h2>📊 学习统计</h2><p style="margin:16px 0;color:#888;">还没有答题记录，快去玩一局吧！</p><div class="btn-row"><button class="mbtn ghost" data-nav2="menu">返回</button></div>';
    bindBack(box); return;
  }
  let html = `<h2>📊 学习统计</h2>
    <p style="margin:12px 0;">累计答题 <b>${rep.total}</b> 次 · 总正确率 <span class="acc-big">${rep.acc}%</span> · 整局记录 <b>${rnd.total}</b> 局（胜率 <span class="acc-big">${rnd.winRate}%</span>，胜 <b>${rnd.win}</b> 局）</p>`;
  if (rep.weak.length) {
    html += `<p><b>⚠️ 薄弱知识点（正确率 &lt; 70%）：</b></p><div>${rep.weak.map(w => `<span class="weak-tag">${w.kp}（${w.acc}%）</span>`).join('')}</div>`;
  } else {
    html += '<p>✅ 暂无明显薄弱知识点，继续加油！</p>';
  }
  html += `<table class="stat-table"><tr><th>知识点</th><th>答题数</th><th>正确率</th><th>平均用时</th></tr>`;
  rep.kps.forEach(k => {
    html += `<tr><td>${k.kp}</td><td>${k.total}</td><td>${k.acc}%</td><td>${k.avgT} 秒</td></tr>`;
  });
  html += `</table>`;
  if (rnd.total) {
    html += `<div class="btn-row"><button class="mbtn ghost" id="btn-stats-rounds">🎯 整局明细（${rnd.total} 局）</button><button class="mbtn ghost" id="btn-stats-clear">🗑 清空统计数据</button><button class="mbtn ghost" data-nav2="menu">返回</button></div>
      <div id="stats-rounds">
        <div class="round-list">
          ${StatStore.roundsList().map(r => `<span class="round-chip ${r.win ? 'win' : 'lose'}">${r.subject}${r.grade}年级 · ${r.mode}${r.win ? '✓' : '✗'} · 时长${r.duration}s · 击杀${r.kills}${r.pyTotal ? ` · 拼字${r.pyOk}/${r.pyTotal}` : ''}</span>`).join('')}
        </div>
      </div>`;
  } else {
    html += `<div class="btn-row"><button class="mbtn ghost" id="btn-stats-clear">🗑 清空统计数据</button><button class="mbtn ghost" data-nav2="menu">返回</button></div>`;
  }
  box.innerHTML = html;
  bindBack(box);
  const btnClear = $('#btn-stats-clear');
  if (btnClear) btnClear.onclick = () => { if (confirm('确定清空所有学习统计数据吗？')) { StatStore.clear(); renderStats(); } };
  if (rnd.total) {
    $('#btn-stats-rounds').onclick = () => { StatStore.setRounds(StatStore.roundsList()); renderStats(); };
  }
}
function bindBack(box) {
  box.querySelectorAll('[data-nav2]').forEach(b => b.onclick = () => show(b.dataset.nav2));
}

// ---------------- 错字库 ----------------
function renderErrBank() {
  const box = $('#errbank-body');
  const status = $('#errbank-status');
  const actions = $('#errbank-actions');
  if (!box || !status) return;
  show('errbank');
  const active = ErrCharStore.activeCount();
  const all = ErrCharStore.list();
  const passedBatches = ErrCharStore.batches().filter(b => b.cleared).length;
  const ready = active >= ErrCharStore.THRESHOLD;
  const diff = Math.max(0, ErrCharStore.THRESHOLD - active);
  $('#errbank-threshold').textContent = ErrCharStore.THRESHOLD;
  status.textContent = '未清账错字 ' + active + ' / ' + ErrCharStore.THRESHOLD
    + ' · 累计错字 ' + all.length + ' 个 · 已通过错字关 ' + passedBatches + ' 批';

  actions.innerHTML =
    `<button class="mbtn ${ready ? 'big' : ''}" id="btn-err-level" ${ready ? '' : 'disabled'}>🚀 挑战错字关${ready ? '（' + active + ' 个错字）' : '（还差 ' + diff + ' 个）'}</button>`
    + (all.length ? '<button class="mbtn ghost" id="btn-err-clear">🗑 清空错字库</button>' : '')
    + '<button class="mbtn ghost" data-nav="menu">返回</button>';
  const btnLv = $('#btn-err-level');
  if (btnLv) btnLv.onclick = startErrLevel;
  const btnClr = $('#btn-err-clear');
  if (btnClr) btnClr.onclick = () => {
    if (confirm('确定清空错字库吗？所有错字记录与已通过批次历史都将删除，此操作不可恢复。')) {
      ErrCharStore.clearAll();
      renderErrBank();
      renderWorldMap();
    }
  };

  if (!all.length) {
    box.innerHTML = '<p style="margin:16px 0;color:#888;">还没有错字记录。去「闯关地图」或「自由练习」拼读，拼错的字会自动记在这里。</p>';
    return;
  }
  let html = '';
  const pending = all.filter(c => !c.cleared);
  const cleared = all.filter(c => c.cleared);
  if (pending.length) {
    html += '<h3 style="margin:14px 0 4px;">⏳ 待重考错字（' + pending.length + '）</h3>';
    html += renderErrTable(pending, false);
  }
  if (cleared.length) {
    html += '<h3 style="margin:14px 0 4px;">✅ 已清账错字（' + cleared.length + '）</h3>';
    html += renderErrTable(cleared, true);
  }
  box.innerHTML = html;
}

function renderErrTable(list, dim) {
  let html = '<table class="stat-table err-table"><tr><th>汉字</th><th>正确拼音</th><th>错几次</th><th>最近关卡</th><th>最近怎么错的</th><th>最近时间</th><th>详情</th></tr>';
  list.forEach(c => {
    const last = c.details[c.details.length - 1] || null;
    const timeStr = last ? _fmtErrTime(last.time) : '—';
    const lastErr = last ? `${last.level} · ${last.pos}错选「${last.wrongVal || '无'}」` : '—';
    html += `<tr class="${dim ? 'err-row-done' : ''}">
      <td class="err-char">${c.h}</td><td>${c.py}</td><td>${c.wrong}</td>
      <td>${last ? last.level : '—'}</td><td class="err-how">${lastErr}</td><td>${timeStr}</td>
      <td><details class="err-detail"><summary>展开</summary><div class="err-detail-body">
        ${c.details.slice().reverse().map(d => `<div class="err-log-item">${_fmtErrTime(d.time, true)} · ${d.level} · ${d.pos}错选「${d.wrongVal || '无'}」</div>`).join('') || '<span class="cfg-hint">暂无详情</span>'}
      </div></details></td>
    </tr>`;
  });
  return html + '</table>';
}

function _fmtErrTime(ts, withDate) {
  if (!ts) return '—';
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  const hm = p(d.getHours()) + ':' + p(d.getMinutes());
  return withDate ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

// ---------------- 初始化 ----------------
renderBankInfo();
syncSubjectUI();
show('menu');

// 只读调试/自动化入口，方便验证地图与关卡数据。
window.__PYZ_API__ = {
  LevelMap, LevelStore, PinyinBank, PinyinQuest, SFX, TTS_MANIFEST, PLANT_TYPES, ZOMBIE_TYPES, pickRandomPlant,
  ErrCharStore, startErrLevel,
  renderWorldMap, renderGradeMap, startLevelGame, renderSavePanel,
  getGame: () => window.gameInstance,
};
