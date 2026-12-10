// C-10（REPORT-01，2026-10-30 後端上線）：報告設定的前端串接。
// 產生報告帶設定快照（keywords、includeNews、focusMajors、comparePrevious、inputIds）；勾選參考檔；
// 2026-12-10 CoKu 核定移除報告排程，只保留手動產生：畫面不得有排程區塊或呼叫排程 API；請求清單仍顯示版次與觸發方式（舊排程請求可追溯）；關鍵字不足 2 個不能產生；報告內容仍是安全純文字。
// 後端 /api/reports/* 全用假的回應，評分與行情用 fixture；不建立帳號。測試檔要和 _kupei_test.mjs 放同一個資料夾執行。
// BASE=http://127.0.0.1:5173/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node e2e_pages_report_settings.mjs
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }

const M = { posts: [], schedGets: 0, schedPosts: [], schedDeletes: [], schedules: [], requests: [], inputs: [], schedStatus: 0, schedError: '', reqStatus: 0, reqError: '' }
let nextId = 100
async function mockReports(route) {
  const r = route.request(), u = new URL(r.url()), path = u.pathname, m = r.method()
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  const json = (status, body) => route.fulfill({ status, headers: CORS, body: JSON.stringify(body) })
  const err = (status, code) => json(status, { error: { code, message: 'x', details: null } })
  if (path === '/api/reports/schedules') {
    if (m === 'GET') { M.schedGets++; return json(200, { schedules: M.schedules }) }
    const body = JSON.parse(r.postData() || '{}'); M.schedPosts.push(body)
    if (M.schedStatus) return err(M.schedStatus, M.schedError)
    const s = { id: ++nextId, code: body.code, period: body.period, frequency: body.frequency, time: body.time, weekday: body.weekday ?? null, date: body.date ?? null,
      settings: body.settings ? { includeNews: true, comparePrevious: true, focusMajors: [], inputIds: [], ...body.settings } : null, nextDueAt: '2026-11-03T01:00:00Z', lastDueAt: null, lastRequestId: null, createdAt: '2026-11-01T00:00:00Z' }
    M.schedules.unshift(s); return json(201, s)
  }
  let mm = path.match(/^\/api\/reports\/schedules\/(\d+)$/)
  if (mm && m === 'DELETE') { M.schedDeletes.push(Number(mm[1])); M.schedules = M.schedules.filter((s) => s.id !== Number(mm[1])); return json(200, { status: 'ok' }) }
  mm = path.match(/^\/api\/reports\/(\d{4})\/requests$/)
  if (mm && m === 'POST') {
    const body = JSON.parse(r.postData() || '{}'); M.posts.push(body)
    if (M.reqStatus) return err(M.reqStatus, M.reqError)
    return json(202, { id: ++nextId, status: 'QUEUED', createdAt: '2026-11-01T00:00:00Z', rev: 4, settings: body.settings ? { includeNews: true, comparePrevious: true, focusMajors: [], inputIds: [], ...body.settings } : null, run: 'run1' })
  }
  if (mm && m === 'GET') return json(200, { requests: M.requests })
  if (/\/inputs$/.test(path) && m === 'GET') return json(200, { inputs: M.inputs })
  if (/^\/api\/reports\/\d{4}$/.test(path)) return json(200, { reports: [] })
  return err(404, 'NOT_FOUND')
}
const FILES = [
  { id: 'f1', code: '2330', name: '法說會簡報.pdf', mime: 'application/pdf', bytes: 2048, sha256: 'a'.repeat(64), createdAt: '2026-10-30T01:00:00Z', createdBy: 'u:1', locked: false },
  { id: 'f2', code: '2330', name: '財報附註.csv', mime: 'text/csv', bytes: 1024, sha256: 'b'.repeat(64), createdAt: '2026-10-30T02:00:00Z', createdBy: 'u:1', locked: false },
]
async function open(vp = { width: 1280, height: 900 }, rs = {}) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx); await seedSession(ctx)
  await ctx.addInitScript((data) => { if (!sessionStorage.getItem('seeded')) { for (const k in data) localStorage.setItem(k, data[k]); sessionStorage.setItem('seeded', '1') } }, {
    kupei3_watch: JSON.stringify({ groups: [{ id: 1, name: '自選1', ids: ['2330'] }], cur: 1 }),
    kupei3_report: JSON.stringify(rs),
  })
  await ctx.route(/\/api\/(reports|news|market\/intraday|store)/, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (path.startsWith('/api/reports')) return mockReports(route)
    if (path.startsWith('/api/store')) return route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'nf' } }) })
    if (path === '/api/market/intraday') return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} }) })
    return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ items: [], fetchedAt: new Date().toISOString(), source: 'google-news-rss' }) })
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  p.on('dialog', (d) => d.accept())
  await p.goto(BASE + '#/report-settings')
  await p.waitForSelector('#rs-panel [data-repgen]', { timeout: 40000 }); await p.waitForTimeout(1200)
  return p
}
const reset = (o = {}) => { M.posts.length = 0; M.schedGets = 0; M.schedPosts.length = 0; M.schedDeletes.length = 0; M.schedules = []; M.requests = []; M.inputs = FILES; M.schedStatus = 0; M.schedError = ''; M.reqStatus = 0; M.reqError = ''; Object.assign(M, o) }
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.innerText || '', sel)
const toast = (p) => p.innerText('#toast-msg').catch(() => '')

for (const [label, vp] of [['桌機', { width: 1280, height: 900 }], ['手機（iPhone 14）', { width: 390, height: 844 }]]) {
  await check(`${label}：產生報告送出設定快照（關鍵字、納入新聞、比較、重點大項、勾選的參考檔）`, async () => {
    reset(); const p = await open(vp, { 2330: { kw: ['台積電', '2330', '法說會'], time: '', news: false, focus: [], cmp: false, inputs: [] } })
    await p.check('[data-pinsel="f1"]'); await p.waitForTimeout(200)
    await p.click('[data-repgen]'); await p.waitForTimeout(800)
    must(M.posts.length === 1, 'POST 次數 ' + M.posts.length)
    const st = M.posts[0].settings; must(st && st.keywords.join() === '台積電,2330,法說會' && st.includeNews === false && st.comparePrevious === false && st.inputIds.join() === 'f1', '設定：' + JSON.stringify(M.posts[0]))
    await p.context().close()
  })
  await check(`${label}：重點大項勾選會帶入 focusMajors；取消參考檔勾選後不再帶入`, async () => {
    reset(); const p = await open(vp, { 2330: { kw: ['台積電', '2330'], time: '', news: true, focus: [], cmp: true, inputs: ['f1', 'f2'] } })
    await p.check('[data-focus]'); await p.uncheck('[data-pinsel="f1"]'); await p.waitForTimeout(200)
    await p.click('[data-repgen]'); await p.waitForTimeout(800)
    const st = M.posts[0].settings; must(st.focusMajors.length === 1 && st.inputIds.join() === 'f2' && st.includeNews === true && st.comparePrevious === true, '設定：' + JSON.stringify(st)); await p.context().close()
  })
  await check(`${label}：關鍵字不足 2 個 → 產生報告不能送，畫面提示`, async () => {
    reset(); const p = await open(vp, { 2330: { kw: ['法說會'], time: '', news: true, focus: [], cmp: true, inputs: [] } })
    must(await p.isDisabled('[data-repgen]'), '產生報告按鈕應停用')
    must(/至少要 2 個/.test(await text(p, '#rs-panel')), '提示：' + (await text(p, '#rs-panel')).slice(0, 200))
    must(!/建立排程/.test(await text(p, '#rs-panel')), '提示不該再提排程'); await p.context().close()
  })
  await check(`${label}：請求 400 顯示可讀訊息`, async () => {
    reset({ reqStatus: 400, reqError: 'BAD_REQUEST' }); const p = await open(vp, { 2330: { kw: ['台積電', '2330'], time: '', news: true, focus: [], cmp: true, inputs: [] } })
    await p.click('[data-repgen]'); await p.waitForTimeout(800); must(/報告設定不合法/.test(await toast(p)), '請求 400：' + await toast(p)); await p.context().close()
  })
  await check(`${label}：報告排程已移除（2026-12-10 CoKu）：無排程區塊、不讀排程 API、左側清單顯示分析期別`, async () => {
    reset(); let schedCalls = 0; const p = await open(vp, { 2330: { kw: ['台積電', '2330'], time: '', news: true, focus: [], cmp: true, inputs: [] } })
    p.on('request', (r) => { if (/\/api\/reports\/schedules/.test(r.url())) schedCalls++ })
    await p.click('[data-rspick="2330"]'); await p.waitForTimeout(600)
    must(!(await p.$('#rs-sched')) && !(await p.$('[data-schadd]')), '不該有排程區塊')
    const t = await text(p, '#pg-report-settings'); must(!/排程/.test(t), '畫面不該出現「排程」：' + (t.match(/.{0,30}排程.{0,30}/) || [''])[0])
    must(/\d{4}Q[1-4]/.test(await text(p, '#rs-list')), '左側應顯示分析期別：' + (await text(p, '#rs-list')).slice(0, 80))
    must(schedCalls === 0 && M.schedGets === 0 && M.schedPosts.length === 0 && M.schedDeletes.length === 0, '不該呼叫排程 API（含初次載入）：' + JSON.stringify({ reads: M.schedGets, later: schedCalls })); await p.context().close()
  })
  await check(`${label}：請求清單顯示版次、手動／排程（舊紀錄）與關鍵字數`, async () => {
    reset({ requests: [
      { id: 7, period: '2026Q2', trigger: 'SCHEDULED', status: 'DONE', createdAt: '2026-10-31T02:00:00Z', updatedAt: '2026-10-31T02:30:00Z', message: null, rev: 3, scheduleId: 5, run: 'r', settings: { keywords: ['a', 'b', 'c'], includeNews: true, focusMajors: [], comparePrevious: true, inputIds: ['f1'] } },
      { id: 6, period: '2026Q2', trigger: 'MANUAL', status: 'FAILED', createdAt: '2026-10-30T02:00:00Z', updatedAt: '2026-10-30T02:30:00Z', message: 'REPORT_CONTRACT_INCOMPLETE', rev: null, scheduleId: null, run: null, settings: null },
    ] })
    const p = await open(vp, { 2330: { kw: ['台積電', '2330'], time: '', news: true, focus: [], cmp: true, inputs: [] } })
    await p.waitForFunction(() => /我的請求/.test(document.getElementById('rs-history')?.innerText || ''), null, { timeout: 15000 })
    const t = await text(p, '#rs-history'); must(/2026Q2 版次 3｜已完成｜排程｜3 個關鍵字/.test(t) && /2026Q2｜失敗｜手動/.test(t), '請求：' + t.slice(t.indexOf('我的請求'), t.indexOf('我的請求') + 260))
    must(!/要等 REPORT-01|尚未啟用/.test(await text(p, '#rs-panel')), '不該再有「等 REPORT-01／尚未啟用」'); await p.context().close()
  })
}
await check('報告全文仍是安全純文字：markdown 表格與標籤不被解析', async () => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
  await routeBackend(ctx); await seedSession(ctx)
  await ctx.route(/\/api\/(reports|news|market\/intraday|store)/, async (route) => {
    const r = route.request(), path = new URL(r.url()).pathname
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const js = (x) => route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(x) })
    if (/^\/api\/reports\/2330\/2026Q2\/1$/.test(path)) return js({ period: '2026Q2', rev: 1, status: 'PUBLISHED', title: '規則式報告', generatedAt: '2026-10-30T00:00:00Z', url: null, files: [], summary: '| a | b |\n| --- | --- |\n| <b>x</b> | y |' })
    if (path.startsWith('/api/reports')) return js(path.endsWith('/requests') ? { requests: [] } : { reports: [] })
    return js({ items: [], fetchedAt: new Date().toISOString(), source: 'google-news-rss' })
  })
  const p = await ctx.newPage(); await p.goto(BASE + '#/report/2330/2026Q2/1')
  await p.waitForFunction(() => /a \| b/.test(document.getElementById('r-body')?.innerText || ''), null, { timeout: 30000 })
  must((await p.$$('#r-body table')).length === 0 && (await p.innerText('#r-body')).includes('<b>x</b>'), '不該解析成 HTML，標籤要以文字顯示'); await ctx.close()
})
await b.close()
for (const e of [...new Set(errs)]) results.push(['FAIL', '瀏覽器錯誤', e])
for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '｜' + note : ''))
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過（' + results.length + ' 項）')
