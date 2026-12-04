/* ============================================================
 * map.js — 爬山地图 / 年级小关地图 / 闯关启动
 * ============================================================ */
'use strict';

let currentMapGrade = 1;

function renderWorldMap() {
  const box = $('#world-nodes');
  if (!box) return;
  const positions = [[8, 78], [24, 64], [40, 50], [57, 37], [73, 24], [89, 13]];
  const summary = LevelStore.summary();
  const errActive = ErrCharStore.activeCount();
  const errPassed = ErrCharStore.batches().filter(b => b.cleared).length;
  const errReady = errActive >= ErrCharStore.THRESHOLD;
  let totalPassed = summary.passed, total = 0, currentGrade = 1, foundCurrent = false;
  let html = '';
  for (let g = 1; g <= 6; g++) {
    const p = LevelStore.progress(g);
    const prev = g > 1 ? LevelStore.progress(g - 1) : null;
    const unlocked = g === 1 || (prev && prev.passed === prev.total);
    total += p.total;
    if (unlocked && p.passed < p.total && !foundCurrent) { currentGrade = g; foundCurrent = true; }
    const state = !unlocked ? 'locked' : (p.passed === p.total ? 'pass' : (p.passed ? 'current' : 'none'));
    const [x, y] = positions[g - 1];
    html += `<button class="world-node ${state}" data-grade="${g}" style="left:${x}%;top:${y}%" ${unlocked ? '' : 'disabled'}>
      <span class="wn-flag">${!unlocked ? '🔒' : (p.passed === p.total ? '★' : '⚑')}</span>
      <b>${g}年级</b><small>${!unlocked ? '完成上学年后解锁' : p.passed + '/' + p.total + ' 关'}</small>
    </button>`;
  }
  // 错字关节点：未清账错字满 20 点亮可挑战；已通过批次显示历史
  html += `<button class="world-node ${errReady ? 'current' : 'none'}" data-err="1" style="left:5%;top:12%">
    <span class="wn-flag">${errReady ? '🔤' : (errPassed ? '✓' : '🔤')}</span>
    <b>错字关</b><small>${errReady ? `${errActive} 个错字待清账` : (errPassed ? `已通过 ${errPassed} 批` : `错字满 ${ErrCharStore.THRESHOLD} 开启`)}</small>
  </button>`;
  box.innerHTML = html;
  $('#map-total').textContent = '已过关 ' + totalPassed + ' / ' + total + ' 小关' + (summary.orphan ? '（另有' + summary.orphan + '条旧记录未计入）' : '')
    + ' · 错字 ' + errActive + '/' + ErrCharStore.THRESHOLD;
  box.querySelectorAll('.world-node').forEach(b => b.onclick = () => {
    if (b.dataset.err) startErrLevel();
    else renderGradeMap(+b.dataset.grade);
  });
  const runner = $('#world-runner');
  const [x, y] = positions[currentGrade - 1];
  runner.style.left = x + '%'; runner.style.top = (y + 10) + '%';
  runner.title = currentGrade + '年级 · 当前进度';
}

function _gradePositions(n) {
  const cols = n > 30 ? 7 : (n > 24 ? 6 : (n > 16 ? 5 : 4)), rows = Math.ceil(n / cols);
  const pts = [];
  for (let i = 0; i < n; i++) {
    let row = Math.floor(i / cols), col = i % cols;
    if (row % 2) col = cols - 1 - col;
    pts.push({ x: 10 + col * (80 / (cols - 1)), y: rows === 1 ? 50 : 14 + row * (72 / (rows - 1)) });
  }
  return pts;
}

function renderGradeMap(grade) {
  show('grade');
  currentMapGrade = grade;
  const levels = LevelMap.levels(grade);
  const box = $('#grade-nodes');
  if (!box || !levels.length) return;
  const p = LevelStore.progress(grade);
  const pts = _gradePositions(levels.length);
  let html = '';
  levels.forEach((L, i) => {
    const rec = LevelStore.get(L.id);
    const passed = LevelStore.isPassed(L.id);
    const unlocked = LevelStore.isUnlocked(grade, L.index);
    const available = passed || unlocked;
    const state = passed ? 'pass' : (!available ? 'locked' : (i === p.current ? 'current' : 'none'));
    html += `<button class="grade-node ${state}" data-index="${L.index}" style="left:${pts[i].x}%;top:${pts[i].y}%" ${available ? '' : 'disabled'}>
      <span class="gn-no">${available ? L.index : '🔒'}</span><b>第${L.index}关</b>
      <small>${L.count}字${L.final ? ' · 末关' : ''}</small>
      <em>${passed ? '已过关' : (!available ? '未解锁' : (i === p.current ? '当前关' : '未过关'))}</em>
    </button>`;
  });
  box.innerHTML = html;
  $('#grade-title').textContent = grade + '年级 · 关卡地图';
  $('#grade-summary').textContent = '已过关 ' + p.passed + ' / ' + p.total;
  $('#grade-hint').textContent = '从第 1 关开始，打过上一关才解锁下一关；已过关卡可重玩。普通关约 ' + levels[0].count + ' 字，末关 ' + levels[levels.length - 1].count + ' 字。';
  const path = $('#grade-path');
  path.setAttribute('points', pts.map(q => q.x + ',' + q.y).join(' '));
  box.querySelectorAll('.grade-node').forEach(b => b.onclick = () => {
    const L = LevelMap.level(grade, +b.dataset.index);
    if (L) startLevelGame(L);
  });
  const runner = $('#grade-runner');
  runner.style.left = pts[p.current].x + '%';
  runner.style.top = (pts[p.current].y + 9) + '%';
  runner.title = '当前：' + levels[p.current].name;
}

function startLevelGame(level) {
  if (!level || (!LevelStore.isPassed(level.id) && !LevelStore.isUnlocked(level.grade, level.index))) {
    alert('请先打过上一关，再挑战这一关。');
    return;
  }
  show('game');
  window.gameInstance = new EduGame($('#game-root'), {
    mode: 'solo', subject: 'pinyin', grade: level.grade,
    zombieSpeedMul: 1, plantPowerMul: 1, answerMode: 'choice',
    duration: level.duration, level: level,
    onFinish: showResult,
    onQuit: () => renderGradeMap(level.grade),
  });
}

/** 错字关：未清账错字满 20 个时，用错字库的字组一关，全部拼对后清账 */
function startErrLevel() {
  const batch = ErrCharStore.openBatch();
  if (!batch) {
    const active = ErrCharStore.activeCount();
    alert(active === 0
      ? '错字库还没有错字，先去拼读闯关，拼错的字会自动记入错字库。'
      : `错字还差 ${ErrCharStore.THRESHOLD - active} 个（当前 ${active} 个），满 ${ErrCharStore.THRESHOLD} 个即可挑战错字关。`);
    return;
  }
  show('game');
  window.gameInstance = new EduGame($('#game-root'), {
    mode: 'solo', subject: 'pinyin', grade: batch.grade,
    zombieSpeedMul: 1, plantPowerMul: 1, answerMode: 'choice',
    duration: Math.max(180, batch.chars.length * 15),
    level: {
      id: batch.id, grade: batch.grade, index: 0, name: batch.name,
      chars: batch.chars, count: batch.chars.length, isErrLevel: true,
    },
    onFinish: (rep) => {
      if (rep.win) {
        try {
          const n = ErrCharStore.clearBatch(batch.id);
          console.log('错字关通过，清账 ' + n + ' 个错字');
        } catch (e) { console.warn('错字清账失败（不影响游戏）', e); }
      }
      showResult(rep);
    },
    onQuit: () => renderWorldMap(),
  });
}

function _formatSaveTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function renderSavePanel() {
  const box = $('#save-slots');
  if (!box) return;
  const current = LevelStore.summary();
  let total = 0;
  for (let g = 1; g <= 6; g++) total += LevelStore.progress(g).total;
  const last = LevelStore.lastSaved();
  $('#save-status').textContent = '当前进度：已过关 ' + current.passed + ' / ' + total + ' 小关' +
    (current.orphan ? '（另有' + current.orphan + '条跳关/旧记录不计入进度）' : '') +
    ' · 自动存档：' + (last ? _formatSaveTime(last) : '暂无');
  let html = '';
  for (let i = 1; i <= 3; i++) {
    const slot = LevelStore.slotInfo(i);
    const data = slot && slot.data;
    const levels = data && data.levels ? data.levels : {};
    const slotSummary = LevelStore.summary(levels);
    const slotPassed = slotSummary.passed;
    html += `<div class="save-slot ${slot ? 'filled' : ''}">
      <b>存档位 ${i}</b>
      <span>${slot ? _formatSaveTime(slot.savedAt) : '空存档位'}</span>
      <small>${slot ? '已过关 ' + slotPassed + ' 小关' + (slotSummary.orphan ? ' · 另有' + slotSummary.orphan + '条旧记录' : '') : '保存后可在以后读取'}</small>
      <div class="wl-ops">
        <button class="mbtn tiny save-slot-btn" data-save="${i}">${slot ? '覆盖保存' : '保存'}</button>
        <button class="mbtn tiny ghost save-slot-btn" data-load="${i}" ${slot ? '' : 'disabled'}>读取</button>
      </div>
    </div>`;
  }
  box.innerHTML = html;
  box.querySelectorAll('[data-save]').forEach(b => b.onclick = () => {
    const i = +b.dataset.save;
    if (LevelStore.slotInfo(i) && !confirm('确定覆盖存档位 ' + i + ' 吗？')) return;
    LevelStore.saveSlot(i);
    alert('已保存到存档位 ' + i);
    renderSavePanel();
  });
  box.querySelectorAll('[data-load]').forEach(b => b.onclick = () => {
    const i = +b.dataset.load;
    if (!confirm('读取存档位 ' + i + ' 将覆盖当前进度，确定吗？')) return;
    try {
      const n = LevelStore.loadSlot(i);
      renderWorldMap();
      renderSavePanel();
      alert('已读取存档位 ' + i + '，共 ' + n + ' 条关卡记录');
    } catch (e) { alert('读取失败：' + e.message); }
  });
  $('#btn-export-save').onclick = () => {
    const blob = new Blob([JSON.stringify(LevelStore.snapshot(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date(), p = n => String(n).padStart(2, '0');
    a.href = url;
    a.download = '拼音闯关存档-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#save-file').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const n = LevelStore.importData(reader.result);
        renderWorldMap(); renderSavePanel();
        alert('存档导入成功，共 ' + n + ' 条关卡记录');
      } catch (err) { alert('导入失败：' + err.message); }
      e.target.value = '';
    };
    reader.readAsText(f, 'utf-8');
  };
}
