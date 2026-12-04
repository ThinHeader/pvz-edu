/* 错字库：错字记录、关卡重考、错字关清账、错字库页面 端到端验证 */
const path = require('path');
const { chromium } = require(path.join('C:/Users/wwy/AppData/Local/npm-cache/_npx/423231821c231c73/node_modules/playwright'));
const URL = 'file:///D:/Workbuddy/2026-12-01-11-02-19/%E6%8B%BC%E9%9F%B3%E6%8B%BC%E8%AF%BB%E4%BF%9D%E5%8D%AB%E6%88%98-%E6%A4%8D%E7%89%A9%E5%A4%A7%E6%88%98%E5%83%B5%E5%B0%B8%E7%89%88.html';
let n = 0;
function ok(c, m) { if (!c) throw new Error(m); console.log('PASS ' + (++n) + ': ' + m); }
const waitPanelGone = p => p.waitForFunction(() => !document.querySelector('.py-modal'), null, { timeout: 10000 });

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(URL);
  await page.waitForFunction(() => window.__PYZ_API__ && window.__PYZ_API__.ErrCharStore);

  // ---------- 1. 存储基础 ----------
  // 分开记录并加间隔，保证 lastErr 时间戳递增，排序结果确定
  // 注意：page.evaluate 只支持单个参数，目标字与选项需合并传入
  const recordStep = (t, o) => page.evaluate(([a, b]) =>
    window.__PYZ_API__.ErrCharStore.record(a, b), [t, o]);
  await page.evaluate(() => { window.__PYZ_API__.ErrCharStore.clearAll(); });
  await recordStep({ h: '花', py: 'huā', parts: { initial: 'h', medial: '', final: 'ua', tone: 1 } },
    { levelName: '1年级第1关', grade: 1, pos: 'final', wrongVal: 'o' });
  await new Promise(r => setTimeout(r, 15));
  await recordStep({ h: '花', py: 'huā', parts: { initial: 'h', medial: '', final: 'ua', tone: 1 } },
    { levelName: '自由练习', grade: 1, pos: 'tone', wrongVal: '3' });
  await new Promise(r => setTimeout(r, 15));
  await recordStep({ h: '鸟', py: 'niǎo', parts: { initial: 'n', medial: 'i', final: 'ao', tone: 3 } },
    { levelName: '1年级第1关', grade: 1, pos: 'initial', wrongVal: 'd' });
  await new Promise(r => setTimeout(r, 15));
  const base = await page.evaluate(() => {
    const S = window.__PYZ_API__.ErrCharStore;
    return {
      active: S.activeCount(),
      list: S.list().map(c => ({ h: c.h, wrong: c.wrong, pos: c.details[c.details.length - 1].pos })),
      batch: S.openBatch(), // 只有 2 个未清账错字，不足 20
      raw: JSON.parse(localStorage.getItem('pvzEduErrChars')).chars['花'].details.length,
    };
  });
  ok(base.active === 2, '记录错字后未清账计数为 2');
  ok(base.list[0].h === '鸟' && base.list[0].wrong === 1 && base.list[1].wrong === 2, '同一字多次错误累计次数，按最近错误倒序');
  ok(base.list[1].pos === '声调', '最近一次错误位置记录为声调');
  ok(base.batch === null, '未清账错字不足 20 个时不开错字关');
  ok(base.raw === 2, '错字错误详情完整落盘（2 条）');

  // ---------- 2. 世界地图错字关节点 ----------
  await page.click('#screen-menu [data-nav="map"]');
  const node1 = await page.evaluate(() => {
    const el = document.querySelector('.world-node[data-err="1"]');
    return { text: el ? el.innerText.replace(/\n/g, ' ') : null, cls: el ? el.className : null };
  });
  ok(node1.text && node1.text.includes('错字关'), '世界地图出现错字关节点：' + node1.text);
  ok(node1.cls.includes('none'), '错字不足 20 时节点为待开启状态');

  // ---------- 3. 关卡内：拼错 → 记录错字 + 重新出题；拼对 → 过关 ----------
  await page.click('.world-node[data-grade="1"]');
  await page.click('.grade-node[data-index="1"]');
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.o.level);
  // 预置：19 字已拼对，队列只剩最后一个字
  await page.evaluate(() => {
    const g = window.gameInstance;
    g.levelDone = new Set(g.o.level.chars.slice(0, -1).map(x => x.h));
    g.levelQueue = [g.o.level.chars[g.o.level.chars.length - 1]];
    g.levelPending = null;
    g._updateLevelProgress();
    g._askPinyin('验收', () => {});
  });
  const target = await page.evaluate(() => window.gameInstance.levelPending.h);
  // 故意点错声调
  const wrongTone = await page.evaluate(() => {
    const w = window.gameInstance.levelPending.parts.tone;
    const btn = [...document.querySelectorAll('.py-cards[data-k="tone"] .py-card')].find(b => b.dataset.v !== String(w));
    return { v: btn.dataset.v };
  });
  await page.click(`.py-modal .py-cards[data-k="tone"] .py-card[data-v="${wrongTone.v}"]`);
  await waitPanelGone(page);
  const afterWrong = await page.evaluate((ch) => {
    const S = window.__PYZ_API__.ErrCharStore;
    const g = window.gameInstance;
    const rec = S.list().find(c => c.h === ch);
    return {
      inLib: !!rec, wrong: rec && rec.wrong,
      pos: rec && rec.details[0].pos, val: rec && rec.details[0].wrongVal,
      level: rec && rec.details[0].level,
      requeued: g.levelQueue.some(x => x.h === ch),
      done: g.levelDone.size, over: g.over,
      progress: document.querySelector('.level-progress').textContent,
    };
  }, target);
  ok(afterWrong.inLib, '拼错后该字记入错字库（' + target + '）');
  ok(afterWrong.pos === '声调' && afterWrong.val === wrongTone.v && afterWrong.level === '1年级第1关', '错字详情含关卡/位置/错选值');
  ok(afterWrong.requeued, '拼错的字重新入队，稍后再次出题');
  ok(afterWrong.done === 19 && !afterWrong.over, '拼错不计入过关进度，游戏不中断');
  ok(afterWrong.progress.includes('待重考1'), '顶栏进度显示待重考数量：' + afterWrong.progress);
  // 重新出题：该字再次出现，这次拼对
  await page.evaluate(() => window.gameInstance._askPinyin('验收', () => {}));
  const want2 = await page.evaluate(() => {
    const p = window.gameInstance.levelPending.parts;
    return { initial: p.initial || '无', medial: p.medial || '无', final: p.final, tone: String(p.tone) };
  });
  ok(await page.evaluate(() => window.gameInstance.levelPending.h) === target, '重考出的仍是刚才拼错的字');
  for (const [k, v] of Object.entries(want2)) {
    await page.click(`.py-modal .py-cards[data-k="${k}"] .py-card[data-v="${v}"]`);
  }
  await page.waitForSelector('#screen-result:not(.hidden)', { timeout: 10000 });
  const pass = await page.evaluate((ch) => {
    const S = window.__PYZ_API__.ErrCharStore;
    const rec = S.list().find(c => c.h === ch);
    return {
      passed: !!(window.__PYZ_API__.LevelStore.get('1-1') || {}).passed,
      kept: !!rec && rec.cleared === false,
      stillActive: S.activeChars().some(c => c.h === ch),
      text: document.querySelector('#result-body').innerText,
    };
  }, target);
  ok(pass.passed, '欠账错字重考拼对后，关卡判定过关');
  ok(pass.kept && pass.stillActive, '错字库中该字仍保留待重考（未清账），关卡过关不自动清账');
  ok(pass.text.includes('闯关成功') && pass.text.includes('20/20'), '结算页正常显示闯关成功');

  // ---------- 4. 错字关：满 20 开批 → 全部拼对 → 清账 ----------
  await page.evaluate(() => {
    const S = window.__PYZ_API__.ErrCharStore;
    S.clearAll();
    const bank = window.__PYZ_API__.PinyinBank;
    const used = new Set();
    for (let i = 0; i < 20; i++) {
      let c;
      do { c = bank.pick(2, []); } while (used.has(c.h) && used.size < 500);
      used.add(c.h);
      S.record({ h: c.h, py: c.py, parts: c.parts }, { levelName: '预置测试', grade: 2, pos: 'final', wrongVal: 'x' });
    }
  });
  const batch = await page.evaluate(() => {
    const b = window.__PYZ_API__.ErrCharStore.openBatch();
    return b ? { id: b.id, name: b.name, n: b.chars.length } : null;
  });
  ok(batch && batch.n === 20, '错字满 20 个成功开批：' + (batch && batch.name));
  await page.evaluate(() => window.__PYZ_API__.startErrLevel());
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.o.level && window.gameInstance.o.level.isErrLevel);
  ok(await page.evaluate((id) => window.gameInstance.o.level.id === id, batch.id), '错字关以批次 id 启动');
  // 逐个拼对全部 20 字
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.gameInstance._askPinyin('验收', () => {}));
    const w = await page.evaluate(() => {
      const p = window.gameInstance.levelPending.parts;
      return { initial: p.initial || '无', medial: p.medial || '无', final: p.final, tone: String(p.tone) };
    });
    for (const [k, v] of Object.entries(w)) {
      await page.click(`.py-modal .py-cards[data-k="${k}"] .py-card[data-v="${v}"]`);
    }
    await waitPanelGone(page);
  }
  await page.waitForSelector('#screen-result:not(.hidden)', { timeout: 10000 });
  const cleared = await page.evaluate((id) => {
    const S = window.__PYZ_API__.ErrCharStore;
    return {
      active: S.activeCount(),
      batch: S.batches().find(b => b.id === id),
      levelRec: window.__PYZ_API__.LevelStore.get(id),
      resultText: document.querySelector('#result-body').innerText,
    };
  }, batch.id);
  ok(cleared.active === 0, '错字关通过后 20 个错字全部清账');
  ok(cleared.batch && cleared.batch.cleared === true, '批次记录标记已清账');
  ok(!cleared.levelRec, '错字关不写入普通关卡存档，不污染关卡进度');
  ok(cleared.resultText.includes('错字关通过') && cleared.resultText.includes('已清账'), '结算页提示错字关清账结果');

  // ---------- 5. 错字库页面 ----------
  await page.click('#btn-home'); // 返回错字库
  await page.waitForSelector('#screen-errbank:not(.hidden)');
  const pageUi = await page.evaluate(() => {
    const S = window.__PYZ_API__.ErrCharStore;
    // 重新造 3 个错字用于页面展示
    ['花', '鸟', '水'].forEach(h => {
      const c = window.__PYZ_API__.PinyinBank.build().find(x => x.h === h);
      if (c) S.record({ h: c.h, py: c.py, parts: c.parts }, { levelName: '1年级第1关', grade: 1, pos: 'final', wrongVal: 'o' });
    });
    window.__PYZ_API__.renderErrBank && document.querySelector('[data-nav="menu"]');
    return { status: document.querySelector('#errbank-status').textContent, rows: document.querySelectorAll('.err-table tr').length, chars: [...document.querySelectorAll('.err-char')].map(e => e.textContent) };
  });
  await page.evaluate(() => { document.querySelector('#screen-menu [data-nav="errbank"]').click(); });
  const pageUi2 = await page.evaluate(() => {
    // 待重考分区行数（不含表头）与错字列表
    const pendingBox = [...document.querySelectorAll('#errbank-body h3')].find(h => h.textContent.includes('待重考'));
    const table = pendingBox ? pendingBox.nextElementSibling : null;
    return {
      status: document.querySelector('#errbank-status').textContent,
      pendingRows: table ? table.querySelectorAll('tr').length - 1 : 0,
      chars: table ? [...table.querySelectorAll('.err-char')].map(e => e.textContent) : [],
      btn: document.querySelector('#btn-err-level').textContent,
      detailOpen: document.querySelectorAll('.err-detail summary').length,
    };
  });
  ok(pageUi2.pendingRows === 3, '错字库待重考分区列出 3 个错字（' + pageUi2.chars.join('、') + '）');
  ok(pageUi2.chars.join('') === '花鸟水', '待重考错字为花、鸟、水');
  ok(pageUi2.status.includes('未清账错字 3 / 20'), '状态栏显示未清账计数：' + pageUi2.status);
  ok(pageUi2.btn.includes('还差 17'), '不足 20 时挑战按钮禁用并提示差距：' + pageUi2.btn.trim());
  ok(pageUi2.detailOpen === 23, '每个错字（3 待重考 + 20 已清账）都提供错误详情展开');

  // ---------- 6. 清空错字库 ----------
  await page.evaluate(() => { window.confirm = () => true; });
  await page.click('#btn-err-clear');
  const afterClear = await page.evaluate(() => ({
    active: window.__PYZ_API__.ErrCharStore.activeCount(),
    status: document.querySelector('#errbank-status').textContent,
  }));
  ok(afterClear.active === 0 && afterClear.status.includes('累计错字 0'), '清空错字库生效');

  ok(errors.length === 0, '全流程无页面脚本错误' + (errors.length ? '：' + errors.join(' | ') : ''));
  await browser.close();
  console.log('ALL ' + n + ' CHECKS PASS');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
