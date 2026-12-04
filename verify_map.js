/* 爬山地图 + 年级小关 + 过关登记 + 开局出怪节奏 端到端验证 */
const path = require('path');
const { chromium } = require(path.join('C:/Users/wwy/AppData/Local/npm-cache/_npx/423231821c231c73/node_modules/playwright'));
const EXE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = 'file:///D:/Workbuddy/2026-12-01-11-02-19/%E6%8B%BC%E9%9F%B3%E6%8B%BC%E8%AF%BB%E4%BF%9D%E5%8D%AB%E6%88%98-%E6%A4%8D%E7%89%A9%E5%A4%A7%E6%88%98%E5%83%B5%E5%B0%B8%E7%89%88.html';
let n = 0;
function ok(cond, msg) { if (!cond) throw new Error(msg); console.log('PASS ' + (++n) + ': ' + msg); }

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(URL);
  await page.waitForFunction(() => window.__PYZ_API__ && window.__PYZ_API__.LevelMap);

  const info = await page.evaluate(() => {
    const out = [];
    for (let g = 1; g <= 6; g++) {
      const ls = window.__PYZ_API__.LevelMap.levels(g);
      out.push({
        grade: g, levels: ls.length,
        counts: ls.map(x => x.count),
        valid: ls.every(L => L.count === L.chars.length && L.chars.every(c => c.parts && c.parts.final && c.parts.tone)),
        unique: ls.every(L => new Set(L.chars.map(c => c.h)).size === L.chars.length),
        sorted: ls.every(L => {
          const rank = { two: 0, three: 1, single: 2 };
          return L.chars.every((c, i) => !i || rank[L.chars[i - 1].kind] <= rank[c.kind]);
        }),
        last: ls[ls.length - 1].count,
        ordinary: ls.slice(0, -1).every(L => L.count <= 20 && L.count >= 18),
      });
    }
    return out;
  });
  ok(info.every(x => x.valid && x.unique && x.sorted), '各年级小关均为有效、去重、两拼在前三拼/单拼在后的生字');
  ok(info.every(x => x.ordinary), '普通关均为 18–20 字');
  ok(info.every(x => x.last === 40), '各年级最后一关均为 40 字');
  console.log('分关统计:', JSON.stringify(info.map(x => ({ g: x.grade, levels: x.levels, counts: x.counts }))));

  await page.click('#screen-menu [data-nav="map"]');
  ok(await page.locator('.world-node:not([data-err])').count() === 6, '爬山地图显示 6 个年级节点');
  await page.screenshot({ path: 'D:/Workbuddy/2026-12-01-11-02-19/build-pvz/shot_world_map.png' });
  await page.click('.world-node[data-grade="1"]');
  const lvCount = await page.locator('.grade-node').count();
  ok(lvCount > 1, '进入一年级后显示多个小关（' + lvCount + '关）');
  ok(await page.locator('#grade-runner').isVisible(), '年级地图显示主角小人');
  await page.screenshot({ path: 'D:/Workbuddy/2026-12-01-11-02-19/build-pvz/shot_grade_map.png' });
  const overlap = await page.evaluate(() => {
    const bad = [];
    for (let g = 2; g <= 6; g++) {
      window.__PYZ_API__.renderGradeMap(g);
      const rs = [...document.querySelectorAll('.grade-node')].map(el => ({ el, r: el.getBoundingClientRect() }));
      let count = 0;
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i].r, b = rs[j].r;
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) count++;
      }
      bad.push({ grade: g, overlaps: count });
    }
    window.__PYZ_API__.renderGradeMap(1);
    return bad;
  });
  ok(overlap.every(x => x.overlaps === 0), '各年级关卡节点无重叠（' + JSON.stringify(overlap) + '）');

  await page.click('.grade-node[data-index="1"]');
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.o.level);
  const spawn = await page.evaluate(() => {
    const g = window.gameInstance;
    return {
      first: g.spawnPlan.find(s => !s.bigWave).t,
      early: g.spawnPlan.filter(s => !s.bigWave && s.t < 20).length,
      targetCount: g.o.level.count,
      queueUnique: new Set(g.levelQueue.map(x => x.h)).size === g.levelQueue.length,
    };
  });
  ok(spawn.first <= 5, '第一只僵尸在 5 秒内出现（计划 ' + spawn.first.toFixed(2) + 's）');
  ok(spawn.early <= 2, '前 20 秒最多安排 2 只僵尸（实际 ' + spawn.early + '只）');
  ok(spawn.queueUnique && spawn.targetCount === 20, '闯关队列只含本关 20 个不重复生字');

  // 模拟已拼对前 19 字，只真实完成最后一个字，以验证完整过关链路。
  await page.evaluate(() => {
    const g = window.gameInstance;
    g.levelDone = new Set(g.o.level.chars.slice(0, -1).map(x => x.h));
    g.levelQueue = [g.o.level.chars[g.o.level.chars.length - 1]];
    g.levelPending = null;
    g._updateLevelProgress();
    g._askPinyin('验收', () => {});
  });
  const want = await page.evaluate(() => {
    const p = window.gameInstance.levelPending.parts;
    return { initial: p.initial || '无', medial: p.medial || '无', final: p.final, tone: String(p.tone) };
  });
  for (const [k, v] of Object.entries(want)) {
    await page.click(`.py-modal .py-cards[data-k="${k}"] .py-card[data-v="${v}"]`);
  }
  await page.waitForSelector('#screen-result:not(.hidden)', { timeout: 10000 });
  const passed = await page.evaluate(() => {
    const r = window.__PYZ_API__.LevelStore.get('1-1');
    return { passed: !!(r && r.passed), text: document.querySelector('#result-body').innerText };
  });
  ok(passed.passed, '真实拼对后写入过关存档');
  ok(passed.text.includes('闯关成功') && passed.text.includes('20/20'), '结算页显示本关闯关成功与 20/20 进度');

  await page.click('#btn-home');
  const runner = await page.evaluate(() => {
    const r = document.querySelector('#grade-runner');
    const nodes = [...document.querySelectorAll('.grade-node')];
    const cur = nodes.find(x => x.classList.contains('current'));
    return { runner: parseFloat(r.style.left), current: parseFloat(cur.style.left) };
  });
  ok(Math.abs(runner.runner - runner.current) < 0.01, '过关后小人移动到下一个当前关卡');

  await page.click('#screen-grade [data-nav="map"]');
  await page.click('#screen-map [data-nav="menu"]');
  await page.click('#screen-menu [data-nav="bank"]');
  await page.click('.bank-grade-detail summary');
  ok(await page.locator('.level-chip.pass').count() >= 1, '题库管理关卡情况中登记已过关小关');

  // 实际等待 5 秒，确认僵尸真的生成，而不只是计划正确。
  const started = await page.evaluate(() => {
    window.__PYZ_API__.startLevelGame(window.__PYZ_API__.LevelMap.level(1, 2));
    const g = window.gameInstance;
    return { has: !!g, level: g && g.o.level && g.o.level.id, paused: g && g.paused, over: g && g.over, first: g && g.spawnPlan[0] };
  });
  ok(started.has && started.level === '1-2' && !started.paused && !started.over, '第一关完成后下一关可正常启动');
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.zombies.length >= 1, null, { timeout: 12000 });
  const live = await page.evaluate(() => ({ time: window.gameInstance.time, zombies: window.gameInstance.zombies.length }));
  ok(live.zombies >= 1 && live.zombies <= 2 && live.time <= 5.1, '实际游戏时间 5 秒内已出现僵尸且数量受控（' + live.zombies + '只，' + live.time.toFixed(2) + 's）');
  ok(errors.length === 0, '全流程无页面脚本错误');
  await browser.close();
  console.log('ALL ' + n + ' CHECKS PASS');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
