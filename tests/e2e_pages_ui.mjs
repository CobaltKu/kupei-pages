// 畫面修正的回歸測試（2026-10-28 線上實測找到的 bug）。盤中端點用假的回應；不寫入任何資料、不建立帳號。
// 網站必須登入（2026-10-28）：假的已登入 session＋fixture 資料（或 KUPEI_TEST_SESSION 讀線上），見 tests/_kupei_test.mjs。
// BASE=http://127.0.0.1:5433/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node e2e_pages_ui.mjs（SHOTS=<資料夾> 另存截圖）
import { chromium } from 'playwright'
import { routeBackend, seedSession, MIN_ROWS } from './_kupei_test.mjs'
const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const SHOTS = process.env.SHOTS || ''
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', 'content-type': 'application/json' }
const CLOSED = { phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} }
const OPEN = { phase: 'OPEN', stale: false, ttlSeconds: 300, markets: { L: { at: '2026-10-27T05:20:00Z', receivedAt: '2026-10-27T05:20:20Z', source: 'twse' }, O: { at: '2026-10-27T05:20:00Z', receivedAt: '2026-10-27T05:20:30Z', source: 'tpex' } }, quotes: { 2330: [1234.5, 12.5, 12345000, '13:20:00'] } }
const M = { intraday: CLOSED }

async function open(hash = '', vp = { width: 1440, height: 900 }, clock = false) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx); await seedSession(ctx)
  await ctx.route(/\/api\/market\/intraday/, (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(M.intraday) }))
  await ctx.route(/\/api\/(news|reports)/, (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'NOT_FOUND' } }) }))
  const p = await ctx.newPage()
  if (clock) await p.clock.install()
  await p.route('**/fonts.g*/**', (r) => r.abort())
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && /\S/.test(document.getElementById('h-upd')?.textContent || '') && document.querySelector('.page.on'), null, { timeout: 40000 })
  return p
}
const go = async (p, h, ms = 1200) => { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(ms) }
const shot = async (p, name, sel) => { if (SHOTS) await (sel ? p.locator(sel) : p).screenshot({ path: `${SHOTS}/${name}.png` }) }
const waitVal = (p) => p.waitForFunction(() => /中心\s*[\d,.]+/.test(document.querySelector('#s-valcard')?.innerText || ''), null, { timeout: 40000 })

/* 1. 手機排序：每個選項都不報錯、確實重排，之後點列展開正常 */
await check('手機排序：所有選項（含安全邊際）不報錯、會重排、展開正常', async () => {
  const p = await open('', { width: 390, height: 844 })
  await p.waitForFunction(() => document.querySelectorAll('#h-mlist .mrow').length > 100, null, { timeout: 40000 })
  const opts = await p.$$eval('#h-msort option', (xs) => xs.map((x) => x.value))
  must(opts.includes('margin') && opts.includes('price') && opts.includes('m0'), '排序選項：' + opts.join(','))
  const e0 = errs.length, firsts = {}
  for (const v of opts) {
    await p.selectOption('#h-msort', v); await p.waitForTimeout(400)
    firsts[v] = await p.$eval('#h-mlist .mrow', (x) => x.id)
    must((await p.inputValue('#h-msort')) === v, v + '：選單沒停在所選項目')
  }
  must(errs.length === e0, '排序時有 JS 錯誤：' + errs.slice(e0).join('；'))
  must(firsts.margin !== firsts.total && firsts.price !== firsts.total, '安全邊際／價格排序後第一列沒變：' + JSON.stringify(firsts))
  await p.selectOption('#h-msort', 'margin'); await p.waitForTimeout(400)
  must(/排序：安全邊際/.test(await p.innerText('#h-sort')), '排序說明：' + await p.innerText('#h-sort'))
  await p.click('#h-mlist .mrow:first-child .mhead'); await p.waitForTimeout(300)
  must(await p.$('#h-mlist .mrow.open .mdet .mval'), '點列後沒有展開')
  must(errs.length === e0, '展開時有 JS 錯誤：' + errs.slice(e0).join('；'))
  await shot(p, 'mobile_sort_margin')
  await p.context().close(); return opts.length + ' 個選項'
})

/* 3. 盤中 → 收盤：價格欄名稱（桌機表頭、手機排序選單）依規格 B2 一直是「成交價」，只有標示線改成「收盤價」 */
await check('盤中轉收盤：桌機表頭與手機排序選單維持「成交價」，標示線改回收盤價', async () => {
  const out = []
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    M.intraday = OPEN
    const p = await open('', vp, true); await p.waitForTimeout(1500)
    const mob = vp.width < 720
    const label = () => mob ? p.$eval('#h-msort option[value="price"]', (x) => x.textContent) : p.$eval('#h-head [data-sort="price"]', (x) => x.textContent)
    must(/成交價/.test(await label()), (mob ? '手機' : '桌機') + '盤中時應為「成交價」：' + await label())
    M.intraday = CLOSED
    await p.clock.fastForward(301000); await p.waitForTimeout(2000)
    must(/收盤價/.test(await p.innerText('#h-upd')), '行情標示沒有改回收盤價')
    const l2 = await label(); must(/成交價/.test(l2) && !/盤中價|收盤價/.test(l2), (mob ? '手機排序選單' : '桌機表頭') + '應為「成交價」：' + l2)
    if (!mob) { // 到別頁再回首頁，表頭仍正確
      await go(p, '#/status', 800); await go(p, '#/home', 1500)
      const l3 = await label(); must(/成交價/.test(l3), '回首頁後表頭：' + l3)
    }
    out.push((mob ? '手機 ' : '桌機 ') + l2.replace(/[▲▼]/g, '').replace('排序：', ''))
    await p.context().close()
  }
  M.intraday = CLOSED
  return out.join('、')
})

/* 4. 不存在的代號：隱藏估價、報告、問題、新聞卡片，不留上一家內容 */
await check('不存在代號（9999）：不顯示上一家的估價與問題', async () => {
  const p = await open('#/stock/2330/home'); await waitVal(p); await p.waitForTimeout(800)
  await go(p, '#/stock/9999/home', 1200)
  must(/找不到公司 9999/.test(await p.innerText('#s-title')), '標題：' + await p.innerText('#s-title'))
  for (const id of ['s-valcard', 's-repcard', 's-qcard', 's-qadd', 's-repmain', 's-tabs', 's-news', 's-prev', 's-next']) must(!(await p.isVisible('#' + id)), id + ' 仍顯示')
  const t = await p.innerText('#pg-stock'); must(!/台積電|2330/.test(t), '畫面仍有上一家的內容：' + t.slice(0, 120))
  await shot(p, 'stock_9999')
  await go(p, '#/stock/2330/home', 1500); await waitVal(p)
  must(await p.isVisible('#s-valcard') && await p.isVisible('#s-qadd'), '回到存在的公司後卡片沒恢復')
  await p.context().close(); return ''
})

/* 5. 旗標不重複；2. 估價數值不截斷；10. 估價格與股價位置有提示 */
await check('估價卡：旗標不重複、數值完整（桌機與 390 手機）、有滑鼠提示', async () => {
  const notes = []
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const p = await open('', vp)
    for (const id of ['5274', '2330', '2454', '6505']) {
      await go(p, '#/stock/' + id + '/home', 300); await waitVal(p); await p.waitForTimeout(300)
      const flags = await p.$$eval('#s-flags .flag', (xs) => xs.map((x) => x.textContent.trim()))
      const dup = flags.filter((f, i) => flags.indexOf(f) !== i); must(!dup.length, id + ' 旗標重複：' + dup.join('、'))
      const cut = await p.$$eval('#s-val .v', (xs) => xs.filter((x) => x.scrollWidth > x.clientWidth + 1 || getComputedStyle(x).textOverflow === 'ellipsis').map((x) => x.textContent))
      must(!cut.length, id + ' ' + vp.width + ' 數值被截斷：' + cut.join('、'))
      const tips = await p.$$eval('#s-val > div', (xs) => xs.map((x) => x.title))
      must(tips.length === 7 && tips.every((t) => /：/.test(t)), id + ' 估價格提示：' + tips.join('|'))
      const pos = await p.$('#s-flags .flag[title*="中心"]'); const hasPos = /股價位置/.test(await p.innerText('#s-flags'))
      must(!hasPos || pos, id + ' 股價位置沒有提示')
    }
    await shot(p, 'valcard_' + vp.width, '#s-valcard')
    notes.push(vp.width + ' OK')
    await p.context().close()
  }
  return notes.join('、')
})

/* 8. 搜尋多筆相符：提示筆數；完全相符的代號直接跳、不提示 */
await check('搜尋：多筆相符顯示「找到 N 筆」，代號完全相符直接跳', async () => {
  const p = await open('')
  await p.waitForFunction((n) => document.querySelectorAll('#h-body tr').length >= n, MIN_ROWS, { timeout: 40000 })
  await p.fill('#h-q', '台'); await p.press('#h-q', 'Enter'); await p.waitForTimeout(1200)
  const msg = await p.innerText('#h-msg'); must(/找到 \d+ 筆，已跳到第一筆/.test(msg), '訊息：' + msg)
  const flash = await p.$eval('#h-body tr.flash', (x) => x.id).catch(() => ''); must(flash, '沒有標示跳到的列')
  await p.fill('#h-q', '2330'); await p.press('#h-q', 'Enter'); await p.waitForTimeout(1000)
  must((await p.innerText('#h-msg')).trim() === '', '完全相符不該提示：' + await p.innerText('#h-msg'))
  must(await p.$('#hr-2330.flash'), '沒有跳到 2330')
  /* 10. 首頁分數格滑鼠提示 */
  await p.hover('#hr-2330 td:nth-child(4)'); await p.waitForTimeout(150)
  const tip = await p.$eval('#hr-2330 td:nth-child(4)', (x) => x.title); must(/DAR-L：/.test(tip), '分數格提示：' + tip)
  await p.context().close(); return msg + '｜' + tip
})

/* 6. 文字：狀態頁不外露內部備忘、說明頁估價參數、報告設定不顯示內部路徑 */
await check('狀態頁、說明頁、報告與新聞設定：不顯示內部備忘與原始 ISO 時間', async () => {
  const p = await open('#/status'); await p.waitForTimeout(1200)
  const st = await p.innerText('#st-kv')
  for (const bad of ['Codex', '待同步', '匯出方式待確認', '未開通時', 'manifest 雜湊', 'T13:30:00', 'PUBLISHED_UI']) must(!st.includes(bad), '狀態頁含「' + bad + '」')
  await shot(p, 'status_desktop', '#hp-status')
  await go(p, '#/help', 1500)
  must(!/全市場估價交付後顯示/.test(await p.innerText('#vp-body')), '說明頁估價參數仍是舊說法')
  await p.evaluate(() => localStorage.setItem('kupei3_watch', JSON.stringify({ groups: [{ id: 1, name: '自選1', ids: ['2330'] }], cur: 1 })))
  await p.reload(); await p.waitForFunction(() => document.getElementById('loading')?.hidden, null, { timeout: 40000 })
  await go(p, '#/report-settings', 1500)
  const rs = await p.innerText('#rs-panel'); must(!/inputs\/|reports\//.test(rs) && !/參考資料上傳尚未提供/.test(rs), '報告設定：' + rs.slice(0, 200))
  await go(p, '#/news', 800)
  const ns = await p.innerText('#n-banner2'); must(/Google／Bing 新聞|新聞尚未提供/.test(ns) && !/Codex|待核准/.test(ns), '新聞頁來源：' + ns)
  await go(p, '#/watch', 800)
  await p.click('[data-gmenu="1"]'); await p.click('[data-gdel="1"]')
  // 網站必須登入：一定是「同步到你的帳號」（2026-10-28 前未登入時是「只存在這台瀏覽器」）
  const cf = await p.innerText('.modal'); must(/同步到你的帳號/.test(cf) && !/保存在後端/.test(cf), '刪除確認：' + cf)
  await p.context().close(); return ''
})

/* 估價判讀提醒（2026-11-11 CoKu 核定）：有中心值的個股頁與說明頁都要出現 */
await check('估價判讀提醒：個股頁與說明頁顯示「偏貴警示／不是目標價」', async () => {
  const want = /安全邊際是偏貴警示，不是買進訊號.*中心值是模型估算，不是目標價/
  const p = await open('#/stock/2330/home'); await waitVal(p)
  await p.evaluate(() => { document.getElementById('s-vmore').open = true }) // 判讀說明預設收合（C-36）
  must(want.test(await p.innerText('#s-vread')), '個股頁沒有判讀提醒')
  must(await p.locator('#s-vread').evaluate((x) => x.scrollWidth <= x.clientWidth + 1), '個股頁判讀提醒被截斷')
  await go(p, '#/help')
  must(want.test(await p.innerText('#hp-vread')), '說明頁沒有判讀提醒')
  const m = await open('#/stock/2330/home', { width: 390, height: 844 }); await waitVal(m)
  must(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '手機個股頁出現水平捲動')
  await m.evaluate(() => { document.getElementById('s-vmore').open = true }) // 判讀說明預設收合（C-36）
  must(want.test(await m.innerText('#s-vread')), '手機個股頁沒有判讀提醒')
})

/* 主選單（C-36 H3）：五項有名稱；資料狀態在說明頁、停用媒體在新聞頁 */
for (const [nm, vp] of [['桌機', { width: 1280, height: 860 }], ['手機 390', { width: 390, height: 844 }], ['手機 320', { width: 320, height: 640 }]]) {
  await check(nm + '：主選單五項都有名稱、不超出；資料狀態併入說明頁；舊連結轉到新聞頁', async () => {
    const p = await open('', vp)
    const r = await p.$$eval('.rail .railbtn', (x) => x.map((e) => { const l = e.querySelector('.lb'), a = e.getBoundingClientRect(), b = l.getBoundingClientRect(); return { t: l.innerText, fit: b.left >= a.left - 0.5 && b.right <= a.right + 0.5 && b.bottom <= a.bottom && a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight } }))
    must(r.map((x) => x.t).join() === '首頁,自選,報告設定,說明,帳號' && r.every((x) => x.fit), JSON.stringify(r))
    await p.click('.railbtn[data-go="#/help"]'); await p.waitForTimeout(300); must(await p.isVisible('#hp-codes') && await p.isVisible('#hp-q') && !(await p.isVisible('#hp-status')), '使用說明')
    await p.click('#hp-tabs [data-go="#/status"]'); await p.waitForTimeout(200)
    must(await p.isVisible('#st-kv') && !(await p.isVisible('#hp-codes')) && !(await p.isVisible('#hp-q')) && /資料計算版本/.test(await p.innerText('#st-kv')), '資料狀態')
    must(await p.$eval('.railbtn[data-go="#/help"]', (e) => e.classList.contains('on')), '說明沒有亮起')
    must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '橫向捲動')
    await p.click('#hp-tabs [data-go="#/help"]'); await p.waitForTimeout(300); must(await p.isVisible('#hp-codes'), '切回說明')
    await go(p, '#/news-settings', 600); must(/#\/news$/.test(p.url()) && await p.isVisible('#n-src'), '舊連結：' + p.url())
    await p.context().close(); return ''
  })
}

await b.close()
for (const e of [...new Set(errs)]) results.push(['FAIL', '瀏覽器錯誤', e])
for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '｜' + note : ''))
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過（' + results.length + ' 項）')
process.exitCode = fail ? 1 : 0
