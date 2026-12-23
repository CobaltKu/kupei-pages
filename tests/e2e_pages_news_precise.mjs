// C-06（NEWS-03／04，2026-10-30 上線）：產業新聞改走後端精準查詢 kind=industry。
// 同組至少 2 個不同關鍵字才收錄；不足 2 個詞不送出請求、畫面講清楚；顯示 matchedKeywords 與實際發布媒體／抓取來源；
// 個股新聞仍是舊版查詢（等 NEWS-05），詞數不超過 5。後端 /api/news 全用假的回應，評分與行情用 fixture；不建立帳號。
// 測試檔要和 _kupei_test.mjs 放同一個資料夾執行。BASE=http://127.0.0.1:5173/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node e2e_pages_news_precise.mjs
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString() // 預設只顯示近 3 天，測試新聞用相對時間
const XSS = '<img src=x onerror="window.__xss=1">'

const M = { calls: [], items: [], status: 200, errorCode: '', partial: false, stale: false }
const ITEMS = [
  { title: '台積電 3 奈米擴產', url: 'https://technews.tw/a', source: '科技新報', media: '科技新報', via: 'technews', publishedAt: ago(1), summary: 'RSS 摘要一', matchedKeywords: ['AI', '半導體'] },
  { title: '散熱模組需求升溫', url: 'https://news.example.com/b', source: '經濟日報', media: '經濟日報', via: 'google', publishedAt: ago(2), summary: '', matchedKeywords: ['半導體', '散熱'] },
  { title: '先進封裝報導', url: 'https://news.example.com/c', source: '工商時報', media: '工商時報', via: 'bing', publishedAt: ago(3), summary: '', matchedKeywords: ['AI', '封裝', XSS] },
]
async function open(hash, { groups, stock = {} }, vp = { width: 1280, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx); await seedSession(ctx)
  await ctx.addInitScript((data) => { if (!sessionStorage.getItem('seeded')) { for (const k in data) localStorage.setItem(k, data[k]); sessionStorage.setItem('seeded', '1') } }, {
    kupei3_news: JSON.stringify({ span: 1, groups, stock }),
    kupei3_watch: JSON.stringify({ groups: [{ id: 1, name: '自選1', ids: ['2330'] }], cur: 1 }),
  })
  await ctx.route(/\/api\/(reports|news|market\/intraday|store)/, (route) => {
    const r = route.request(), u = new URL(r.url()), path = u.pathname
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (status, body) => route.fulfill({ status, headers: CORS, body: JSON.stringify(body) })
    if (path.startsWith('/api/store')) return json(404, { error: { code: 'NOT_FOUND', message: 'nf' } })
    if (path.startsWith('/api/reports')) return json(200, path.endsWith('/requests') ? { requests: [] } : { reports: [] })
    if (path === '/api/news/sources') return json(200, { sources: [{ id: 'google-news', name: 'Google 新聞', url: 'https://news.google.com/', accessMode: 'aggregator_rss', via: 'google' }, { id: 'bing-news', name: 'Bing 新聞', url: 'https://www.bing.com/news', accessMode: 'aggregator_rss', via: 'bing' }, { id: 'technews', name: '科技新報', url: 'https://technews.tw/', accessMode: 'official_rss', via: 'technews' }] })
    if (path === '/api/news') {
      M.calls.push(Object.fromEntries(u.searchParams))
      if (M.status !== 200) return json(M.status, { error: { code: M.errorCode, message: 'x' } })
      const precise = u.searchParams.get('kind')
      return json(200, { items: M.items, fetchedAt: '2026-10-30T01:30:00Z', source: precise ? 'news-aggregate' : 'google-news-rss', ...(precise ? { kind: precise } : {}), ...(M.partial ? { partial: true } : {}), ...(M.stale ? { stale: true } : {}) })
    }
    return json(200, { phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} })
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelector('.page.on'), null, { timeout: 40000 })
  await p.waitForTimeout(1200)
  return p
}
const reset = (o = {}) => { M.calls.length = 0; M.items = ITEMS; M.status = 200; M.errorCode = ''; M.partial = false; M.stale = false; Object.assign(M, o) }
const G2 = [{ id: 1, kw: ['AI', '半導體'], ex: ['廣告'] }]
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.innerText || '', sel)

for (const [label, vp] of [['桌機', { width: 1280, height: 900 }], ['手機（iPhone 14）', { width: 390, height: 844 }]]) {
  await check(`${label}：2 個詞的產業組 → 送 kind=industry、q、exclude；顯示命中詞、實際媒體與抓取來源`, async () => {
    reset(); const p = await open('#/news/g1', { groups: G2 })
    const c = M.calls.filter((q) => q.kind === 'industry'); must(c.length >= 1 && c[0].q === 'AI,半導體' && c[0].exclude === '廣告', '請求：' + JSON.stringify(M.calls))
    must(!M.calls.some((q) => !q.kind), '產業新聞不該再送舊版 OR 查詢：' + JSON.stringify(M.calls))
    const t = await text(p, '#n-main')
    must(/命中：AI、半導體/.test(t) && /命中：半導體、散熱/.test(t), '命中詞：' + t.slice(0, 300))
    must(/科技新報（經科技新報 RSS）/.test(t) && /經濟日報（經Google 新聞）/.test(t) && /工商時報（經Bing 新聞）/.test(t), '媒體與來源：' + t.slice(0, 400))
    must(/RSS 摘要一/.test(t), 'RSS 摘要沒顯示')
    must(!(await p.evaluate(() => window.__xss)), '命中詞裡的標籤被執行'); must(t.includes('<img src=x'), '命中詞要以文字顯示')
    must(/科技新報 RSS/.test(await text(p, '#n-banner2')), '橫幅：' + await text(p, '#n-banner2'))
    must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不該橫向捲動'); await p.context().close()
  })
  await check(`${label}：只有 1 個詞 → 不送出請求，新聞頁與首頁都說明至少 2 個詞`, async () => {
    reset(); const p = await open('#/news/g1', { groups: [{ id: 1, kw: ['半導體'], ex: [] }] })
    must(M.calls.length === 0, '不該送出請求：' + JSON.stringify(M.calls))
    must(/至少要 2 個關鍵字/.test(await text(p, '#n-main')), '新聞頁：' + (await text(p, '#n-main')).slice(0, 160))
    await p.goto(BASE + '#/'); await p.waitForTimeout(1200)
    must(M.calls.length === 0 && /至少要 2 個關鍵字/.test(await text(p, '#pg-home')), '首頁：' + M.calls.length); await p.context().close()
  })
  await check(`${label}：設定頁在只有 1 個詞的組別旁提示，補到 2 個詞後提示消失`, async () => {
    reset(); const p = await open('#/news-settings', { groups: [{ id: 1, kw: ['半導體'], ex: [] }, { id: 2, kw: ['AI', '散熱'], ex: [] }] })
    const warn = await p.$$eval('#ns-groups [role=status]', (x) => x.map((e) => e.innerText))
    must(warn.length === 1 && /只有 1 個關鍵字/.test(warn[0]) && /不會產生新聞/.test(warn[0]), '提示：' + JSON.stringify(warn))
    must(/命中其中至少 2 個不同關鍵字/.test(await text(p, '#pg-news-settings')), '規則說明')
    await p.fill('#ns-groups .kwrow:first-child input[data-chipadd]', 'AI'); await p.press('#ns-groups .kwrow:first-child input[data-chipadd]', 'Enter'); await p.waitForTimeout(300)
    must((await p.$$('#ns-groups [role=status]')).length === 0, '補到 2 個詞後提示還在'); await p.context().close()
  })
  await check(`${label}：後端回 400 NOT_ENOUGH_KEYWORDS → 顯示提示，不退回舊版 OR`, async () => {
    reset({ status: 400, errorCode: 'NOT_ENOUGH_KEYWORDS' }); const p = await open('#/news/g1', { groups: G2 })
    must(/至少要 2 個關鍵字/.test(await text(p, '#n-main')), '畫面：' + (await text(p, '#n-main')).slice(0, 160))
    must(M.calls.length >= 1 && M.calls.every((q) => q.kind === 'industry'), '不該改送舊版：' + JSON.stringify(M.calls)); await p.context().close()
  })
  await check(`${label}：沒有同時命中 2 個詞的結果 → 空狀態寫明門檻；聚合暫時抓不到顯示 partial 說明`, async () => {
    reset({ items: [], partial: true }); const p = await open('#/news/g1', { groups: G2 })
    const t = await text(p, '#n-main'); must(/沒有同時命中至少 2 個關鍵字的新聞/.test(t) && /只有科技新報的結果/.test(t), t.slice(0, 200)); await p.context().close()
  })
}
await check('來源設定：科技新報是可停用的媒體；只有 Google／Bing 列為不能停用的聚合來源（2026-10-31）', async () => {
  reset(); const p = await open('#/news-settings', { groups: G2 })
  await p.waitForFunction(() => document.querySelectorAll('#ns-src input[data-nsrc]').length > 0, null, { timeout: 15000 })
  const boxes = await p.$$eval('#ns-src input[data-nsrc]', (x) => x.map((e) => e.getAttribute('data-nsrc')))
  must(boxes.includes('科技新報'), '科技新報不在可停用清單：' + JSON.stringify(boxes))
  must(!boxes.includes('Google 新聞') && !boxes.includes('Bing 新聞'), '聚合來源不該能停用：' + JSON.stringify(boxes))
  const t = await text(p, '#ns-src'); must(/Google 新聞/.test(t) && /Bing 新聞/.test(t), '聚合來源沒列出：' + t.slice(0, 200)); await p.context().close()
})
const S1 = (kw, ex = []) => ({ 2330: { kw, ex } })
const A_ITEM = { title: '台積電法說會釋出展望', url: 'https://news.example.com/s1', source: '經濟日報', media: '經濟日報', via: 'google', publishedAt: ago(4), summary: '', matchedKeywords: ['台積電', '法說會'] }
const B_ITEM = { title: '外資看好先進製程', url: 'https://technews.tw/s2', source: '科技新報', media: '科技新報', via: 'technews', publishedAt: ago(5), summary: '', matchedKeywords: ['法說會', '外資'] }
for (const [label, vp] of [['桌機', { width: 1280, height: 900 }], ['手機（iPhone 14）', { width: 390, height: 844 }]]) {
  await check(`${label}：個股新聞送 kind=stock，名稱／代號分開傳，主題詞去掉名稱代號與包含於名稱代號的詞，排除字與 days=5`, async () => {
    reset({ items: [A_ITEM, B_ITEM] }); const p = await open('#/news/s2330', { groups: G2, stock: S1(['台積電', '2330', '台積', '法說會', 'AI', 'AI伺服器'], ['謠言']) }, vp)
    const c = M.calls.filter((q) => q.kind === 'stock'); must(c.length >= 1, '沒有 kind=stock 請求：' + JSON.stringify(M.calls))
    must(c[0].code === '2330' && c[0].name === '台積電' && c[0].topics === '法說會,AI,AI伺服器' && c[0].exclude === '謠言' && c[0].days === '5' && !c[0].q, '參數：' + JSON.stringify(c[0]))
    must(!M.calls.some((q) => !q.kind), '個股新聞不該再送舊版 OR 查詢：' + JSON.stringify(M.calls)); await p.context().close()
  })
  await check(`${label}：兩條收入分支都顯示命中詞（名稱＋主題詞；或 2 個主題詞），顯示實際媒體與抓取來源`, async () => {
    reset({ items: [A_ITEM, B_ITEM] }); const p = await open('#/news/s2330', { groups: G2, stock: S1(['台積電', '2330', '法說會', '外資']) }, vp)
    const t = await text(p, '#n-main'); must(/命中：台積電、法說會/.test(t) && /命中：法說會、外資/.test(t), '命中詞：' + t.slice(0, 300))
    must(/經濟日報（經Google 新聞）/.test(t) && /科技新報（經科技新報 RSS）/.test(t), '媒體與來源：' + t.slice(0, 300))
    must(/2330 台積電｜法說會、外資/.test(t) && !/2330 台積電｜台積電/.test(t), '標題列只列主題詞：' + t.slice(0, 120))
    must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不該橫向捲動'); await p.context().close()
  })
  await check(`${label}：沒有主題詞（只有名稱、代號）→ 基本新聞：一般查詢後只留標題含公司名稱或（代號）者；設定頁同步說明`, async () => {
    reset({ items: [A_ITEM, { ...B_ITEM, title: '外資買超（2330）一萬張' }, { ...B_ITEM, title: '電話 02-2330-1234 詐騙', url: 'https://news.example.com/s3' }, { ...B_ITEM, title: '價格（2330 元）', url: 'https://news.example.com/s5' }, { ...B_ITEM, title: '只提到先進製程', url: 'https://news.example.com/s4' }] })
    const p = await open('#/news/s2330', { groups: G2, stock: S1(['台積電', '2330'], ['謠言']) }, vp)
    const c = M.calls.filter((q) => !q.kind); must(c.length === 1 && !M.calls.some((q) => q.kind === 'stock') && c[0].q === '台積電,2330' && c[0].days === '5' && c[0].exclude === '謠言', '請求：' + JSON.stringify(M.calls))
    const t = await text(p, '#n-main'); must(t.includes('台積電法說會釋出展望') && t.includes('外資買超（2330）') && !t.includes('02-2330') && !t.includes('2330 元') && !t.includes('只提到先進製程'), '新聞頁：' + t.slice(0, 260))
    await p.goto(BASE + '#/news-settings'); await p.waitForTimeout(1000)
    const warn = await p.$$eval('#ns-stocks [role=status]', (x) => x.map((e) => e.innerText)); must(warn.length === 1 && /還沒有主題詞/.test(warn[0]), '設定頁：' + JSON.stringify(warn)); await p.context().close()
  })
  await check(`${label}：後端回 NOT_ENOUGH_KEYWORDS／沒有符合收入條件的結果 → 對應說明，不退回舊版 OR`, async () => {
    reset({ status: 400, errorCode: 'NOT_ENOUGH_KEYWORDS' }); let p = await open('#/news/s2330', { groups: G2, stock: S1(['法說會']) }, vp)
    must(/至少要 1 個主題詞/.test(await text(p, '#n-main')), '400：' + (await text(p, '#n-main')).slice(0, 160)); await p.context().close()
    reset({ items: [] }); p = await open('#/news/s2330', { groups: G2, stock: S1(['法說會']) }, vp)
    const t = await text(p, '#n-main'); must(/沒有符合收入條件的新聞/.test(t) && /至少 2 個不同主題詞/.test(t), '空狀態：' + t.slice(0, 200))
    must(M.calls.every((q) => q.kind), '不該送舊版：' + JSON.stringify(M.calls)); await p.context().close()
  })
}
await check('設定頁：個股主題詞最多 10 個（名稱、代號不占名額）；送出最多 10 個', async () => {
  const ten = ['詞一', '詞二', '詞三', '詞四', '詞五', '詞六', '詞七', '詞八', '詞九', '詞十']
  reset({ items: [A_ITEM] }); const p = await open('#/news-settings', { groups: G2, stock: S1(['台積電', '2330', ...ten]) })
  const row = await p.$eval('#ns-stocks .kwrow', (e) => ({ chips: e.querySelectorAll('.chips:first-of-type .chip').length, full: /已達 12 個/.test(e.innerText) })); must(row.chips === 12 && row.full, '10 個主題詞＋名稱代號應已滿：' + JSON.stringify(row))
  must((await p.$$('#ns-stocks .kwrow [data-chipadd^="kw|"]')).length === 0, '已滿不該再有輸入框')
  await p.click('#ns-stocks .kwrow .chip:nth-of-type(3) button'); await p.waitForTimeout(300)
  must((await p.$$('#ns-stocks .kwrow [data-chipadd^="kw|"]')).length === 1, '刪一個後可再加')
  await p.goto(BASE + '#/news/s2330'); await p.waitForTimeout(1200)
  const c = M.calls.filter((q) => q.kind === 'stock'); must(c.length >= 1 && c[c.length - 1].topics.split(',').length === 9, '送出：' + JSON.stringify(c.map((q) => q.topics))); await p.context().close()
})
await check('個股頁：新聞卡寫主題詞、不重複寫名稱代號；科技新報可停用、Google／Bing 只列出', async () => {
  reset({ items: [A_ITEM, B_ITEM] }); const p = await open('#/stock/2330/home', { groups: G2, stock: S1(['台積電', '2330', '法說會', '外資']) })
  await p.waitForTimeout(500); await p.evaluate(() => document.getElementById('s-news').scrollIntoView())
  await p.waitForFunction(() => /命中/.test(document.getElementById('s-news')?.innerText || ''), null, { timeout: 15000 })
  const t = await text(p, '#s-news'); must(/主題詞：法說會、外資/.test(t) && !/關鍵字：/.test(t), '卡片：' + t.slice(0, 160))
  await p.goto(BASE + '#/news-settings'); await p.waitForTimeout(1500)
  const boxes = await p.$$eval('#ns-src input[data-nsrc]', (x) => x.map((e) => e.closest('label').innerText.trim()))
  must(boxes.some((n) => n.includes('科技新報')) && !boxes.some((n) => /Google|Bing/.test(n)), '可停用清單：' + JSON.stringify(boxes))
  await p.context().close()
})
await b.close()
for (const e of [...new Set(errs)]) results.push(['FAIL', '瀏覽器錯誤', e])
for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '｜' + note : ''))
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過（' + results.length + ' 項）')
process.exit(fail ? 1 : 0)
