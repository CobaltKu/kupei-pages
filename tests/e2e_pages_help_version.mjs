// 說明頁版本文字跟隨 Server 的正式計算版本（CoKu 2026-12-09）：全面切到 V3.0.32、出問題退回 V3.0.31 時，
// 標題、「目前分數為正式計算版本 …」與回測沿用說明都要跟著換，不得殘留寫死的舊版本。
// 用 fixture 並把 head.spec_version 改成指定版本；不建立帳號。測試檔要和 _kupei_test.mjs 放同一個資料夾執行。
// BASE=http://127.0.0.1:5173/ node tests/e2e_pages_help_version.mjs
import { chromium } from 'playwright'
import { routeBackend, seedSession } from './_kupei_test.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }

async function helpText(ver) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
  await routeBackend(ctx, { mutate: (p, j) => { if (j && j.head && j.head.spec_version) j.head.spec_version = ver; return j } })
  await seedSession(ctx)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + '#/help')
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && document.querySelector('.page.on'), null, { timeout: 40000 })
  await p.waitForTimeout(800)
  const t = await p.evaluate(() => document.getElementById('hp-limits')?.innerText || '')
  // 「完整回測版本」那行不要粗體或上色（CoKu 2026-12-09）
  BOLD[ver] = await p.evaluate(() => [...document.querySelectorAll('#hp-limits p')].some((e) => e.textContent.startsWith('完整回測版本') && (e.querySelector('b,strong') || Number(getComputedStyle(e).fontWeight) >= 600)))
  await ctx.close()
  return t
}
const BOLD = {}

const cases = [
  // V3.0.32 已完成完整回測（C-24；CoKu 12/09 核定 K014 降為待複核並揭露）；退回 V3.0.31 以前仍顯示 V3.0.29 回測
  ['V3.0.32', 'V3.0.31', /負債指標.*營收成長.*K019.*同業比較.*獲利回復情境/s, null, 'V3.0.32'],
  ['V3.0.31', 'V3.0.30', /股數依時點面額.*K069：前五期改用年報數字/s, /V3\.0\.31 已調整部分評分規則，尚未重跑回測/, 'V3.0.29'],
  ['V3.0.30', 'V3.0.29', /缺基準日股價時仍計算內在價值/, /V3\.0\.30 評分規則相同，結果沿用/, 'V3.0.29'],
]
for (const [ver, prev, diff, rerun, bt] of cases) {
  await check(`${ver}：說明頁標題、目前版本、前一版差異與回測版本都跟著 ${ver}`, async () => {
    const t = await helpText(ver)
    must(BOLD[ver] === false, '「完整回測版本」不應粗體上色')
    must(t.includes('模型限制與回測結果（規格 ' + ver + '）'), '標題：' + t.slice(0, 60))
    must(t.includes('目前分數為正式計算版本 ' + ver + ' 的模型分數'), '目前版本：' + t.slice(0, 160))
    must(t.includes('與前一版 ' + prev + ' 的主要差異：'), '版本切換：' + t.slice(0, 300))
    must(diff.test(t), '差異：' + t.slice(0, 500))
    if (ver === 'V3.0.32') {
      must(t.includes('年度營收缺值時以公開資訊觀測站年報補值'), '年度補值口徑錯誤')
      must(t.includes('採合併優先，符合條件的個體報表公司可納入比較'), '同業比較口徑錯誤')
      must(!/缺季時以|會計口徑不同的公司不互比/.test(t), '殘留與V32規格不符的摘要')
    }
    if (ver === 'V3.0.31') must(new RegExp('\\n' + ver.replace(/\./g, '\\.') + ' 已調整部分評分規則，尚未重跑回測。\\n').test(t), '重跑說明未獨立成行')
    must(t.includes('完整回測版本：' + bt) && (rerun ? rerun.test(t) : !/尚未重跑回測|結果沿用|是否沿用待確認/.test(t)), '回測版本：' + t.slice(0, 600))
    if (ver !== 'V3.0.32') must(!/負債指標|獲利回復情境/.test(t), '退回舊版仍顯示 V3.0.32 差異')
    must(!t.includes('版本讀取中'), '版本未填入')
    const k014 = /K014 長期債務風險指標（Debt-L）：待複核。方向正確，但未達通過標準。\n/.test(t)
    must(bt === 'V3.0.32' ? k014 && t.indexOf('K012') < t.indexOf('K014') && t.indexOf('K014') < t.indexOf('K010') : !t.includes('K014'), 'K014 揭露與回測版本不符')
    if (bt === 'V3.0.32') must(!/全部通過|完整 PIT/.test(t), 'V3.0.32 回測不得稱全部通過或完整 PIT')
    must(t.includes('完整回測版本：' + bt + '\n') &&/K012 短期競爭力指標（DY-S）：待複核。方向正確，但未達通過標準。\n/.test(t) && /方向相反。使用時請搭配其他資料判讀。\n/.test(t) && /K010 營運品質指標（ROxx-Q）：方向相反。/.test(t), '回測排版：' + t.slice(t.indexOf('完整回測'), t.indexOf('完整回測') + 200))
    must(!/不列入安全邊際與排序|11 個大項|不檢查股價報酬|不是投資建議/.test(t), 'CoKu 12/09 已刪的文字仍在')
  })
}
await check('未知版本：顯示差異待補、回測是否沿用待確認', async () => {
  const t = await helpText('V3.0.99')
  must(t.includes('與前一版的差異待補。') && t.includes('V3.0.99 是否沿用待確認') && t.includes('完整回測版本：V3.0.32'),t.slice(0, 400))
})
await b.close()
for (const e of [...new Set(errs)]) results.push(['FAIL', '瀏覽器錯誤', e])
for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '｜' + note : ''))
const fail = results.filter((r) => r[0] === 'FAIL').length
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過（' + results.length + ' 項）')
process.exit(fail ? 1 : 0)
