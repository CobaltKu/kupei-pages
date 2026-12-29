// C-36 個股頁（2026-12-23 CoKu 核定）：總覽＋評分明細兩個分頁。
// 驗證：分頁切換與大項格跳轉、各區塊順序、條件燈號（不列依據）、核心觀點 60 字前段與展開、論點／風險、V2 小結、版次切換、報告讀取失敗與未通過驗證、
// 新聞捲到才查與基本新聞／主題詞切換、問題草稿保留、回到同一家公司保留分頁、XSS、手機 390 不橫向捲動。
// 後端全部用假的回應；跑法同 e2e_pages_report_tracking.mjs。
import { chromium } from 'playwright'
import { routeBackend, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }

const LONG = '營收連兩季成長，毛利率同步改善，現金流也足以支應資本支出，這一段是完整的第一句。第二句放在展開後才看得到的補充說明。若毛利率連兩季下滑則改判不成立。'
const V3 = {
  short_term_check: `核心觀點\n• 現況：${LONG}\n• 利弊：優點是成長<img src=x onerror="window.__x=1">。\n• 觀察：留意匯率。\n營運動能：成立｜依據甲｜單季營收年減一成；毛利率跌破三成\n評價位置：不成立｜依據乙｜股價回到中心以下\n空方論點：成立｜依據丙｜庫存續增\n資料時效：待更新｜依據丁｜`,
  thesis_counter: 'T1 產品組合改善｜成立｜甲\nT2 海外擴產｜不成立｜乙\nT1：產品組合改善\n判定理由：毛利率連三季上升。\nT2：海外擴產\n判定理由：折舊尚未反映。',
}
const V2 = { short_term_check: '小結：三項條件成立一項。\n營運動能：成立｜依據甲｜毛利率跌破三成', thesis_counter: 'T1 產品組合改善｜成立｜甲\nT1：產品組合改善\n判定理由：毛利率上升。' }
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
const env = (m = {}, TEXT = V3) => JSON.stringify({ format: 'kupei-report-publication/1', publication: meta(m), sections: SECTIONS.map(([id, title]) => ({ id, title, text: TEXT[id] || `${title}內文` })) })
const track = (o = {}, d = {}) => ({
  state: 'PAUSED', reportVersion: 'V2.4',
  display: { evidenceDate: '2026-12-05', priceDate: '2026-12-04', financialPeriod: '2026Q3', scorePeriod: '2026Q3', valuationDate: '2026-12-05', ...d },
  updatedAt: '2026-12-14T01:00:00Z', ...o,
})

const M = { reports: [], news: [], items: [] }
const put = (rev, summary, tracking, extra = {}) => {
  M.reports = M.reports.filter((r) => r.rev !== rev)
  const r = { period: '2026Q3', rev, status: 'PUBLISHED', title: '2330 台積電 2026Q3 正式報告', generatedAt: '2026-12-05T00:10:00Z', publishedAt: '2026-12-05T01:00:00Z', url: null, files: [], summary, ...extra }
  if (tracking !== undefined) r.tracking = tracking
  M.reports.push(r)
}
async function mock(route) {
  const r = route.request(), url = new URL(r.url()), path = url.pathname
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  const json = (status, body) => route.fulfill({ status, headers: CORS, body: JSON.stringify(body) })
  if (path === '/api/news') return (M.news.push(Object.fromEntries(url.searchParams)), json(200, { items: M.items, fetchedAt: new Date().toISOString(), source: 'news-aggregate', ...(url.searchParams.get('kind') ? { kind: 'stock' } : {}) }))
  if (/\/inputs$/.test(path)) return json(200, { inputs: [] })
  if (/\/requests$/.test(path)) return json(200, { requests: [] })
  const m = path.match(/^\/api\/reports\/(\d{4})\/([^/]+)\/(\d+)$/)
  if (m) { const x = M.reports.find((q) => q.period === m[2] && String(q.rev) === m[3]); return x ? json(200, x) : json(404, { error: { code: 'NOT_FOUND', message: 'nf' } }) }
  if (/^\/api\/reports\/\d{4}$/.test(path)) return json(200, { reports: M.reports.map(({ summary, lineage, ...x }) => ({ ...x, current: x.rev === Math.max(...M.reports.map((q) => q.rev)) })) })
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

const N = (i, title) => ({ title, url: 'https://news.example.com/' + i, source: '經濟日報', media: '經濟日報', via: 'google', publishedAt: new Date(Date.now() - i * 36e5).toISOString(), summary: '', matchedKeywords: [] })
const NEWS5 = [1, 2, 3, 4, 5].map((i) => N(i, `台積電新聞第 ${i} 則`))
const reset = () => { M.reports = []; M.news = []; M.items = NEWS5 }
const top = (p, sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top + document.getElementById('pg-stock').scrollTop), sel)
for (const [label, vp] of [['桌機', { width: 1280, height: 900 }], ['手機 390', { width: 390, height: 844 }]]) {
  await check(`${label}：總覽各區塊順序、燈號、核心觀點、論點與風險`, async () => {
    reset(); put(3, env()); const p = await open('#/stock/2330/home', vp); await waitIn(p, '#s-repmain', /核心觀點/)
    must(await p.isVisible('#s-ov') && !(await p.isVisible('#s-tv')), '預設要在總覽')
    const y = []; for (const s of ['#s-valcard', '#s-cond', '#s-core', '#s-th', '#s-news']) y.push(await top(p, s))
    must(y.every((v, i) => !i || v > y[i - 1]), '順序：' + y); const rp = await top(p, '#s-repcard'); must(vp.width > 720 ? rp === y[4] : rp > y[4], '研究報告位置：' + rp)
    const lt = await p.$$eval('#s-cond .slt', (x) => x.map((e) => e.className + '|' + e.innerText.trim())); must(lt.length === 4 && /slt y/.test(lt[0]) && /slt n/.test(lt[1]) && /slt m.*待更新/s.test(lt[3]), '燈號：' + JSON.stringify(lt))
    must(!/依據/.test(await text(p, '#s-cond')) && /空方未達翻轉門檻/.test(await text(p, '#s-cond')), '條件不列內文')
    const c0 = await text(p, '#s-core'); must(!c0.includes('若毛利率連兩季下滑') && c0.includes('展開查看翻轉門檻'), '前段：' + c0.slice(0, 200))
    await p.click('#s-core .smore'); must((await text(p, '#s-core')).includes('若毛利率連兩季下滑則改判不成立。'), '展開後要有全文')
    const th = await text(p, '#s-th'); must(/T1～T2/.test(th) && /毛利率連三季上升/.test(th) && /折舊尚未反映/.test(th), '論點：' + th)
    const rk = await text(p, '#s-risk'); must(/單季營收年減一成/.test(rk) && !/資料時效/.test(rk), '風險：' + rk)
    must(await p.evaluate(() => !window.__x && !document.querySelector('#s-repmain img')), 'XSS')
    must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('pg-stock').scrollWidth <= document.getElementById('pg-stock').clientWidth), '橫向捲動')
    const mv = await p.evaluate(() => { const m = document.querySelector('main'); document.getElementById('s-news').scrollIntoView(); document.getElementById('s-repcard').scrollIntoView({ block: 'center' }); return [m.scrollTop, m.scrollHeight - m.clientHeight] })
    must(mv[0] === 0 && mv[1] === 0, '外層 main 不該能被捲動（下方會留白捲不回來）：' + mv)
    await p.context().close()
  })
  await check(`${label}：點大項格切到評分明細並展開；去看全文再回來保留分頁`, async () => {
    reset(); put(3, env()); const p = await open('#/stock/2330/home', vp); await p.waitForSelector('#s-maj [data-smaj]'); must((await p.$$('#s-maj [data-smaj]')).length === 12, '大項格數')
    await p.click('#s-maj [data-smaj]:nth-child(5)'); const id = await p.getAttribute('#s-maj [data-smaj]:nth-child(5)', 'data-smaj')
    must(await p.isVisible('#s-tv') && !(await p.isVisible('#s-ov')) && await p.$eval('#st-' + id, (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), '大項列不在畫面內')
    must((await p.$$('#s-tree tr.lv2')).length > 0, '沒有展開')
    await p.goto(BASE + '#/report/2330/2026Q3/3'); await waitIn(p, '#r-body', /報告資訊/); await p.goBack(); await p.waitForSelector('#s-tv', { state: 'visible' })
    must((await p.$$('#s-tree tr.lv2')).length > 0, '回來後展開狀態不見了'); await p.goto(BASE + '#/'); await p.goto(BASE + '#/stock/2330/home'); await p.waitForSelector('#s-ov', { state: 'visible' }); await p.context().close()
  })
  await check(`${label}：新聞捲到才查；先列 3 則再展開；清空主題詞改基本新聞`, async () => {
    // 假報告很短，桌機用矮視窗，確保新聞區一開始不在畫面內
    reset(); put(3, env()); const p = await open('#/stock/2330/home', { ...vp, height: 600 }); await waitIn(p, '#s-repmain', /核心觀點/); await p.waitForTimeout(2500)
    const y0 = await top(p, '#s-news'); must(y0 > 600, '新聞區一開始就在畫面內：' + y0)
    must(M.news.length === 0, '沒捲到就查了：' + M.news.length); await p.evaluate(() => document.getElementById('s-news').scrollIntoView())
    await waitIn(p, '#s-news', /第 3 則/); must(M.news.length === 1 && M.news[0].kind === 'stock' && !/第 4 則/.test(await text(p, '#s-news')), JSON.stringify(M.news))
    await p.click('#s-news [data-snmore]'); must(/第 5 則/.test(await text(p, '#s-news')), '展開後要有第 5 則')
    await p.click('#s-news [data-nstopic]'); await p.click('[data-nsclear]'); await p.keyboard.press('Escape')
    if (await p.$('#ns-dlg')) await p.click('#ns-dlg [data-close]')
    await waitIn(p, '#s-news', /基本新聞[^]*第 1 則/); must(M.news.length === 2 && !M.news[1].kind && M.news[1].q === '台積電,2330', JSON.stringify(M.news)); await p.context().close()
  })
}
await check('問題：草稿在重畫後保留，儲存後顯示在估價下方、報告之前；刪光後收起', async () => {
  reset(); put(3, env()); const p = await open('#/stock/2330/home'); await waitIn(p, '#s-repmain', /核心觀點/); await p.click('#s-qadd'); await p.fill('#q-text', '新廠何時投產？')
  await p.click('#s-tabs [data-stab="score"]'); await p.click('#s-tabs [data-stab="ov"]'); must((await p.inputValue('#q-text')) === '新廠何時投產？', '草稿不見了')
  await p.click('[data-qsave]'); await waitIn(p, '#q-body', /新廠何時投產/); must(await top(p, '#s-valcard') < await top(p, '#s-qcard') && await top(p, '#s-qcard') < await top(p, '#s-cond'), '位置')
  await p.click('#q-body [data-qdel]'); await p.waitForFunction(() => document.getElementById('s-qcard').hidden && !document.getElementById('s-qadd').hidden); await p.context().close()
})
await check('版次切換：上方內容同步、標「歷史版本」；V2 用小結', async () => {
  reset(); put(2, env({ revision: 2 }, V2)); put(3, env()); const p = await open('#/stock/2330/home'); await waitIn(p, '#s-repmain', /核心觀點|V2 小結/)
  const o = await p.$$eval('#s-period option', (x) => x.map((e) => e.textContent)); must(o.length === 2, JSON.stringify(o))
  await p.selectOption('#s-period', '1'); await waitIn(p, '#s-repmain', /歷史版本/); await p.context().close()
  reset(); put(2, env({ revision: 2 }, V2)); const q = await open('#/stock/2330/home'); await waitIn(q, '#s-repmain', /V2 小結[^]*三項條件成立一項/); await q.context().close()
})
await check('沒有報告、發布資料未通過驗證、段落認不出來：各有說明，不留空白', async () => {
  reset(); let p = await open('#/stock/2330/home'); await waitIn(p, '#s-report', /尚無已發布報告/); must((await text(p, '#s-repmain')) === '', '沒有報告時不該有內容'); await p.context().close()
  reset(); put(3, env({ stock_id: '9999' })); p = await open('#/stock/2330/home'); await waitIn(p, '#s-repmain', /未通過驗證，已停止顯示/); must(!/現況/.test(await text(p, '#s-repmain')), '不合格仍顯示內容'); await p.context().close()
  reset(); put(3, env({}, {})); p = await open('#/stock/2330/home'); await waitIn(p, '#s-repmain', /無法可靠分段/); await p.context().close()
})
await b.close()
let bad = 0
for (const [s, n, d] of results) { console.log(`${s}  ${n}${d ? ' — ' + d : ''}`); if (s === 'FAIL') bad++ }
if (errs.length) { console.log('頁面錯誤：', errs.slice(0, 5)); bad++ }
console.log(`${results.length - bad} / ${results.length} 通過`)
process.exit(bad ? 1 : 0)
