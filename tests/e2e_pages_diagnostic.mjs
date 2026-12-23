// C-17③：個股頁評分樹的 K060 投資結構成因、K088 DPO 診斷（節點選用欄位 diagnostic_context，2026-12-04 接線合約）。
// 評分用 fixture；把合約樣本的 K060／K088 節點插進 fixture 公司的第一個大項／第一個中項底下（只改測試回應，不改 fixture 檔）。
// 合約樣本是真實公司資料，不放進本 repo：KP_DIAG_DIR 指到 KuPei_3.x 的
//   Python/kupei_3/market_validation/spec32_rebuild_20261204_011328/diagnostic_ui_contract
// （沒設時試同層資料夾的預設位置；找不到就只跑合成案例，真實樣本那幾項標「略過」）。
// 驗：舊批次缺欄位畫面不變、單／雙主軸、略過與未評估條件、DPO 觸發／未觸發／未評估、金融不適用、
//     分數格與名次不變、惡意文字不執行、形狀不對的欄位丟掉、手機不橫向捲動。不建立帳號。
// BASE=http://127.0.0.1:5173/ node tests/e2e_pages_diagnostic.mjs（SHOTS=<資料夾> 另存截圖）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS, MODE } from './_kupei_test.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const SHOTS = process.env.SHOTS || ''
if (MODE !== 'fixture') { console.log('這組測試只用 fixture（插入合約樣本），請不要設 KUPEI_TEST_SESSION'); process.exit(0) }
const DIAG_DIR = process.env.KP_DIAG_DIR || path.join(here, '../../KuPei_3.x/Python/kupei_3/market_validation/spec32_rebuild_20261204_011328/diagnostic_ui_contract')
const SAMPLE = {}
for (const sid of ['1101', '1108', '1109', '1218', '6908', '8341', '2801']) {
  try { const j = JSON.parse(fs.readFileSync(path.join(DIAG_DIR, sid + '.json'), 'utf8')); if (j.status === 'CONTRACT_FIXTURE_NOT_DELIVERY') SAMPLE[sid] = j.nodes } catch { /* 沒有樣本 */ }
}
const HAS_SAMPLE = Object.keys(SAMPLE).length === 7
// fixture 公司 → 合約樣本公司（fixture 只有 7 家有明細）
const MAP = { 1101: '1101', 2308: '1108', 2317: '1109', 2330: '1218', 2454: '6908', 5274: '2801', 6505: '8341' }
const ZH = { K060: '投資結構偏離', K088: '成本壓力緩衝' }

/** 合約節點 → 明細樹節點（strip=true 模擬舊批次：沒有 diagnostic_context） */
function node(x, strip) {
  const o = { id: x.id, en: x.id, zh: ZH[x.id] || x.id, w: x.id === 'K060' ? 0 : 0.5, p: x.p, s: x.s, st: x.st, r: [], src: [], below: 0, rd: [], diagnostic_zero_weight: x.diagnostic_zero_weight === true, c: [] }
  if (!strip && 'diagnostic_context' in x) o.diagnostic_context = x.diagnostic_context
  return o
}
/** variant：'new'＝帶欄位、'old'＝舊批次、或 (fixtureId) => 節點陣列（合成案例） */
function mutateFor(variant) {
  return (p, body) => {
    const m = /\/details\/(\d{4})\.json$/.exec(p)
    if (!m || !Array.isArray(body)) return body
    let nodes = null
    if (typeof variant === 'function') nodes = variant(m[1])
    else if (MAP[m[1]] && SAMPLE[MAP[m[1]]]) nodes = SAMPLE[MAP[m[1]]].map((x) => node(x, variant === 'old'))
    if (!nodes) return body
    body[0].c[0].c = body[0].c[0].c.concat(nodes)
    return body
  }
}

const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn, need = false) => {
  if (need && !HAS_SAMPLE) { results.push(['SKIP', name, '找不到合約樣本（KP_DIAG_DIR）']); return }
  try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) }
}
const must = (c, m) => { if (!c) throw new Error(m) }

async function open(id, variant, vp = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx, { mutate: mutateFor(variant) }); await seedSession(ctx)
  await ctx.route(/\/api\/(reports|news|market\/intraday|store)/, (route) => {
    const r = route.request(), u = new URL(r.url()).pathname
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (u.startsWith('/api/store')) return route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'nf' } }) })
    const body = u.startsWith('/api/reports') ? (u.endsWith('/requests') ? { requests: [] } : { reports: [] })
      : u.startsWith('/api/news') ? { items: [], fetchedAt: new Date().toISOString(), source: 'google-news-rss' }
      : { phase: 'CLOSED', stale: false, ttlSeconds: 300, markets: { L: null, O: null }, quotes: {} }
    return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(body) })
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(`${id}：JS 錯誤：${e.message}`))
  await p.goto(BASE + `#/stock/${id}/home`)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelectorAll('#s-tree tr').length >= 12, null, { timeout: 40000 })
  await p.click('#s-tabs [data-stab="score"]') // 評分樹在「評分明細」分頁（C-36）
  await p.click('#s-tree tr.lv1 [data-tog]'); await p.waitForSelector('#s-tree tr.lv2 [data-tog]', { timeout: 5000 })
  await p.click('#s-tree tr.lv2 [data-tog]'); await p.waitForSelector('#s-tree tr.lv3', { timeout: 5000 })
  await p.mouse.move(0, 0)
  return p
}
/** 某個 lv3 節點列：分數格、備註文字、是否有 .dx */
const row = (p, fid) => p.evaluate((f) => {
  const tr = [...document.querySelectorAll('#s-tree tr.lv3')].find((x) => x.querySelector('td.c1')?.title === f)
  if (!tr) return null
  const dx = tr.querySelector('.dx')
  return { score: tr.querySelector('td.c2').innerText.trim(), note: tr.querySelector('td.c3').innerText, dx: dx ? dx.innerText : null, kind: dx?.dataset.dx || null, warn: !!tr.querySelector('.dx b.ev') }
}, fid)
/** 整棵樹的分數格＋標題列（比對分數、狀態、名次不變） */
const frame = (p) => p.evaluate(() => ({ c2: [...document.querySelectorAll('#s-tree td.c2')].map((x) => x.innerText.trim()), sub: document.getElementById('s-sub').innerText, title: document.getElementById('s-title').innerText, w: [...document.querySelectorAll('#s-tree td.c1')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()) }))
const shot = async (p, name, fid) => {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await p.evaluate((f) => [...document.querySelectorAll('#s-tree tr.lv3')].find((x) => x.querySelector('td.c1')?.title === f)?.scrollIntoView({ block: 'center' }), fid)
  await p.waitForTimeout(150)
  await p.screenshot({ path: path.join(SHOTS, name) })
}

const has = (s, ...xs) => { for (const x of xs) must(s.includes(x), `缺「${x}」：${s.replace(/\n/g, '⏎')}`) }
const lacks = (s, ...xs) => { for (const x of xs) must(!s.includes(x), `不該有「${x}」：${s.replace(/\n/g, '⏎')}`) }

await check('舊批次（沒有 diagnostic_context）：K060／K088 列照常顯示、沒有診斷段落', async () => {
  const p = await open('2317', 'old')
  const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  must(k60 && k88, '找不到 K060／K088 列')
  must(k60.dx === null && k88.dx === null, '舊批次不該出現診斷段落')
  has(k60.note, '診斷項（權重 0，不計分）'); lacks(k88.note, '未觸發', '未評估', 'DPO')
  await p.context().close()
}, true)

await check('分數格、狀態、權重、總名次與舊批次一致（7 家）', async () => {
  for (const id of Object.keys(MAP)) {
    const a = await open(id, 'old'), fa = await frame(a); await a.context().close()
    const c = await open(id, 'new'), fc = await frame(c); await c.context().close()
    must(JSON.stringify(fa) === JSON.stringify(fc), `${id} 分數或名次不同：${JSON.stringify(fa).slice(0, 200)} ≠ ${JSON.stringify(fc).slice(0, 200)}`)
  }
  return '7 家相同'
}, true)

await check('1101 樣本：K060 方向不一致（規則3）＋略過條件＋未評估條件；K088 未觸發、年增 −8.9%', async () => {
  const p = await open('1101', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k60.dx, '投資結構成因：偏離待查', '規則3：偏離與投入金額方向不一致', '主軸：資本支出｜基準期 2020–2024', '資本支出：偏離 −20.5 個百分點｜投入金額高於基準均值',
    '略過條件：規則4（結構轉換）：缺前年度 K059 分數', '未評估條件：K059 前年度版本分數不可得')
  has(k88.dx, '本期 44.7 天', '前期 49.1 天', '年增 −8.9%', 'DPO 警示：未觸發（年增未超過 15%）', '口徑：本期 應付帳款近五季末平均／近四季營業成本｜前期 應付帳款近五季末平均／近四季營業成本', '不扣分、不影響排名')
  must(await p.evaluate(() => [...document.querySelectorAll('.dx[data-dx="dpo"] span[title="AVG5／cost"]')].length === 2), '口徑原代碼要放滑鼠提示')
  lacks(k88.dx, 'AVG5', 'cost')
  must(!k88.warn, '未觸發不該用警示色')
  await p.context().close()
}, true)

await check('1108 樣本：K060 待分類（規則8，與規則3 區分）；K088 未觸發 +12.4%', async () => {
  const p = await open('2308', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k60.dx, '偏離待查', '規則8：未符合其他分類條件', '偏離 −54.1 個百分點', '投入金額低於基準均值'); lacks(k60.dx, '規則3')
  has(k88.dx, '年增 +12.4%', '未觸發')
  await p.context().close()
}, true)

await check('1109 樣本：K088 DPO 觸發（警示色）＋年增 +17.8%；K060 沒有略過條件時不列該行', async () => {
  const p = await open('2317', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k88.dx, '本期 53.8 天', '前期 45.6 天', '年增 +17.8%', 'DPO 警示：已觸發（年增超過 15%，可能以延長付款支應資金）')
  must(k88.warn, '觸發要用警示色')
  must(k88.score === '71.9', 'K088 分數格：' + k88.score)
  has(k60.dx, '規則3', '未評估條件：K059 前年度版本分數不可得'); lacks(k60.dx, '略過條件')
  await shot(p, 'kp-diag-1109-desktop.png', 'K088')
  await p.context().close()
}, true)

await check('1218 樣本：K060 投入收縮＋低於帳面折舊；K088 未評估（口徑不足），缺值顯示「—」不補 0', async () => {
  const p = await open('2330', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k60.dx, '投資結構成因：投入收縮', '規則6：投入收縮', '資本支出低於帳面折舊')
  has(k88.dx, '本期 —', '前期 31.0 天', '年增 —', 'DPO 警示：未評估（本期與前期都要是應付帳款近五季末平均／近四季營業成本口徑才評估）', '口徑：本期 待查：AVG2／UNKNOWN｜前期 待查：AVG2／cost')
  lacks(k88.dx, '本期 0', '年增 0', '未觸發')
  await p.context().close()
}, true)

await check('6908 樣本：雙主軸逐軸列出（資本支出資料不足、研發結構穩定），不以一軸覆蓋另一軸', async () => {
  const p = await open('2454', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k60.dx, '投資結構成因：未評估：雙主軸資料不足', '雙主軸有一軸資料不足', '主軸：雙主軸（資本支出、研發）',
    '資本支出：未評估：資料不足（規則1：資料不足）｜基準年 2023、2024', '研發：結構穩定（規則7：偏離在 ±5 個百分點內）｜偏離 +0.3 個百分點｜投入金額高於基準均值｜基準年 2022–2024',
    'K059 當期可比分數不可得', 'K059 前年度版本分數不可得')
  has(k88.dx, '本期 29.9 天', '前期 —', '年增 —', '未評估')
  await shot(p, 'kp-diag-6908-desktop.png', 'K060')
  await p.context().close()
}, true)

await check('2801 樣本（金融不適用）：維持「本模型不適用此財報範圍」，沒有診斷段落', async () => {
  const p = await open('5274', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  must(k60.dx === null && k88.dx === null, '金融不適用不該出現診斷段落')
  has(k60.note, '本模型不適用此財報範圍'); has(k88.note, '本模型不適用此財報範圍')
  must(k60.score === 'NA' && k88.score === 'NA', `分數格：${k60.score}／${k88.score}`)
  await p.context().close()
}, true)

await check('8341 樣本：K060 規則8＋低於帳面折舊；K088 未觸發 −2.3%', async () => {
  const p = await open('6505', 'new'); const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  has(k60.dx, '規則8', '資本支出低於帳面折舊'); has(k88.dx, '年增 −2.3%', '未觸發')
  await p.context().close()
}, true)

await check('合成：惡意文字以純文字顯示、不執行', async () => {
  const evil = '<img src=x onerror="window.__dx=1">'
  const p = await open('1101', () => [
    { id: 'K060', en: 'K060', zh: 'x', w: 0, p: '2026Q3', s: null, st: 'DIAGNOSTIC', r: [], src: [], below: 0, rd: [], diagnostic_zero_weight: true, c: [],
      diagnostic_context: { path: evil, baseline_window: [2020, 2021, 2022, 2023, 2024], conclusion: evil, conclusion_rule: evil, skipped_conditions: [evil], unassessed_conditions: [evil],
        paths: { [evil]: { conclusion: evil, conclusion_rule: evil, primary_metric: evil, dev_pp: 1, amount_delta: 1, baseline_years: [2020], skipped_conditions: [evil] }, rd: { conclusion: evil } } } },
    { id: 'K088', en: 'K088', zh: 'y', w: 0.5, p: '2026Q3', s: 50, st: 'TRIAL_SCORE', r: [], src: [], below: 0, rd: [], c: [],
      diagnostic_context: { dpo: 1, dpo_prior: 1, dpo_yoy: 0, dpo_signature: [evil], dpo_prior_signature: [evil], dpo_assessment: evil, dpo_assessment_reason: evil } },
  ])
  const k60 = await row(p, 'K060'), k88 = await row(p, 'K088')
  must(await p.evaluate(() => window.__dx === undefined && !document.querySelector('#s-tree img')), '注入的程式被執行或產生了 img')
  has(k60.dx, evil); has(k88.dx, evil)
  await p.context().close()
})

await check('合成：形狀不對的 diagnostic_context 丟掉或顯示「—」，不報錯', async () => {
  const base = (id, dc) => ({ id, en: id, zh: id, w: 0, p: '2026Q3', s: null, st: 'DIAGNOSTIC', r: [], src: [], below: 0, rd: [], c: [], diagnostic_context: dc })
  const p = await open('1101', () => [
    base('X1', 'string'), base('X2', [1, 2]), base('X3', { foo: 1 }), base('X4', null),
    base('X5', { dpo_assessment: 'NOT_EVALUATED', dpo: '53', dpo_prior: Infinity, dpo_yoy: '0.1', dpo_signature: 'AVG5' }),
    base('X6', { conclusion: '結構穩定', paths: 'capex', baseline_window: 'x', skipped_conditions: 'RULE4' }),
  ])
  for (const f of ['X1', 'X2', 'X3', 'X4']) { const r = await row(p, f); must(r && r.dx === null, `${f} 不該有診斷段落：${JSON.stringify(r)}`) }
  const x5 = await row(p, 'X5'); has(x5.dx, '本期 —', '前期 —', '年增 —', 'DPO 警示：未評估', '口徑：本期 —｜前期 —')
  const x6 = await row(p, 'X6'); has(x6.dx, '投資結構成因：結構穩定', '主軸：—｜基準期 —'); lacks(x6.dx, '略過條件')
  await p.context().close()
})

await check('手機 390 寬：展開含診斷段落的小項不橫向捲動', async () => {
  const p = await open('2454', 'new', { width: 390, height: 844 })
  const k60 = await row(p, 'K060'); must(k60?.dx, '手機沒有診斷段落')
  must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不該橫向捲動')
  await shot(p, 'kp-diag-6908-mobile.png', 'K060')
  const p2 = await open('2317', 'new', { width: 390, height: 844 })
  must(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '1109 手機不該橫向捲動')
  await shot(p2, 'kp-diag-1109-mobile.png', 'K088')
  await p.context().close(); await p2.context().close()
}, true)

await b.close()
if (errs.length) results.push(['FAIL', 'JS 錯誤', errs.slice(0, 3).join('；')])
for (const [s, n, d] of results) console.log(`${s}  ${n}${d ? '　' + d : ''}`)
const fail = results.filter((r) => r[0] === 'FAIL').length, skip = results.filter((r) => r[0] === 'SKIP').length
console.log(`\n${results.length - fail - skip} 通過、${fail} 失敗、${skip} 略過${HAS_SAMPLE ? '' : '（沒有合約樣本）'}`)
process.exit(fail ? 1 : 0)
