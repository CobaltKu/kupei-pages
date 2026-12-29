// REPORT-05（C-36，2026-12-27）：kupei-report-publication/2、/1 附掛 presentation、五項條件與四張圖、研究報告頁、暫停／恢復、退回上一版。
// 後端尚未部署，全部用假的回應；跑法同 e2e_pages_stock_layout.mjs。設 SHOT=<資料夾> 另存畫面。
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { routeBackend, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = [], jobs = []
const check = (name, fn) => jobs.push(async () => { try { await fn(); results.push(['PASS', name]) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } })
const must = (c, m) => { if (!c) throw new Error(m) }
const clone = (x) => JSON.parse(JSON.stringify(x))

const IDS = ['kupei_events', 'margin_of_safety', 'short_term_momentum', 'market_expectation', 'bear_thesis']
const SECTIONS = ['short_term_check', 'valuation', 'growth_driver', 'thesis_counter', 'limits', 'report_info']
const TEXT = { short_term_check: '核心觀點\n• 現況：營收成長。\n短期動能：成立｜甲｜年增轉負', thesis_counter: 'T1 產品組合｜成立｜甲\nT1：產品組合\n判定理由：毛利率上升。' }
const sign = (role) => ({ role, signer: 'X', signed_at: '2026-12-23 08:30', report_version: 'V1', evidence: 'e', result: 'PASS' })
const meta = (o) => ({ stock_id: '2330', company_name: '台積電', report_period: '2026Q3', revision: 3, report_version: 'V1', generated_at: '2026-12-23T00:10:00Z', financial_period: '2026Q3', score_period: '2026Q3', valuation_date: '2026-11-23', price_date: '2026-12-22', evidence_date: '2026-12-23', evidence_sha256: 'a'.repeat(64), pdf_sha256: 'b'.repeat(64), evidence_status: 'OK', partial_reasons: [], pipeline_version: 'P', malware_scan_status: 'PASSED', claude_signoff: sign('報告產生'), codex_signoff: sign('數字複查'), publication_status: 'PUBLISHED', ...o })
const months = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
const PRES = {
  overview: { lead: '價格偏低但營收轉弱。', conditions: IDS.map((id, i) => ({ id, met: i !== 1, data: `${id} 數據<img src=x onerror="window.__x=1">`, flip: `${id} 推翻` })) },
  charts: {
    valuation: { unit: 'TWD', reportPriceDate: '2026-12-22', reportPrice: 227, kupei: { lower: 168.21, center: 366.8, upper: 488.84 }, historicalPe: { lower: 243.48, center: 253.4, upper: 276.38 } },
    monthlyRevenue: { unit: 'TWD_100M', points: months.map((month, i) => ({ month, value: 6 + i / 10, yoyPct: i % 2 ? -4.12 : 8.5 })) },
    quarterlyEps: { unit: 'TWD', points: ['2025Q3', '2025Q4', '2026Q1', '2026Q2', '2026Q3', '2026Q4', '2027Q1'].map((quarter, i) => ({ quarter, value: 4 + i / 5, estimated: i > 4 })) },
    grossMargin: { unit: 'PCT', thresholdPct: 37.7, points: ['2024Q4', '2025Q1', '2025Q2', '2025Q3', '2025Q4', '2026Q1', '2026Q2', '2026Q3'].map((quarter, i) => ({ quarter, value: 38 + i / 3 })) },
  },
}
const pub = (v, pres, m = {}) => JSON.stringify({ format: 'kupei-report-publication/' + v, publication: meta(m), sections: SECTIONS.map((id) => ({ id, title: id, text: TEXT[id] || '內文' })), ...(pres || {}) })
const rep = (rev, summary, extra = {}) => ({ period: '2026Q3', rev, status: 'PUBLISHED', title: 't', generatedAt: `2026-12-2${rev}T00:10:00Z`, publishedAt: `2026-12-2${rev}T01:00:00Z`, url: null, files: [], summary, ...extra })
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex')
/** 契約 2026-12-29 的 presentation 外層；over 覆蓋綁定欄位 */
const env = (summary, source, over = {}, pres = PRES) => ({ source, overview: clone(pres.overview), charts: clone(pres.charts), binding: { reportVersion: 'V1', summarySha256: sha(summary), evidenceSha256: 'a'.repeat(64), pdfSha256: 'b'.repeat(64), sourcePackageSha256: source === 'EMBEDDED' ? null : 'd'.repeat(64), ...over }, attachedAt: source === 'EMBEDDED' ? null : '2026-12-29T02:00:00.000Z' })
/** 後端對 /2 自動回 EMBEDDED；測試自己給 presentation 時用測試的 */
const full = (x) => { if ('presentation' in x) return x; let j = null; try { j = JSON.parse(x.summary) } catch { /* 純文字 */ } return { ...x, presentation: j?.overview && j?.charts ? env(x.summary, 'EMBEDDED', {}, j) : null } }
const conds = (...m) => IDS.map((id, i) => ({ id, met: m[i] }))
const cur = (o = {}) => ({ period: '2026Q3', rev: 3, reportVersion: 'V1', reportDate: '2026-12-23', publishedAt: '2026-12-23T01:00:00Z', format: 'kupei-report-publication/2', lead: '重點文字', conditions: conds(true, false, true, true, true), evidenceStatus: 'OK', partialReasons: [], tracking: null, ...o })
const paused = { state: 'PAUSED', reportVersion: 'V1', display: { evidenceDate: '2026-12-01', priceDate: '2026-12-01', financialPeriod: '2026Q3', scorePeriod: '2026Q3', valuationDate: '2026-12-01' }, updatedAt: '2026-12-14T01:00:00Z' }
const OV = () => [
  { code: '3441', name: '聯一光', current: cur({ reportDate: '2026-12-17', conditions: conds(true, null, true, true, true), evidenceStatus: 'PARTIAL', partialReasons: ['KuPei 估價下限'] }), lastBlocked: null },
  { code: '2330', name: '台積電', current: cur(), lastBlocked: null },
  { code: '4961', name: '天鈺', current: cur({ reportDate: '2026-12-20', lead: null, conditions: null, format: 'kupei-report-publication/1' }), lastBlocked: { code: 'PDF_MISMATCH', message: '後端文字', at: '2026-12-26T01:00:00Z', period: '2026Q3', reportVersion: 'V2' } },
  { code: '8114', name: null, current: null, lastBlocked: { code: 'NEW_CODE', message: '其他<b>原因</b>', at: null, period: '2026Q3', reportVersion: 'V1' } },
  { code: '9911', name: '櫻花', current: cur({ reportDate: '2026-12-01', tracking: paused }), lastBlocked: null },
]
async function open(hash, M = {}, vp = { width: 1280, height: 900 }) {
  M = Object.assign({ reports: [], calls: [], ov: { status: 200, body: { reports: OV() } }, ap: { enabled: false, pilotCodes: ['8081', '8114'], version: 4, updatedAt: null } }, M)
  const ctx = await b.newContext({ viewport: vp })
  await ctx.addInitScript((s) => { if (sessionStorage.getItem('t-in')) return; sessionStorage.setItem('t-in', '1'); localStorage.setItem('kupei:session', s) }, JSON.stringify({ token: 'kps_mock_1', username: 't-user', expiresAt: new Date(Date.now() + 864e5).toISOString() }))
  await routeBackend(ctx)
  await ctx.route(/\/api\/reports/, async (route) => {
    const r = route.request(), p = new URL(r.url()).pathname, m = r.method()
    const json = (status, body) => route.fulfill({ status, headers: CORS, body: JSON.stringify(body) }), err = (s, code) => json(s, { error: { code, message: code } })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (m !== 'GET') M.calls.push([m, p, JSON.parse(r.postData() || '{}'), r.headers().authorization])
    if (p === '/api/reports/overview') { M.reads = (M.reads || 0) + 1; return json(M.ov.status, M.ov.body) }
    if (p === '/api/reports/auto-publish') {
      if (M.ov.status !== 200) return err(404, 'NOT_FOUND')
      if (m === 'PUT') { if (M.ap429) return err(429, 'RATE_LIMITED'); if (M.conflict) { M.ap.version++; return err(409, 'VERSION_CONFLICT') } M.ap = { ...M.ap, enabled: JSON.parse(r.postData()).enabled, version: M.ap.version + 1 } }
      return json(200, M.ap)
    }
    if (/\/rollback$/.test(p)) { if (M.rbFail) return err(409, 'NO_PREVIOUS_VERSION'); const c = M.ov.body.reports.find((x) => x.code === '2330').current, q = JSON.parse(r.postData())
      if (M.rbCode) return err(409, M.rbCode); if (M.rbOdd) return json(200, {})
      if (c.rev === q.rev) return json(200, { status: 'ok', current: q.rev, publishedAt: '2026-12-22T01:00:00Z', unchanged: true })
      if (M.rbRace) c.rev = M.rbRace
      if (c.rev !== q.expectedCurrent) return json(409, { error: { code: 'VERSION_CONFLICT', message: 'x', details: { reason: 'CURRENT_CHANGED', current: c.rev } } })
      c.rev = q.rev; return json(200, { status: 'ok', current: q.rev, publishedAt: '2026-12-22T01:00:00Z', unchanged: false }) }
    if (/\/requests$/.test(p)) return json(200, { requests: [] })
    const one = p.match(/^\/api\/reports\/(\d{4})\/([^/]+)\/(\d+)$/)
    if (one) M.ones = (M.ones || 0) + 1
    if (M.hold) await M.hold
    if (one) { const x = M.reports.find((q) => String(q.rev) === one[3]); return x ? json(200, full(x)) : err(404, 'NOT_FOUND') }
    // 逐期 current：和 overview 讀同一份紀錄；測試自己給 current（含 undefined＝缺欄）時用測試的
    const k = M.ov.body?.reports?.find((x) => p.endsWith(x.code))?.current
    M.lists = (M.lists || 0) + 1; return json(200, { reports: M.reports.map(({ summary, presentation, ...x }) => ({ current: x.status === 'PUBLISHED' && k?.period === x.period && k?.rev === x.rev, ...x })) })
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelector('.page.on'), null, { timeout: 40000 })
  p.M = M
  return p
}
const text = (p, s) => p.evaluate((q) => document.querySelector(q)?.innerText || '', s)
const waitIn = (p, s, re) => p.waitForFunction(([q, r]) => new RegExp(r).test(document.querySelector(q)?.innerText || ''), [s, re.source], { timeout: 15000 })
const noX = (p, s) => p.evaluate((q) => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(q)].every((e) => e.scrollWidth <= e.clientWidth), s)
const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${n}.png` }) }
const stock = (summary, extra, vp) => open('#/stock/2330/home', { reports: [rep(3, summary, extra)] }, vp)

for (const [lb, vp] of [['桌機', { width: 1280, height: 900 }], ['手機 390', { width: 390, height: 844 }], ['手機 360', { width: 360, height: 740 }]]) {
  const mob = vp.width < 720
  check(`${lb}：/2 條件展開、四張圖、看數字、XSS`, async () => {
    const p = await stock(pub(2, PRES), {}, vp); await waitIn(p, '#s-charts', /估價/)
    must((await p.$$('#s-charts svg.kc')).length === (mob ? 1 : 4), '圖數：' + (await p.$$('#s-charts svg.kc')).length)
    const y = await p.evaluate(() => ['s-cond', 's-core', 's-charts', 's-th'].map((i) => document.getElementById(i).getBoundingClientRect().top)); must(y.every((v, i) => !i || v > y[i - 1]), '順序：' + y)
    must((await p.$$('#s-cond button.slt')).length === 5 && (await p.$$('#s-cond button.slt.n')).length === 1, '燈號')
    must(!/數據/.test(await text(p, '#s-cond')), '未點選就展開'); await p.click('[data-chpick="1"]')
    must(/價格安全邊際：不成立[^]*margin_of_safety 數據<img[^]*推翻條件：margin_of_safety 推翻/.test(await text(p, '#s-cond')), await text(p, '#s-cond')); await p.click('[data-chpick="1"]'); must(!/推翻條件/.test(await text(p, '#s-cond')), '再點要收起')
    if (mob) { await p.click('[data-chseg="grossMargin"]'); must(await p.isVisible('[data-ch=grossMargin] svg') && !(await p.isVisible('[data-ch=valuation]')), '一次一張') }
    must(/2026Q3 門檻 37.7%/.test(await text(p, '[data-ch=grossMargin]')) && /達到門檻/.test(await text(p, '[data-ch=grossMargin]')), '門檻季別')
    await p.click('[data-chtb="grossMargin"]'); must((await p.$$('[data-ch=grossMargin] tbody tr')).length === 8 && /看圖/.test(await text(p, '[data-ch=grossMargin]')), '看數字')
    must(await p.evaluate(() => !window.__x), 'XSS'); must(await noX(p, '#pg-stock'), '橫向捲動')
    await p.evaluate(() => document.getElementById('s-cond').scrollIntoView()); await p.click('[data-chtb="grossMargin"]'); await shot(p, 'stock-' + vp.width); await p.context().close()
  })
  check(`${lb}：研究報告頁排序、燈號、未上架、暫停更新另列、篩選與搜尋`, async () => {
    const p = await open('#/reports', {}, vp); await waitIn(p, '#ro-list', /聯一光/); await waitIn(p, '#ro-auto', /已暫停/)
    const o = await p.$$eval('[data-ror]', (x) => x.map((e) => e.dataset.ror)); must(o.join() === '2330,4961,3441,8114', '排序：' + o)
    const t = await text(p, '#ro-list'); must(/4 項成立/.test(t) && /1 項待確認/.test(t) && /資料部分缺漏/.test(t) && /PDF 缺漏或內容不符[^]*仍顯示上一版/.test(t) && /其他<b>原因<\/b>/.test(t) && /這一版沒有條件資料/.test(t), t.slice(0, 600))
    must(/共 5 家，暫停更新 1 家，\s*2 家新版未上架/.test(await text(p, '#ro-count')), await text(p, '#ro-count')); await shot(p, 'reports-' + vp.width)
    for (const [f, want] of [['no', '2330'], ['wait', '4961,8114'], ['paused', '9911']]) { await p.selectOption('#ro-f', f); const g = await p.$$eval('[data-ror]', (x) => x.map((e) => e.dataset.ror).join()); must(g === want, f + '：' + g) }
    await p.selectOption('#ro-f', 'all'); await p.fill('#ro-q', '聯一'); must((await p.$$('[data-ror]')).length === 1, '搜尋'); must(await noX(p, '.rowrap'), '橫向捲動'); await p.context().close()
  })
}
check('/1 附掛圖表：照常顯示；沒有附掛：說明看全文或 PDF，原條件燈號不變', async () => {
  let p = await stock(pub(1), { presentation: env(pub(1), 'ATTACHED') }); await waitIn(p, '#s-charts', /估價區間/); must((await p.$$('#s-charts svg')).length === 4, '附掛圖數'); await p.context().close()
  p = await stock(pub(1), { presentation: null }); await waitIn(p, '#s-charts', /沒有圖表資料，請看全文或 PDF/); must(/短期動能/.test(await text(p, '#s-cond')) && !(await p.$('#s-cond button')), '舊條件'); await p.context().close()
})
check('附掛不合格或綁定不符：只停圖表，報告照常', async () => {
  for (const x of [env(pub(1), 'ATTACHED', { pdfSha256: 'c'.repeat(64) }), env(pub(1), 'ATTACHED', {}, { ...PRES, charts: {} })]) { const p = await stock(pub(1), { presentation: x }); await waitIn(p, '#s-charts', /未通過驗證，已停止顯示/); must(/營收成長/.test(await text(p, '#s-core')), '報告不見了'); await p.context().close() }
})
const BAD = {
  未知欄位: (x) => { x.charts.valuation.extra = 1 }, 缺圖表鍵: (x) => { delete x.charts.grossMargin }, 條件順序錯: (x) => { x.overview.conditions.reverse() }, 月份重複: (x) => { x.charts.monthlyRevenue.points[1].month = '2025-12' },
  數字是字串: (x) => { x.charts.quarterlyEps.points[0].value = '4' }, 重點超過1000字: (x) => { x.overview.lead = '字'.repeat(1001) }, 股價日不符: (x) => { x.charts.valuation.reportPriceDate = '2026-12-21' }, 成立卻缺數據: (x) => { x.overview.conditions[0].data = null }, 超過12個月: (x) => { x.charts.monthlyRevenue.points.push({ month: '2026-12', value: 1, yoyPct: 1 }) }, 空序列: (x) => { x.charts.grossMargin.points = [] },
}
for (const k in BAD) check(`/2 不合格整份不顯示、不露出 JSON：${k}`, async () => {
  const x = clone(PRES); BAD[k](x); const p = await stock(pub(2, x)); await waitIn(p, '#s-repmain', /未通過驗證，已停止顯示/); must(!/營收成長|overview|"/.test(await text(p, '#s-repmain')), '仍露出內容'); await p.context().close()
})
check('不認得的新格式（/3）不把 JSON 當文字', async () => { const p = await stock(pub(3, PRES)); await waitIn(p, '#s-repmain', /UNKNOWN_FORMAT/); must(!/"format"/.test(await text(p, '#s-repmain')), 'JSON'); await p.context().close() })
check('缺值：單筆標缺、上下限未提供、整組與整張未提供、待確認、最新毛利率缺不判斷', async () => {
  const x = clone(PRES), c = x.charts; c.valuation.kupei.lower = c.valuation.kupei.upper = null; c.valuation.historicalPe = null; c.monthlyRevenue.points[3].value = null; c.quarterlyEps = null; c.grossMargin.points[7].value = null; Object.assign(x.overview.conditions[3], { met: null, data: null, flip: null })
  const p = await stock(pub(2, x, { evidence_status: 'PARTIAL', partial_reasons: ['KuPei 估價上下限'] })); await waitIn(p, '#s-charts', /估價區間/)
  const v = await text(p, '[data-ch=valuation]') + await p.$eval('[data-ch=valuation] svg', (e) => e.textContent); must(/上下限未提供/.test(v) && /報告未提供/.test(v), v)
  must(/缺/.test(await p.$eval('[data-ch=monthlyRevenue] svg', (e) => e.textContent)), '月營收缺'); must(/報告未提供這項資料/.test(await text(p, '[data-ch=quarterlyEps]')), 'EPS')
  must(/缺資料，無法對照門檻/.test(await text(p, '[data-ch=grossMargin]')) && !/達到|低於/.test(await text(p, '[data-ch=grossMargin]')), '毛利率'); must(/市場預期：待確認/.test(await text(p, '#s-cond')) && (await p.$$('#s-cond button.n')).length === 1, '待確認')
  must(/資料部分缺漏[^]*缺漏：KuPei 估價上下限/.test(await text(p, '#s-core')), 'PARTIAL'); await shot(p, 'stock-missing'); await p.context().close()
})
check('在評分明細載入後切回總覽，圖表有畫出來', async () => {
  const p = await open('#/stock/2330/home', { reports: [rep(3, pub(2, PRES))] }); await p.click('#s-tabs [data-stab="score"]'); await p.waitForTimeout(2500); await p.click('#s-tabs [data-stab="ov"]'); await p.waitForSelector('#s-charts svg.kc', { timeout: 8000 }); await p.context().close()
})
check('圖表卡片與其他卡片對齊；沒有改到股價漲跌幅的樣式', async () => {
  const p = await stock(pub(2, PRES)); await waitIn(p, '#s-charts', /估價/); const x = await p.evaluate(() => ['#s-core', '[data-ch=valuation]'].map((s) => document.querySelector(s).getBoundingClientRect().left)); must(x[0] === x[1], '左緣：' + x)
  must(await p.evaluate(() => { const e = document.createElement('span'); e.className = 'chg'; document.body.appendChild(e); const d = getComputedStyle(e).display; e.remove(); return d !== 'grid' }), 'chg 樣式'); await p.context().close()
})
check('恢復要確認、帶 baseVersion 與登入權杖；暫停不問；取消不送', async () => {
  const p = await open('#/reports'); await waitIn(p, '#ro-auto', /恢復發布/); let ans = false, asked = 0; p.on('dialog', (d) => { asked++; return ans ? d.accept() : d.dismiss() })
  await p.click('[data-roauto]'); must(asked === 1 && p.M.calls.length === 0, '取消仍送出'); ans = true; await p.click('[data-roauto]'); await waitIn(p, '#ro-auto', /暫停發布/)
  must(JSON.stringify(p.M.calls[0]) === JSON.stringify(['PUT', '/api/reports/auto-publish', { enabled: true, baseVersion: 4 }, 'Bearer kps_mock_1']), JSON.stringify(p.M.calls)); await p.click('[data-roauto]'); await waitIn(p, '#ro-auto', /已暫停/); must(asked === 2 && p.M.calls[1][2].enabled === false && p.M.calls[1][2].baseVersion === 5, '暫停'); await p.context().close()
})
check('開關版本衝突：不假裝成功，重讀後顯示新狀態', async () => {
  const p = await open('#/reports', { conflict: true }); p.on('dialog', (d) => d.accept()); await waitIn(p, '#ro-auto', /恢復發布/); await p.click('[data-roauto]'); await waitIn(p, '#toast', /已重新讀取/); await waitIn(p, '#ro-auto', /已暫停/); await p.context().close()
})
const two = () => [rep(3, pub(2, PRES)), rep(2, pub(1, null, { revision: 2 }))]
check('退回上一版：先確認版次，送出 rev 與 expectedCurrent，完成後重讀清單', async () => {
  const p = await open('#/reports', { reports: two() }); let msg = ''; p.on('dialog', (d) => { msg = d.message(); return d.accept() }); await waitIn(p, '#ro-list', /台積電/); await p.click('[data-romenu="2330"]'); await waitIn(p, '.romore', /第 3 版（現行）[^]*退回上一版（第 2 版）/); await shot(p, 'reports-menu')
  const n = p.M.reads; await p.click('[data-roback]'); await waitIn(p, '[data-ror="2330"]', /第 2 版\s*報告日/); must(/從第 3 版退回第 2 版/.test(msg), msg); must(p.M.calls[0][1] === '/api/reports/2330/2026Q3/rollback' && JSON.stringify(p.M.calls[0][2]) === '{"rev":2,"expectedCurrent":3}' && p.M.reads > n, JSON.stringify(p.M.calls)); await p.context().close()
})
check('退回被拒：說明原因，版次不變', async () => {
  const p = await open('#/reports', { reports: two(), rbFail: true }); p.on('dialog', (d) => d.accept()); await waitIn(p, '#ro-list', /台積電/); await p.click('[data-romenu="2330"]'); await p.waitForSelector('[data-roback]'); await p.click('[data-roback]'); await waitIn(p, '#toast', /沒有上一版可退回/); await waitIn(p, '[data-ror="2330"]', /第 3 版/); await p.context().close()
})
check('K4 清單讀取失敗（400／403／404／500）：一律說讀取失敗，不說尚未提供；沒有開關按鈕；重試後恢復', async () => {
  for (const [s, c] of [[400, 'BAD_REQUEST'], [403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [500, 'INTERNAL']]) {
    const p = await open('#/reports', { ov: { status: s, body: { error: { code: c, message: 'x' } } } }); await waitIn(p, '#ro-list', /讀取失敗/); await waitIn(p, '#ro-auto', /狀態無法讀取/)
    must(!/尚未提供|尚未開通|沒有報告/.test(await text(p, '#pg-reports')) && !(await p.$('[data-roauto]')), s + '：' + await text(p, '#pg-reports'))
    p.M.ov = { status: 200, body: { reports: OV() } }; await p.click('[data-roretry]'); await waitIn(p, '#ro-list', /台積電/); await waitIn(p, '#ro-auto', /恢復發布/); await p.context().close()
  }
})
check('清單有格式不符的項目：不顯示但寫明筆數', async () => {
  const x = OV(); x[1].current.conditions.reverse(); const p = await open('#/reports', { ov: { status: 200, body: { reports: x } } }); await waitIn(p, '#ro-count', /1 筆資料格式不符，未顯示/); must(!(await p.$('[data-ror="2330"]')), '仍顯示'); await p.context().close()
})
check('從研究報告進個股頁，返回鍵回到清單；報告設定頁可進清單', async () => {
  const p = await open('#/reports', { reports: two() }); await waitIn(p, '#ro-list', /台積電/); await p.click('[data-ror="2330"] .ronm'); await p.waitForSelector('#pg-stock.on'); await p.click('#s-back'); await p.waitForSelector('#pg-reports.on'); await p.click('#pg-reports [data-go="#/report-settings"]'); await p.click('#pg-report-settings [data-go="#/reports"]'); await p.waitForSelector('#pg-reports.on'); await p.context().close()
})
// ---- Codex 複查 R1～R6（2026-12-27）----
const age = (p) => p.evaluate(() => { const d = Date.now.bind(Date); Date.now = () => d() + 301000 })
const rolled = () => { const o = OV(); o.find((x) => x.code === '2330').current.rev = 2; return { reports: [rep(3, pub(2, PRES)), rep(2, pub(2, PRES, { revision: 2 }))], ov: { status: 200, body: { reports: o } } } }
check('R1 退回後：清單點進個股、直接進入、重新整理都是現行第 2 版；全文同版；第 3 版可明確選看', async () => {
  const p = await open('#/reports', { reports: [rep(3, pub(2, PRES)), rep(2, pub(2, PRES, { revision: 2 }))] }); p.on('dialog', (d) => d.accept())
  await p.goto(BASE + '#/stock/2330/home'); await waitIn(p, '#s-core', /第 3 版/); await p.goto(BASE + '#/reports'); await waitIn(p, '#ro-list', /台積電/)
  await p.click('[data-romenu="2330"]'); await p.waitForSelector('[data-roback]'); await p.click('[data-roback]'); await waitIn(p, '[data-ror="2330"]', /第 2 版\s*報告日/)
  await p.click('[data-ror="2330"] .ronm'); await waitIn(p, '#s-core', /第 2 版/); must(!/歷史版本/.test(await text(p, '#s-core')) && (await p.$$('#s-charts svg.kc')).length === 4, '條件與圖表')
  must(/\/2026Q3\/2$/.test(await p.getAttribute('#s-repacts a', 'href')), '全文連結'); await p.reload(); await waitIn(p, '#s-core', /第 2 版/)
  must(/（現行）/.test(await p.$eval('#s-period option', (e) => e.textContent)), '選單'); await p.selectOption('#s-period', '1'); await waitIn(p, '#s-core', /歷史版本[^]*第 3 版/)
  await p.goto(BASE + '#/report/2330'); await waitIn(p, '#r-body', /2026Q3／第 2 版/); await p.context().close()
})
check('R1／K4 退回後直接開個股是現行版；overview 失敗不影響個股頁；公司清單失敗可重試', async () => {
  let p = await open('#/stock/2330/home', rolled()); await waitIn(p, '#s-core', /第 2 版/); must(!p.M.reads, '個股頁不該讀 overview'); await p.context().close()
  p = await open('#/stock/2330/home', { reports: [rep(3, pub(2, PRES), { current: false }), rep(2, pub(2, PRES, { revision: 2 }), { current: true })], ov: { status: 500, body: {} } }); await waitIn(p, '#s-core', /第 2 版/); must(!/無法確認/.test(await text(p, '#s-report')), '不該警示'); await p.context().close()
})
check('R1 別的裝置發布新版：個股清單快取較舊時自動重讀，不停在舊版', async () => {
  const p = await open('#/stock/2330/home', { reports: [rep(3, pub(2, PRES))] }); await waitIn(p, '#s-core', /第 3 版/)
  p.M.reports.push(rep(4, pub(2, PRES, { revision: 4 }))); p.M.ov.body.reports.find((x) => x.code === '2330').current.rev = 4
  await p.goto(BASE + '#/reports'); await waitIn(p, '[data-ror="2330"]', /第 4 版/); await p.click('[data-ror="2330"] .ronm'); await waitIn(p, '#s-core', /第 4 版/); await p.context().close()
})
check('R2 返回頁面：60 秒內不重讀，過期後清單與開關都更新；重新整理鈕；分頁恢復可見', async () => {
  const p = await open('#/reports'); await waitIn(p, '#ro-auto', /已暫停/); await waitIn(p, '#ro-upd', /^更新 /); must(p.M.reads === 1, '首次讀取 ' + p.M.reads)
  const ch = (t, en) => { p.M.ov.body.reports.find((x) => x.code === '2330').current.lead = t; p.M.ap = { ...p.M.ap, enabled: en, version: p.M.ap.version + 1 } }
  ch('新重點甲', true); await p.goto(BASE + '#/help'); await p.goto(BASE + '#/reports'); await p.waitForTimeout(400); must(p.M.reads === 1, '60 秒內不該重讀：' + p.M.reads)
  await p.goto(BASE + '#/help'); await age(p); await p.goto(BASE + '#/reports'); await waitIn(p, '#ro-list', /新重點甲/); await waitIn(p, '#ro-auto', /開啟/); must(p.M.reads === 2, '過期讀取 ' + p.M.reads)
  ch('新重點乙', false); await p.waitForFunction(() => !document.getElementById('ro-re').disabled); await p.click('#ro-re'); await waitIn(p, '#ro-list', /新重點乙/); await waitIn(p, '#ro-auto', /已暫停/)
  ch('新重點丙', true); await p.waitForFunction(() => !document.getElementById('ro-re').disabled); await age(p); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await waitIn(p, '#ro-list', /新重點丙/); must(p.M.reads === 4, '次數 ' + p.M.reads); await p.context().close()
})
check('R2 更新失敗：保留舊內容並註明不是最新，重試後恢復', async () => {
  const p = await open('#/reports'); await waitIn(p, '#ro-upd', /^更新 /); const ok = p.M.ov; p.M.ov = { status: 500, body: {} }; await p.click('#ro-re'); await waitIn(p, '#ro-upd', /更新失敗，以下不是最新資料/); must(/台積電/.test(await text(p, '#ro-list')), '舊內容不見了')
  p.M.ov = ok; await p.click('#ro-re'); await waitIn(p, '#ro-upd', /^更新 /); await p.context().close()
})
const S1 = pub(1)
check('K1／R3 /1 附掛（ATTACHED）綁定全對：顯示四張圖', async () => { const p = await stock(S1, { presentation: env(S1, 'ATTACHED') }); await waitIn(p, '#s-charts', /估價區間/); must((await p.$$('#s-charts svg.kc')).length === 4, '圖'); await p.context().close() })
const Z = 'c'.repeat(64)
const BADENV = {
  報告版本不符: (x) => { x.binding.reportVersion = 'V9' }, summary雜湊不符: (x) => { x.binding.summarySha256 = Z }, 證據不符: (x) => { x.binding.evidenceSha256 = Z }, PDF不符: (x) => { x.binding.pdfSha256 = Z },
  綁定是null: (x) => { x.binding = null }, 綁定值是null: (x) => { x.binding.summarySha256 = null }, 綁定缺鍵: (x) => { delete x.binding.pdfSha256 }, 綁定多鍵: (x) => { x.binding.u = 1 }, 綁定是陣列: (x) => { x.binding = [] }, 外層多鍵: (x) => { x.u = 1 }, 外層缺鍵: (x) => { delete x.attachedAt }, 來源錯: (x) => { x.source = x.source === 'ATTACHED' ? 'EMBEDDED' : 'ATTACHED' },
}
const stopped = async (p, re) => { await waitIn(p, '#s-charts', re); must(!(await p.$('#s-charts svg')) && /營收成長/.test(await text(p, '#s-core')), '應停圖、留正文'); await p.context().close() }
const S2 = pub(2, PRES)
for (const [v, S, src] of [['/1', S1, 'ATTACHED'], ['/2', S2, 'EMBEDDED']]) for (const k in BADENV) check(`K1／K2 ${v} ${k}：停圖表、正文照常`, async () => { const x = env(S, src); BADENV[k](x); await stopped(await stock(S, { presentation: x }), /PRESENTATION_MISMATCH/) })
check('K1 /1 來源包雜湊、附掛時間格式不對：停圖表', async () => { for (const f of [(x) => { x.binding.sourcePackageSha256 = 'x' }, (x) => { x.binding.sourcePackageSha256 = null }, (x) => { x.attachedAt = null }]) { const x = env(S1, 'ATTACHED'); f(x); await stopped(await stock(S1, { presentation: x }), /PRESENTATION_MISMATCH/) } })
check('K2 /2 外層是 null、圖表或條件和 summary 不同：停圖表', async () => {
  await stopped(await stock(S2, { presentation: null }), /PRESENTATION_MISSING/)
  for (const f of [(x) => { x.charts.valuation.reportPrice = 999 }, (x) => { x.overview.lead = '別的重點' }]) { const x = env(S2, 'EMBEDDED'); f(x); await stopped(await stock(S2, { presentation: x }), /PRESENTATION_MISMATCH/) }
})
check('K2 summary 原字串含縮排、換行與頭尾空白：對原字串算雜湊；拿重組後的 JSON 算就不符', async () => {
  const raw = '\n ' + JSON.stringify(JSON.parse(S2), null, 2) + ' \n'
  const p = await stock(raw, { presentation: env(raw, 'EMBEDDED') }); await waitIn(p, '#s-charts', /估價區間/); must((await p.$$('#s-charts svg.kc')).length === 4, '圖'); await p.context().close()
  await stopped(await stock(raw, { presentation: env(S2, 'EMBEDDED') }), /PRESENTATION_MISMATCH/)
})
const api = (p, u = '/reports/2330') => p.evaluate((x) => window.KupeiAPI.req('GET', x), u)
const list = (reports, ov) => open('#/stock/2330/home', { reports, ...(ov ? { ov } : {}) })
check('K3 明確沒有現行版：可看歷史版本，不說無法確認、不標現行', async () => {
  const p = await list([rep(3, pub(1), { current: false, publishedAt: null })]); await waitIn(p, '#s-core', /歷史版本[^]*營收成長/); const r = (await api(p)).data
  must(r.current === null && r.current_state === 'NONE', r.current_state); const t = await text(p, '#s-report'); must(/目前沒有現行版/.test(t) && !/無法確認/.test(t) && !/現行/.test(await text(p, '#s-period')), t); await p.context().close()
})
const R = (period, rev, o) => ({ ...rep(rev, pub(2, PRES, { revision: rev, report_period: period })), period, ...o })
check('K5 多期：各期依自己的標記，預設最新有現行版的一期；較新的非現行版與草稿不搶', async () => {
  const p = await list([R('2026Q3', 4, { status: 'DRAFT', publishedAt: null, current: false }), R('2026Q3', 3, { current: false }), R('2026Q3', 2, { current: true }), R('2026Q2', 1, { current: true, publishedAt: '2026-12-28T01:00:00Z' })])
  await waitIn(p, '#s-core', /第 2 版/); const o = await p.$$eval('#s-period option', (e) => e.map((x) => x.textContent)); must(/^2026Q3 2.*（現行）/.test(o[0]) && o.filter((x) => /（現行）/.test(x)).length === 2 && /^2026Q3 4/.test(o[3]), o.join('|'))
  await p.selectOption('#s-period', '1'); await waitIn(p, '#s-core', /較早期別[^]*第 1 版/); await p.context().close()
})
for (const [k, a, b2] of [['缺標記', undefined, undefined], ['同期兩個 true', true, true], ['型別錯', 'true', false]]) check(`K5 ${k}：說無法確認，不猜現行版`, async () => {
  const p = await list([rep(3, pub(2, PRES), { current: a }), rep(2, pub(2, PRES, { revision: 2 }), { current: b2 })]); await waitIn(p, '#s-report', /無法確認/); const r = (await api(p)).data
  must(r.current_state === 'UNKNOWN' && r.current === null && !/（現行）/.test(await text(p, '#s-period')), r.current_state)
  p.M.reports[0].current = true; p.M.reports[1].current = false; await p.context().close()
})
check('K5 草稿標 current:true 也算矛盾；較舊一期矛盾不影響最新一期', async () => {
  let p = await list([rep(3, pub(1), { status: 'DRAFT', current: true }), rep(2, pub(1, null, { revision: 2 }), { current: false })]); await waitIn(p, '#s-report', /無法確認/); await p.context().close()
  p = await list([R('2026Q3', 3, { current: true }), R('2026Q2', 2, { current: true }), R('2026Q2', 1, { current: true })]); await waitIn(p, '#s-core', /第 3 版/); must(!/無法確認/.test(await text(p, '#s-report')), '最新一期'); must((await api(p)).data.periods.slice(1).every((x) => x.current === null), '舊期'); await p.context().close()
})
check('K6 發布時間用 publishedAt、產生時間另存；沒有發布時間就寫明；退回不更新發布時間', async () => {
  let p = await list([rep(3, '純文字摘要', { publishedAt: '2026-12-28T01:00:00Z', generatedAt: '2026-12-23T00:10:00Z' })]); await waitIn(p, '#s-report', /發布 12\/28\s09:00/); let x = (await api(p)).data.periods[0]; must(Date.parse(x.published_at) === Date.parse('2026-12-28T01:00:00Z') && Date.parse(x.generated_at) === Date.parse('2026-12-23T00:10:00Z'), JSON.stringify(x))
  await waitIn(p, '#s-repmain', /純文字摘要/); await p.goto(BASE + '#/report/2330'); await waitIn(p, '#r-sub', /產生 12\/23\s08:10｜發布 12\/28\s09:00/); await p.context().close()
  p = await list([rep(3, '純文字摘要', { current: false, publishedAt: null })]); await waitIn(p, '#s-report', /產生 12\/23\s08:10（沒有正式發布時間）/); x = (await api(p)).data.periods[0]; must(x.published_at === null, String(x.published_at)); await p.context().close()
  p = await open('#/stock/2330/home', rolled()); await waitIn(p, '#s-core', /第 2 版/); x = (await api(p)).data.periods; must(x[0].revision === '2' && Date.parse(x[0].published_at) === Date.parse('2026-12-22T01:00:00Z') && x[1].revision === '3', JSON.stringify(x)); await p.context().close()
})
/** 讓報告清單與單篇的回應停住，直到呼叫 go() */
const held = async (hash) => { let go; const M = { reports: [rep(3, pub(2, PRES))], hold: new Promise((r) => { go = r }) }; return [await open(hash, M), go] }
check('單篇還在載入就點「閱讀全文」：完成後全文頁顯示內容，不停在載入中', async () => {
  const p = await open('#/home', { reports: [rep(3, pub(2, PRES))] }); await api(p); let go; p.M.hold = new Promise((r) => { go = r })
  await p.goto(BASE + '#/stock/2330/home'); await p.waitForSelector('#s-repacts a'); await waitIn(p, '#s-repmain', /載入中/); await p.click('#s-repacts a'); await waitIn(p, '#r-body', /載入中/)
  go(); await waitIn(p, '#r-body', /2026Q3／第 3 版/); await p.click('#r-back'); await waitIn(p, '#s-core', /第 3 版/); await p.waitForTimeout(1800); must(p.M.ones === 1, '單篇請求 ' + p.M.ones); await p.context().close()
})
check('清單還在載入就換頁（個股頁→全文頁、全文頁→個股頁）：後到的頁面都會更新', async () => {
  for (const [a, b2, sel, re] of [['#/stock/2330/home', '#/report/2330', '#r-body', /2026Q3／第 3 版/], ['#/report/2330', '#/stock/2330/home', '#s-core', /第 3 版/]]) {
    const [p, go] = await held(a); await p.waitForTimeout(500); await p.goto(BASE + b2); await p.waitForTimeout(300); go(); await waitIn(p, sel, re); await p.context().close()
  }
})
check('載入中換頁後讀取失敗：全文頁顯示錯誤，不停在載入中', async () => {
  const p = await open('#/home', { reports: [rep(3, pub(2, PRES))] }); await api(p); let go; p.M.hold = new Promise((r) => { go = r })
  await p.goto(BASE + '#/stock/2330/home'); await p.waitForSelector('#s-repacts a'); await p.click('#s-repacts a'); await waitIn(p, '#r-body', /載入中/); p.M.reports = []; go(); await p.waitForFunction(() => { const t = document.querySelector('#r-body').innerText; return t && !/載入中/.test(t) }, null, { timeout: 15000 }); await p.context().close()
})
async function rb(M, re) { const p = await open('#/reports', { reports: two(), ...M }); p.on('dialog', (d) => d.accept()); await waitIn(p, '#ro-list', /台積電/); await p.click('[data-romenu="2330"]'); await p.waitForSelector('[data-roback]'); if (M.before) M.before(p.M); const n = p.M.reads; await p.click('[data-roback]'); await waitIn(p, '#toast', re); await p.waitForTimeout(600); must(p.M.calls.length === 1, '重送 ' + p.M.calls.length); must(p.M.reads === n + 1, '重讀 ' + (p.M.reads - n)); return p }
check('退回時現行版剛被換掉（CURRENT_CHANGED）：只重讀、不自動重送', async () => { const p = await rb({ rbRace: 4 }, /狀態已被更新，已重新讀取/); await waitIn(p, '[data-ror="2330"]', /第 4 版/); await p.context().close() })
check('退回目標已是現行版（unchanged）：說沒有變更、只送一次', async () => { const p = await rb({ before: (m) => { m.ov.body.reports.find((x) => x.code === '2330').current.rev = 2 } }, /第 2 版已經是現行版，沒有變更/); await waitIn(p, '[data-ror="2330"]', /第 2 版/); await p.context().close() })
for (const [c, re] of [['NOT_PUBLISHED', /沒有正式發布過/], ['LINEAGE_MISMATCH', /來源或 PDF 重新核對不符/], ['NO_PREVIOUS_VERSION', /沒有上一版可退回/]]) check(`退回被拒 ${c}：可讀說明、版次不變`, async () => { const p = await rb({ rbCode: c }, re); await waitIn(p, '[data-ror="2330"]', /第 3 版/); await p.context().close() })
check('退回回應沒有指明現行版：不當成成功', async () => { const p = await rb({ rbOdd: true }, /退回結果不明/); await p.context().close() })
check('沒有正式發布時間的舊版次：不提供退回', async () => { const p = await open('#/reports', { reports: [rep(3, pub(2, PRES)), rep(2, pub(1, null, { revision: 2 }), { publishedAt: null })] }); await waitIn(p, '#ro-list', /台積電/); await p.click('[data-romenu="2330"]'); await waitIn(p, '.romore', /沒有上一版可退回/); await p.context().close() })
const DEEP = { 根層: (x) => { x.unexpected = 123 }, overview: (x) => { x.overview.u = 1 }, 條件: (x) => { x.overview.conditions[0].u = 1 }, charts: (x) => { x.charts.u = null }, 估價區間: (x) => { x.charts.valuation.kupei.u = 1 }, 序列點: (x) => { x.charts.grossMargin.points[0].u = 1 } }
for (const k in DEEP) check(`R4 /2 未知欄位整份拒絕：${k}`, async () => { const x = clone(PRES); DEEP[k](x); const p = await stock(pub(2, x)); await waitIn(p, '#s-repmain', /未通過驗證，已停止顯示/); must(!/營收成長/.test(await text(p, '#s-repmain')), '仍顯示'); await p.context().close() })
check('R4 /1 根層多一個欄位：舊報告相容，照常顯示', async () => { const p = await stock(pub(1, { extra: 1 })); await waitIn(p, '#s-core', /營收成長/); await p.context().close() })
check('R5 清單追蹤標記版本不符：標無法確認、留在預設清單；同版才算暫停', async () => {
  const o = OV(); o[1].current.tracking = { ...paused, reportVersion: 'OTHER_VERSION' }; o[0].current.tracking = { state: 'PAUSED' }; o[2].current.tracking = { ...paused, state: 'ACTIVE' }
  const p = await open('#/reports', { ov: { status: 200, body: { reports: o } } }); await waitIn(p, '#ro-list', /台積電/)
  for (const c of ['2330', '3441']) must(/追蹤狀態無法確認/.test(await text(p, `[data-ror="${c}"]`)), c); must(!/追蹤狀態|暫停更新/.test(await text(p, '[data-ror="4961"]')), 'ACTIVE'); must(/暫停更新 1 家/.test(await text(p, '#ro-count')) && !(await p.$('[data-ror="9911"]')), '合法暫停'); await p.context().close()
})
check('R6 擴充端點走 starter：登入失效回到登入畫面；寫入被限流不自動重送', async () => {
  let p = await open('#/reports', { ap429: true }); p.on('dialog', (d) => d.accept()); await waitIn(p, '#ro-auto', /恢復發布/); await p.click('[data-roauto]'); await waitIn(p, '#toast', /請求太頻繁/); must(p.M.calls.length === 1, '重送 ' + p.M.calls.length); await p.context().close()
  p = await open('#/home'); p.M.ov = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x' } } }; await p.goto(BASE + '#/reports'); await p.waitForSelector('#kp-gate #acct-user', { timeout: 15000 }); await p.context().close()
})
await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (jobs.length) await jobs.shift()() }))
await b.close()
for (const [s, n, d] of results) console.log(`${s}  ${n}${d ? ' — ' + d : ''}`)
if (errs.length) console.log('頁面錯誤：', errs.slice(0, 5))
const bad = results.filter((r) => r[0] === 'FAIL').length
console.log(`${results.length - bad} / ${results.length} 通過`)
process.exit(bad || errs.length ? 1 : 0)
