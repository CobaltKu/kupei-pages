// C-36（2026-12-23 CoKu 核定）首頁改版：產業新聞合併成一份依時間排序的清單、主題鈕切換、3／5 天、就地調整主題；
// 手機以「排名／產業新聞」切換，頁尾小字維持 9px 且位置不變。後端 /api/news 用假的回應，不建立帳號。
// 測試檔要和 _kupei_test.mjs 放同一個資料夾執行。BASE=http://127.0.0.1:5173/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node e2e_pages_home_news.mjs
// SHOTS=<資料夾> 另存 kp-home-*.png。
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString()
const item = (title, id, h, kw) => ({ title, url: 'https://news.example.com/' + id, source: '經濟日報', media: '經濟日報', via: 'bing', publishedAt: ago(h), summary: '不該出現的摘要', matchedKeywords: kw })
const NEWS = {
  'AI,半導體': [item('AI 晶片需求 <b>升溫</b>', 'a', 2, ['AI', '半導體']), item('先進封裝擴產', 'both', 30, ['AI', '半導體']), item('四天前的舊聞', 'old', 96, ['AI', '半導體'])],
  '散熱,伺服器': [item('散熱模組出貨', 'c', 5, ['散熱', '伺服器']), item('先進封裝擴產', 'both', 30, ['散熱', '伺服器'])],
  '電動車,電池': [],
}
const G3 = Object.keys(NEWS).map((k, i) => ({ id: i + 1, kw: k.split(','), ex: [] }))
const M = { calls: [], fail: '' }
async function open(vp, { groups = G3, span = 1, hash = '' } = {}) {
  M.calls = []
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx); await seedSession(ctx)
  await ctx.addInitScript((v) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('kupei3_news', v); sessionStorage.setItem('seeded', '1') } }, JSON.stringify({ span, groups, stock: {} }))
  await ctx.route(/\/api\/news(\?|$)/, (route) => {
    const u = new URL(route.request().url()), q = u.searchParams.get('q')
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    M.calls.push(Object.fromEntries(u.searchParams))
    if (M.fail === q) return route.fulfill({ status: 502, headers: CORS, body: JSON.stringify({ error: { code: 'UPSTREAM_ERROR', message: 'x' } }) })
    return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ items: NEWS[q] || [], fetchedAt: ago(0), source: 'news-aggregate', kind: 'industry' }) })
  })
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelector('.page.on'), null, { timeout: 40000 })
  await p.waitForFunction(() => !/載入中/.test(document.getElementById('h-news')?.textContent || '載入中') || !document.querySelector('#pg-home.on'), null, { timeout: 15000 })
  return p
}
const titles = (p) => p.$$eval('#h-news .hart a', (x) => x.map((e) => e.textContent))
const pills = (p) => p.$$eval('#h-pills button', (x) => x.map((e) => e.textContent))
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kupei3_news')))
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/kp-home-' + n + '.png' }) }
const D = { width: 1366, height: 820 }, H = { width: 390, height: 844 }

for (const [nm, vp, mob] of [['桌機', D, false], ['手機', H, true]]) {
  const toNews = async (p) => { if (mob) await p.click('[data-hview="news"]') }
  await check(`${nm}：清單新到舊、跨主題同一篇只列一次、不列摘要、標題以文字顯示；舊設定 1 天改為 3 天`, async () => {
    const p = await open(vp); await shot(p, nm + '-1'); await toNews(p); await shot(p, nm + '-2')
    const t = await titles(p); must(JSON.stringify(t) === JSON.stringify(['AI 晶片需求 <b>升溫</b>', '散熱模組出貨', '先進封裝擴產']), JSON.stringify(t))
    must(!/不該出現的摘要/.test(await p.innerText('#h-news')), '列出了摘要')
    must(JSON.stringify(await pills(p)) === JSON.stringify(['全部 3', 'AI、半導體 2', '散熱、伺服器 2', '電動車、電池 0']), JSON.stringify(await pills(p)))
    must(await p.getAttribute('#h-seg [data-nspan="3"]', 'aria-pressed') === 'true', '預設不是 3 天')
    must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '橫向捲動'); await p.context().close()
  })
  await check(`${nm}：切 5 天列出較舊新聞且不多送查詢；主題鈕篩選；空主題有說明`, async () => {
    const p = await open(vp); await toNews(p)
    must(M.calls.length === 3 && M.calls.every((c) => c.days === '5' && c.kind === 'industry'), JSON.stringify(M.calls))
    await p.click('#h-seg [data-nspan="5"]'); must((await titles(p)).includes('四天前的舊聞') && M.calls.length === 3, '5 天：' + M.calls.length)
    await p.click('[data-npill="2"]'); must(JSON.stringify(await titles(p)) === JSON.stringify(['散熱模組出貨', '先進封裝擴產']), JSON.stringify(await titles(p)))
    await p.click('#h-seg [data-nspan="3"]'); await p.click('[data-npill="3"]'); must(/近 3 天沒有同時命中至少 2 個關鍵字的新聞，可改看 5 天/.test(await p.innerText('#h-news')), await p.innerText('#h-news')); await p.context().close()
  })
  await check(`${nm}：單一主題失敗只提示那一組，其他照常顯示`, async () => {
    M.fail = '散熱,伺服器'; const p = await open(vp); M.fail = ''; await toNews(p)
    const t = await p.innerText('#h-news'); must(/「散熱、伺服器」：新聞.*失敗|「散熱、伺服器」：/.test(t) && /AI 晶片需求/.test(t), t.slice(0, 200)); await p.context().close()
  })
  await check(`${nm}：就地調整主題：新增、加詞、刪除立即儲存，最多 6 組，關閉後重讀新聞並還原焦點`, async () => {
    const p = await open(vp); await toNews(p); await p.click('#h-newsbox [data-nsedit]'); await shot(p, nm + '-3')
    const box = await p.$eval('#ns-dlg', (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }); must(box, '視窗超出畫面')
    await p.click('#ns-dlg [data-nsadd]'); await p.keyboard.type('AI'); await p.keyboard.press('Enter'); await p.keyboard.type('半導體'); await p.keyboard.press('Enter')
    must(JSON.stringify((await saved(p)).groups[3].kw) === '["AI","半導體"]', JSON.stringify((await saved(p)).groups))
    await p.click('#ns-dlg [data-nsadd]'); await p.click('#ns-dlg [data-nsadd]')
    must((await saved(p)).groups.length === 6 && await p.isDisabled('#ns-dlg [data-nsadd]') && /已達 6 組上限/.test(await p.innerText('#ns-dlg')), '上限')
    await p.click('#ns-dlg [data-nsdel="1"]'); must((await saved(p)).groups.length === 5, '沒有刪除')
    await p.click('#ns-dlg [data-nsdef="5"]'); must((await saved(p)).span === 5, '預設區間沒存')
    await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    must(!(await p.$('#ns-dlg')) && (await pills(p)).length === 6, JSON.stringify(await pills(p)))
    must(await p.evaluate(() => document.activeElement?.dataset.nsedit === '1'), '焦點沒有回到「調整主題」'); await p.context().close()
  })
  await check(`${nm}：既有超過 6 組不刪、只是不能再新增；沒有主題時提示`, async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, kw: ['詞' + i, '字' + i], ex: [] }))
    let p = await open(vp, { groups: many, hash: '#/news' }); await p.click('#n-seg [data-nsedit]'); must((await p.$$('#ns-dlg .kwrow')).length === 8 && await p.isDisabled('#ns-dlg [data-nsadd]'), '調整主題'); await p.context().close()
    p = await open(vp, { groups: [] }); await toNews(p); must(/尚未設定產業新聞主題/.test(await p.innerText('#h-news')), '空狀態'); await p.context().close()
  })
}
await check('手機：預設排名；切換後只顯示對應內容、各只有一個直向捲動區；頁尾小字 9px 在最底', async () => {
  const p = await open(H)
  const st = () => p.evaluate(() => { const v = (s) => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().height > 0 }; return { list: v('#h-mlist'), foot: v('#h-mfoot'), q: v('#h-q'), sort: v('#h-msort'), upd: v('#h-upd'), news: v('#h-news'), sc: [...document.querySelectorAll('#pg-home, #pg-home *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0).map((e) => e.id || e.className) } })
  const r = await st(); must(r.list && r.foot && r.q && r.sort && r.upd && !r.news && r.sc.join() === 'h-mlist', JSON.stringify(r))
  const f = await p.$eval('#h-mfoot', (e) => { const l = document.getElementById('h-mlist').getBoundingClientRect(), r = e.getBoundingClientRect(); return { fs: getComputedStyle(e).fontSize, below: r.top >= l.bottom - 1, text: e.textContent } })
  must(f.fs === '9px' && f.below && /模型分數/.test(f.text), JSON.stringify(f))
  await p.click('[data-hview="news"]'); const n = await st(); must(n.news && !n.list && !n.q && !n.sort && n.sc.every((x) => x === 'h-news'), JSON.stringify(n))
  must(await p.innerText('[data-hview="news"]') === '產業新聞 3', '則數：' + await p.innerText('[data-hview="news"]'))
  await p.click('[data-hview="rank"]'); must((await st()).list, '切不回排名'); await p.context().close()
})
await check('桌機：沒有手機切換鈕；排名與新聞同時可見且頁面不捲動；3 天的新聞頁也不多送查詢', async () => {
  const p = await open(D)
  const r = await p.evaluate(() => { const h = (s) => document.querySelector(s).getBoundingClientRect(); return { sw: h('.hview').height, tbl: h('#h-wrap').height, nb: h('#h-newsbox').bottom, ih: innerHeight } })
  must(r.sw === 0 && r.tbl > 300 && r.nb <= r.ih, JSON.stringify(r))
  await p.goto(BASE + '#/news/g1'); await p.waitForTimeout(500); must(M.calls.length === 3, '新聞頁又送查詢：' + M.calls.length)
  must(!/四天前的舊聞/.test(await p.innerText('#n-main')), '新聞頁 3 天沒篩'); await p.context().close()
})
await b.close()
for (const e of [...new Set(errs)]) results.push(['FAIL', '瀏覽器錯誤', e])
for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '｜' + note : ''))
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過（' + results.length + ' 項）')
process.exit(fail ? 1 : 0)
