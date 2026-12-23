// CL-25：重大權益事件估價限制（valuation 選用欄位 event_context／ranking_eligible，2026-12-07 CoKu 核定）。
// 評分與估價用 fixture；只在測試回應裡把 fixture 公司改成事件公司，不改 fixture 檔。
// 驗：ranking_eligible=false 時不以即時價重算安全邊際、不顯示股價位置／判讀提醒、不進安全邊際排序與偏貴分位；
//     個股頁寫明事件與限制；欄位缺席維持原行為；形狀不對或惡意文字不出錯、不執行；手機不橫向捲動。不建立帳號。
// BASE=http://127.0.0.1:5173/ node tests/e2e_pages_event.mjs（SHOTS=<資料夾> 另存截圖）
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS, MODE } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const SHOTS = process.env.SHOTS || ''
if (MODE !== 'fixture') { console.log('這組測試只用 fixture，請不要設 KUPEI_TEST_SESSION'); process.exit(0) }

const EV3 = { event_date: '2022-03-11', first_full_year: 2023, event_type: 'PARENT_CAPITAL_EVENT', complete_calendar_years: 3, reviewer: 'Codex', review_date: '2026-12-07' }
const EV0 = { event_date: '2025-09-05', first_full_year: 2026, event_type: 'SUBSIDIARY_DILUTION_SCOPE_EVENT', complete_calendar_years: 0, reviewer: 'Codex', review_date: '2026-12-07' }
/** 把 ids 改成事件公司；extra 可覆寫欄位（模擬形狀不對的後端） */
function eventVal(map) {
  return (p, body) => {
    if (!/\/valuation\.json$/.test(p) || !body?.companies) return body
    for (const [id, f] of Object.entries(map)) {
      const c = body.companies[id]; if (!c) continue
      body.companies[id] = { ...c, status: 'PARTIAL', lower: null, upper: null, data_cap: null, implied_growth: null, implied_growth_flag: null,
        reason_codes: ['EQUITY_EVENT_REVIEW'], margin_of_safety: null, ranking_eligible: false, event_context: EV3, ...f }
    }
    body.translations = { ...body.translations, EQUITY_EVENT_REVIEW: '重大權益事件，採事件後歷史覆核' }
    return body
  }
}

const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }
const has = (s, ...xs) => { for (const x of xs) must(s.includes(x), `缺「${x}」：${s.replace(/\n/g, '⏎')}`) }
const lacks = (s, ...xs) => { for (const x of xs) must(!s.includes(x), `不該有「${x}」：${s.replace(/\n/g, '⏎')}`) }

async function ctxFor(map, vp = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx, { mutate: map ? eventVal(map) : undefined }); await seedSession(ctx)
  await ctx.route(/\/api\/(reports|news|market\/intraday|store)/, (route) => {
    const r = route.request(), u = new URL(r.url()).pathname
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (u.startsWith('/api/store')) return route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'nf' } }) })
    const body = u.startsWith('/api/reports') ? (u.endsWith('/requests') ? { requests: [] } : { reports: [] })
      : u.startsWith('/api/news') ? { items: [], fetchedAt: new Date().toISOString(), source: 'google-news-rss' }
      : { phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} }
    return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(body) })
  })
  return ctx
}
/** 個股頁：等估價與行情都接上 */
async function stock(id, map, vp) {
  const ctx = await ctxFor(map, vp), p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(`${id}：JS 錯誤：${e.message}`))
  p.on('dialog', (d) => { errs.push(`${id}：跳出對話框 ${d.message()}`); d.dismiss() })
  await p.goto(BASE + `#/stock/${id}/home`)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && /估價基準日 \d/.test(document.getElementById('s-vbase')?.textContent || '')
    && !/行情尚未接上/.test(document.getElementById('s-vbase')?.textContent || '') && /中心\s*[\d,.]+/.test(document.getElementById('s-val')?.innerText || ''), null, { timeout: 40000 })
  await p.waitForTimeout(200)
  await p.evaluate(() => { const d = document.getElementById('s-vmore'); if (d) d.open = true }) // 次要說明預設收合（C-36）
  return p
}
const kv = (p) => p.$$eval('#s-val > div', (xs) => Object.fromEntries(xs.map((x) => [x.querySelector('.k').innerText.replace(/\s*⚠/, '').trim(), x.querySelector('.v').innerText.trim()])))
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name), fullPage: false }) }

await check('欄位缺席（舊批次）：2330 照常算安全邊際、有股價位置與判讀提醒', async () => {
  const p = await stock('2330', null), v = await kv(p), f = await p.innerText('#s-flags')
  must(/%$/.test(v['安全邊際']), '安全邊際應為百分比：' + v['安全邊際'])
  has(f, '股價位置', '安全邊際是偏貴警示'); must(!(await p.$('#s-vevent')), '不該有事件說明')
  await p.context().close()
})

await check('事件公司（3 年）：安全邊際不提供、只有中心值、寫明事件與限制、不顯示股價位置', async () => {
  const p = await stock('2330', { 2330: {} }), v = await kv(p), f = await p.innerText('#s-flags')
  must(v['安全邊際'] === '不提供', '安全邊際：' + v['安全邊際'])
  must(v['中心'] !== '—', '中心值應保留')
  for (const k of ['隱含成長率', '下限', '上限', '數據上限']) must(v[k] === '—', `${k} 應為 —：${v[k]}`)
  has(f, '重大權益事件（母公司現金增資，2022-03-11）', '事件後完整年度 3 年', '滿 5 年才恢復一般估價', '中心值改用事件後年度 ROE 平均', '不計安全邊際與隱含成長率', '不列入估價排序', '不是目標價', '只提供中心值')
  lacks(f, '股價位置：', '安全邊際依', '安全邊際是偏貴警示')
  await shot(p, 'kp-event-2330.png')
  await p.context().close()
})

await check('事件公司（0 年，子公司稀釋）：說明改為沿用原長期 ROE', async () => {
  const p = await stock('2330', { 2330: { event_context: EV0 } }), f = await p.innerText('#s-flags')
  has(f, '子公司上市／持股稀釋，2025-09-05', '事件後完整年度 0 年', '中心值沿用原本的長期 ROE'); lacks(f, '事件後年度 ROE 平均')
  await p.context().close()
})

await check('後端形狀不對：ranking_eligible=false 卻是 OK 且帶上下限／成長率，前端仍只給中心值', async () => {
  const p = await stock('2330', { 2330: { status: 'OK', lower: 1, upper: 99999, data_cap: 99999, implied_growth: 0.12, margin_of_safety: 0.5,
    implied_growth_flag: 'IMPLIED_GROWTH_BELOW_SEARCH_RANGE', flags: ['IMPLIED_GROWTH_BELOW_SEARCH_RANGE', 'GROWTH_UNSTABLE'] } })
  const v = await kv(p), f = await p.innerText('#s-flags'), fh = await p.innerHTML('#s-flags')
  must(v['安全邊際'] === '不提供' && v['下限'] === '—' && v['上限'] === '—' && v['數據上限'] === '—' && v['隱含成長率'] === '—', JSON.stringify(v))
  lacks(f, '股價位置：', '隱含成長率低於')
  // 5278 實例（e75c51f 候選）：後端仍發 IMPLIED_GROWTH_*，個股頁不得再以旗標呈現；其他旗標照常
  must(!fh.includes('IMPLIED_GROWTH_') && fh.includes('GROWTH_UNSTABLE'), fh.slice(0, 400))
  await p.context().close()
})

await check('event_context 形狀不對或含惡意文字：不出錯、不執行、退回通用說明', async () => {
  const p = await stock('2330', { 2330: { event_context: 'x' } }); const f = await p.innerText('#s-flags')
  has(f, '重大權益事件。此公司估價只提供中心值參考'); await p.context().close()
  const p2 = await stock('2330', { 2330: { event_context: [1, 2] } }); has(await p2.innerText('#s-flags'), '重大權益事件。'); await p2.context().close()
  const p3 = await stock('2330', { 2330: { event_context: { event_date: '<img src=x onerror=alert(1)>', event_type: '<b>X</b>', complete_calendar_years: '3' } } })
  const t = await p3.innerText('#s-vevent'); has(t, '<img src=x onerror=alert(1)>'); lacks(t, '事件後完整年度')
  must(!(await p3.$('#s-vevent img')), '惡意標籤不該被解析')
  await p3.context().close()
})

await check('首頁：事件公司安全邊際「—」加註、兩個方向排序都排在有值公司之後', async () => {
  const ctx = await ctxFor({ 2330: {}, 2317: { event_context: EV0 } }), p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(`首頁：JS 錯誤：${e.message}`))
  await p.goto(BASE + '#/home')
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && /%/.test(document.querySelector('#hr-2454 td[data-m]')?.innerText || ''), null, { timeout: 40000 })
  const cell = (id) => p.$eval(`#hr-${id} td[data-m]`, (x) => ({ t: x.innerText.trim(), sup: !!x.querySelector('sup.pmk'), tip: x.querySelector('sup')?.title || '' }))
  for (const id of ['2330', '2317']) {
    const c = await cell(id); must(c.t.startsWith('—') && c.sup && c.t.includes('事') && c.tip.includes('不計安全邊際'), `${id} 安全邊際格：${JSON.stringify(c)}`)
  }
  const n = await cell('2454'); must(/%$/.test(n.t), '一般公司安全邊際應有值：' + n.t)
  // 依安全邊際排序（兩個方向）：事件公司不得排在任何有安全邊際的公司之前
  const order = () => p.$$eval('tr[id^="hr-"]', (xs) => xs.map((x) => [x.id.slice(3), /%/.test(x.querySelector('td[data-m]')?.innerText || '')]))
  const dirs = []
  for (let k = 0; k < 2; k++) {
    await p.click('[data-sort="margin"]'); await p.waitForTimeout(500)
    const o = await order(), lastNum = o.map((x) => x[1]).lastIndexOf(true)
    must(lastNum >= 0, '排序後沒有任何有安全邊際的列')
    for (const id of ['2330', '2317']) { const i = o.findIndex((x) => x[0] === id); must(i === -1 || i > lastNum, `第 ${k + 1} 次排序：${id} 在第 ${i}，最後一家有值在第 ${lastNum}`) }
    dirs.push(await p.innerText('#h-sort'))
  }
  must(dirs[0] !== dirs[1], '兩次點擊應切換排序方向：' + dirs.join('／'))
  await ctx.close()
  return dirs.join('／')
})

await check('手機 390 寬：事件公司個股頁不橫向捲動', async () => {
  const p = await stock('2330', { 2330: {} }, { width: 390, height: 844 })
  must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不該橫向捲動')
  await p.$eval('#s-vevent', (x) => x.scrollIntoView({ block: 'center' })); await shot(p, 'kp-event-2330-mobile.png')
  await p.context().close()
})

await b.close()
if (errs.length) results.push(['FAIL', 'JS 錯誤／對話框', errs.slice(0, 3).join('；')])
for (const [s, n, d] of results) console.log(`${s}  ${n}${d ? '　' + d : ''}`)
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(`\n${results.length - fail} 通過、${fail} 失敗`)
process.exit(fail ? 1 : 0)
