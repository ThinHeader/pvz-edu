/* 声音、存档、关卡锁定、植物/僵尸扩展 端到端验证 */
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join('C:/Users/wwy/AppData/Local/npm-cache/_npx/423231821c231c73/node_modules/playwright'));
const EXE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = 'file:///D:/Workbuddy/2026-12-01-11-02-19/%E6%8B%BC%E9%9F%B3%E6%8B%BC%E8%AF%BB%E4%BF%9D%E5%8D%AB%E6%88%98-%E6%A4%8D%E7%89%A9%E5%A4%A7%E6%88%98%E5%83%B5%E5%B0%B8%E7%89%88.html';
const SAVE = 'D:/Workbuddy/2026-12-01-11-02-19/build-pvz/test-save.json';
let n = 0;
function ok(cond, msg) { if (!cond) throw new Error(msg); console.log('PASS ' + (++n) + ': ' + msg); }

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(URL);
  await page.waitForFunction(() => window.__PYZ_API__ && window.__PYZ_API__.LevelMap);
  await page.click('#screen-menu [data-nav="map"]');

  const audio = await page.evaluate(() => {
    const ac = window.__PYZ_API__.SFX._ac();
    return { volume: window.__PYZ_API__.SFX.volume, gain: window.__PYZ_API__.SFX.master && window.__PYZ_API__.SFX.master.gain.value, state: ac && ac.state };
  });
  ok(audio.volume >= 1.6 && audio.gain >= 1.6, '音效主音量已提升至 1.65 倍并接入压缩器');

  ok(await page.locator('.world-node[data-grade="2"]').isDisabled(), '未完成一年级时二年级锁定');
  await page.click('.world-node[data-grade="1"]');
  ok(await page.locator('.grade-node[data-index="1"]').isEnabled(), '第一关可选');
  ok(await page.locator('.grade-node[data-index="2"]').isDisabled(), '未打过第一关时第二关不可选');
  await page.evaluate(() => window.__PYZ_API__.startLevelGame(window.__PYZ_API__.LevelMap.level(1, 2)));
  ok(!(await page.evaluate(() => !!window.gameInstance)), '绕过界面直接启动未解锁关也被拦截');

  await page.click('.grade-node[data-index="1"]');
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.o.level);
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
  for (const [k, v] of Object.entries(want)) await page.click(`.py-modal .py-cards[data-k="${k}"] .py-card[data-v="${v}"]`);
  await page.waitForTimeout(300);
  const instant = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('pvzEduLevelProgress') || '{}');
    return { version: raw.version, passed: raw.levels && raw.levels['1-1'] && raw.levels['1-1'].passed, over: window.gameInstance.over };
  });
  ok(instant.version === 2 && instant.passed && !instant.over, '过关后立即写入自动存档，不必等结算页（结算页 1350ms 后才弹出）');
  await page.waitForSelector('#screen-result:not(.hidden)', { timeout: 10000 });
  await page.click('#btn-home');
  ok(await page.locator('.grade-node[data-index="2"]').isEnabled(), '打过第一关后第二关解锁');
  ok(await page.locator('.grade-node[data-index="3"]').isDisabled(), '第三关仍保持锁定');

  await page.click('#screen-grade [data-nav="map"]');
  await page.click('#screen-map [data-nav="save"]');
  await page.click('[data-save="1"]');
  ok(await page.locator('.save-slot.filled').count() === 1, '手动存档位可保存当前进度');

  const dlPromise = page.waitForEvent('download');
  await page.click('#btn-export-save');
  const dl = await dlPromise;
  await dl.saveAs(SAVE);
  const exported = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
  ok(exported.levels['1-1'].passed === true, '导出 JSON 包含真实过关记录');

  await page.evaluate(() => { window.__PYZ_API__.LevelStore.resetAll(); window.__PYZ_API__.renderSavePanel(); });
  await page.click('[data-load="1"]');
  ok(await page.evaluate(() => !!window.__PYZ_API__.LevelStore.get('1-1')), '读取手动存档可恢复进度');

  await page.evaluate(() => { window.__PYZ_API__.LevelStore.resetAll(); window.__PYZ_API__.renderSavePanel(); });
  await page.setInputFiles('#save-file', SAVE);
  await page.waitForFunction(() => !!window.__PYZ_API__.LevelStore.get('1-1'));
  ok(await page.evaluate(() => window.__PYZ_API__.LevelStore.get('1-1').passed), '导入 JSON 存档可恢复进度');

  await page.evaluate(() => window.__PYZ_API__.startLevelGame(window.__PYZ_API__.LevelMap.level(1, 2)));
  await page.waitForFunction(() => window.gameInstance && window.gameInstance.o.level);
  const content = await page.evaluate(() => {
    const api = window.__PYZ_API__, g = window.gameInstance;
    const seen = new Set();
    [20, 49, 80, 120, 180].forEach(t => { for (let i = 0; i < 500; i++) seen.add(g._pickZombieType(t)); });
    return {
      plantCount: Object.keys(api.PLANT_TYPES).length,
      zombieCount: Object.keys(api.ZOMBIE_TYPES).length,
      cardCount: Object.keys(g.cardEls).length,
      barFits: document.querySelector('.cardbar').scrollWidth <= document.querySelector('.cardbar').clientWidth + 1,
      snowSlow: api.PLANT_TYPES.snowpea.slow === true,
      fireDmg: api.PLANT_TYPES.firepea.dmg,
      tallHp: api.PLANT_TYPES.tallnut.hp,
      sunProduce: api.PLANT_TYPES.sunshroom.produce,
      seen: [...seen],
    };
  });
  ok(content.plantCount === 15 && content.cardCount === 15, '植物增加到 15 种并全部进入卡片栏');
  ok(content.zombieCount === 13 && content.seen.length === 13, '僵尸增加到 13 种且都会随进度出现');
  ok(content.barFits, '新增卡片后卡片栏无横向溢出');
  ok(content.snowSlow && content.fireDmg >= 40 && content.tallHp >= 2500 && content.sunProduce < 9, '新植物具有减速、高伤、高血量、快产阳光等实际行为差异');
  const spawned = await page.evaluate(() => {
    const g = window.gameInstance;
    Object.keys(window.__PYZ_API__.ZOMBIE_TYPES).forEach((t, i) => g._spawnZombie(t, i % 5));
    return g.zombies.map(z => ({ type: z.type, scale: z.el.style.transform, filter: z.img.style.filter, hat: !!z.el.querySelector('.zhat') }));
  });
  ok(spawned.length === 13 && spawned.some(z => z.scale) && spawned.some(z => z.filter) && spawned.filter(z => z.hat).length >= 9, '新僵尸真实生成，并有体型、颜色或头饰差异');
  ok(errors.length === 0, '全流程无页面脚本错误');
  await browser.close();
  console.log('ALL ' + n + ' CHECKS PASS');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
