// C-29（2026-12-14）報告追蹤狀態前端：REPORT-04 的 revision tracking（列表與單篇都有 tracking；舊版次是 null）。
// 驗證：PAUSED 標「暫停更新」並列出原報告的資料基準；原章節、簽章、PDF 下載與 PARTIAL 警示照常並存；
// null 不當 ACTIVE（不顯示任何追蹤狀態）；ACTIVE 不加標記；格式不符或和發布 metadata 不一致時顯示「追蹤狀態無法確認」且不刪原內容；XSS；手機寬度。
// 後端 /api/reports/* 與 /api/news 全部用假的回應；評分與行情用 fixture。不建立真實帳號。
// 跑法同 e2e_pages_pdf_publication.mjs：BASE=http://127.0.0.1:5173/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node tests/e2e_pages_report_tracking.mjs
import { chromium } from 'playwright'
import { routeBackend, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }

const SECTIONS = [
  ['short_term_check', '短期投資條件檢核'], ['valuation', '中心價位與本益比預估'], ['growth_driver', '主力成長動能'],
  ['thesis_counter', '論點與反證'], ['limits', '資料限制與待確認事項'], ['report_info', '報告資訊與最新簽章'],
]
const sign = (role, signer) => ({ role, signer, signed_at: '2026-12-05 08:30', report_version: 'V2.4', evidence: '2026-12-05／abc123def456', result: 'PASS' })
const meta = (o = {}) => ({
  stock_id: '2330', company_name: '台積電', report_period: '2026Q3', revision: 3, report_version: 'V2.4', generated_at: '2026-12-05T00:10:00Z',
  financial_period: '2026Q3', score_period: '2026Q3', valuation_date: '2026-12-05', price_date: '2026-12-04', evidence_date: '2026-12-05',
  evidence_sha256: 'a'.repeat(64), evidence_status: 'OK', partial_reasons: [], pdf_sha256: 'b'.repeat(64), pipeline_version: 'REPORT_PIPE_V2',
  malware_scan_status: 'PASSED', claude_signoff: sign('報告產生', 'Claude'), codex_signoff: sign('數字複查', 'Codex'), publication_status: 'PUBLISHED', ...o,
})
const env = (m = {}) => JSON.stringify({ format: 'kupei-report-publication/1', publication: meta(m), sections: SECTIONS.map(([id, title]) => ({ id, title, text: `${title}內文` })) })
const track = (o = {}, d = {}) => ({
  state: 'PAUSED', reportVersion: 'V2.4',
  display: { evidenceDate: '2026-12-05', priceDate: '2026-12-04', financialPeriod: '2026Q3', scorePeriod: '2026Q3', valuationDate: '2026-12-05', ...d },
  updatedAt: '2026-12-14T01:00:00Z', ...o,
})

const M = { reports: [] }
const put = (rev, summary, tracking, extra = {}) => {
  M.reports = M.reports.filter((r) => r.rev !== rev)
  const r = { period: '2026Q3', rev, status: 'PUBLISHED', title: '2330 台積電 2026Q3 正式報告', generatedAt: '2026-12-05T00:10:00Z', url: null, files: [], summary, ...extra }
  if (tracking !== undefined) r.tracking = tracking
  M.reports.push(r)
}
async function mock(route) {
  const r = route.request(), url = new URL(r.url()), path = url.pathname
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  const json = (status, body) => route.fulfill({ status, headers: CORS, body: JSON.stringify(body) })
  if (path === '/api/news') return json(200, { items: [], fetchedAt: new Date().toISOString(), source: 'news-aggregate', kind: 'stock' })
  if (/\/inputs$/.test(path)) return json(200, { inputs: [] })
  if (/\/requests$/.test(path)) return json(200, { requests: [] })
  const m = path.match(/^\/api\/reports\/(\d{4})\/([^/]+)\/(\d+)$/)
  if (m) { const x = M.reports.find((q) => q.period === m[2] && String(q.rev) === m[3]); return x ? json(200, x) : json(404, { error: { code: 'NOT_FOUND', message: 'nf' } }) }
  if (/^\/api\/reports\/\d{4}$/.test(path)) return json(200, { reports: M.reports.map(({ summary, lineage, ...x }) => x) })
  return json(404, { error: { code: 'NOT_FOUND', message: 'nf' } })
}
const SEED = {
  kupei3_watch: JSON.stringify({ groups: [{ id: 1, name: '自選1', ids: ['2330'] }], cur: 1 }),
  kupei3_news: JSON.stringify({ groups: [{ id: 1, kw: ['半導體', 'AI'], ex: [] }], stock: { 2330: { kw: ['法說會'], ex: [] } } }),
}
async function open(hash, vp = { width: 1280, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp })
  const seed = { 'kupei:session': JSON.stringify({ token: 'kps_mock_1', username: 't-user', expiresAt: new Date(Date.now() + 864e5).toISOString() }), ...SEED }
  await ctx.addInitScript((data) => { if (!sessionStorage.getItem('seeded')) { for (const k in data) localStorage.setItem(k, data[k]); sessionStorage.setItem('seeded', '1') } }, seed)
  await routeBackend(ctx)
  await ctx.route(/\/api\/(market\/intraday|news|reports)/, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (path === '/api/market/intraday') return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} }) })
    return mock(route)
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelector('.page.on'), null, { timeout: 40000 })
  return p
}
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.innerText || '', sel)
const waitIn = (p, sel, re) => p.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.innerText || ''), [sel, re.source], { timeout: 15000 })
const sub = (p) => p.evaluate(() => document.getElementById('r-sub').textContent)
const LINEAGE = { pdf: { downloadable: true, sha256: 'b'.repeat(64), name: '2330_台積電_分析報告.pdf' }, news: null }

await check('PAUSED：詳情頁標「暫停更新」、列出原報告資料基準，章節、簽章、PDF 下載照常', async () => {
  M.reports = []; put(3, env(), track(), { lineage: LINEAGE })
  const p = await open('#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /報告資訊與最新簽章/)
  const t = await text(p, '#r-body')
  must(/暫停更新/.test(t) && /停止追蹤，未反映後續資料/.test(t), '缺暫停說明：' + t.slice(0, 300))
  must(/依各區塊標示的日期判讀/.test(t) && !/是最新資料/.test(t), '不得宣稱其他區塊一概是最新資料：' + t.slice(0, 300))
  for (const v of ['V2.4', '2026Q3', '2026-12-04', '2026-12-05', '證據包產生日，不是行情基準日或發布日']) must(t.includes(v), '缺資料基準：' + v)
  must(/短期投資條件檢核內文/.test(t) && /數字複查/.test(t) && /Codex/.test(t), '原章節或簽章不見了')
  must(/暫停更新/.test(await sub(p)), '副標應標暫停更新')
  must(await p.evaluate(() => [...document.querySelectorAll('#r-body button')].some((x) => x.textContent === '下載 PDF')), '暫停版次仍應可下載 PDF')
  must(!/追蹤狀態無法確認/.test(t), '合格資料不該顯示無法確認')
  await p.context().close()
})
await check('PAUSED＋PARTIAL 並存：兩個警示都顯示，副標兩者都標', async () => {
  M.reports = []; put(4, env({ revision: 4, evidence_status: 'PARTIAL', partial_reasons: ['估價無上下緣'] }), track())
  const p = await open('#/report/2330/2026Q3/4'); await waitIn(p, '#r-body', /資料不完整/)
  const t = await text(p, '#r-body'), s = await sub(p)
  must(/暫停更新/.test(t) && /資料不完整（PARTIAL）/.test(t) && /估價無上下緣/.test(t), '兩個警示應並存：' + t.slice(0, 400))
  must(/暫停更新/.test(s) && /PARTIAL/.test(s), '副標：' + s)
  await p.context().close()
})
await check('tracking 為 null 或沒有欄位：不顯示任何追蹤狀態（不當 ACTIVE、也不當暫停）', async () => {
  M.reports = []; put(3, env(), null); put(5, env({ revision: 5 }))
  const p = await open('#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /報告資訊與最新簽章/)
  must(!/暫停更新|追蹤狀態|持續追蹤/.test((await text(p, '#r-body')) + (await sub(p))), 'null 不該出現追蹤字樣')
  await p.goto(BASE + '#/report/2330/2026Q3/5'); await waitIn(p, '#r-sub', /第 5 版/)
  must(!/暫停更新|追蹤狀態/.test((await text(p, '#r-body')) + (await sub(p))), '缺欄位不該出現追蹤字樣')
  await p.context().close()
})
await check('ACTIVE：不加任何標記', async () => {
  M.reports = []; put(3, env(), track({ state: 'ACTIVE' }))
  const p = await open('#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /報告資訊與最新簽章/)
  must(!/暫停更新|追蹤狀態/.test((await text(p, '#r-body')) + (await sub(p))), 'ACTIVE 不該有標記')
  await p.context().close()
})
const BAD = [
  ['state 不認得', track({ state: 'STOPPED' })],
  ['日期格式錯', track({}, { priceDate: '12/04' })],
  ['缺 display', track({ display: null })],
  ['reportVersion 空白', track({ reportVersion: ' ' })],
  ['版本和發布 metadata 不一致', track({ reportVersion: 'V2.3' })],
  ['價格日和發布 metadata 不一致', track({}, { priceDate: '2026-12-11' })],
]
for (const [label, t] of BAD) {
  await check(`無法確認：${label} → 顯示「追蹤狀態無法確認」，不猜日期、原內容照常`, async () => {
    M.reports = []; put(3, env(), t)
    const p = await open('#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /報告資訊與最新簽章/)
    const x = await text(p, '#r-body')
    must(/追蹤狀態無法確認/.test(x), '應顯示無法確認：' + x.slice(0, 200))
    must(!/暫停更新/.test(x), '不該聲稱暫停')
    must(/短期投資條件檢核內文/.test(x), '原內容應照常顯示')
    await p.context().close()
  })
}
await check('個股頁：期別選單標「（暫停更新）」，報告卡片顯示精簡暫停說明與原資料日期', async () => {
  M.reports = []; put(3, env(), track())
  const p = await open('#/stock/2330/home'); await waitIn(p, '#s-report', /暫停更新/)
  const t = await text(p, '#s-report')
  must(/停止追蹤，未反映後續資料/.test(t) && t.includes('V2.4') && t.includes('2026-12-04'), '卡片：' + t.slice(0, 300))
  must(/（暫停更新）/.test(await p.evaluate(() => document.getElementById('s-period').innerText)), '期別選單應標暫停更新')
  must(/閱讀全文/.test(t), '仍可閱讀全文')
  await p.context().close()
})
await check('XSS：reportVersion 與期間文字全部跳脫', async () => {
  M.reports = []; const evil = '<img src=x onerror="window.__x=1">'
  put(3, env({ report_version: evil, financial_period: evil, claude_signoff: { ...sign('報告產生', 'Claude'), report_version: evil }, codex_signoff: { ...sign('數字複查', 'Codex'), report_version: evil } }), track({ reportVersion: evil }, { financialPeriod: evil }))
  const p = await open('#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /暫停更新/)
  const r = await p.evaluate(() => ({ img: !!document.querySelector('#r-body img'), x: window.__x }))
  must(!r.img && !r.x, JSON.stringify(r)); must((await text(p, '#r-body')).includes('<img src=x'), '應以文字顯示')
  await p.context().close()
})
await check('手機寬度：暫停說明與資料基準表不橫向捲動', async () => {
  M.reports = []; put(4, env({ revision: 4, evidence_status: 'PARTIAL', partial_reasons: ['估價無上下緣'] }), track())
  const p = await open('#/report/2330/2026Q3/4', { width: 390, height: 844 }); await waitIn(p, '#r-body', /暫停更新/)
  must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '橫向溢出'); await p.context().close()
})

await b.close()
let bad = 0
for (const [s, n, d] of results) { console.log(`${s}  ${n}${d ? ' — ' + d : ''}`); if (s === 'FAIL') bad++ }
if (errs.length) { console.log('頁面錯誤：', errs.slice(0, 5)); bad++ }
console.log(`${results.length - bad} / ${results.length} 通過`)
process.exit(bad ? 1 : 0)
