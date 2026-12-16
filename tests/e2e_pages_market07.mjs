// MARKET-07 15秒分批行情與逐股安全邊際保護，使用合成資料與假時鐘。
// 用 starter 的 kupei.marketLive()（2026-10-28 已同步），dev server 或建置後的 preview 都可以跑。
// BASE=http://127.0.0.1:5401/ KP_FIXTURE=<repo>/tests/fixtures/kupei-data.json node e2e_pages_market07.mjs（SHOTS=<資料夾> 另存 kp-live-*.png）
import { chromium } from 'playwright'
import { routeBackend, seedSession, CORS } from './_kupei_test.mjs'
const BASE = process.env.BASE || 'http://127.0.0.1:5173/'
const SHOTS = process.env.SHOTS || ''
const b = await chromium.launch(process.env.CHR ? { executablePath: process.env.CHR } : {})
const results = [], errs = []
const check = async (name, fn) => { try { const n = await fn(); results.push(['PASS', name, n || '']) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) } }
const must = (c, m) => { if (!c) throw new Error(m) }

const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
const MIS = {
  phase: 'OPEN', stale: false, ttlSeconds: 300,
  markets: { L: { at: `${TODAY}T10:15:00+08:00`, receivedAt: `${TODAY}T02:15:20Z`, source: 'twse' }, O: { at: `${TODAY}T10:14:00+08:00`, receivedAt: `${TODAY}T02:14:30Z`, source: 'tpex' } },
  quotes: { 2330: [1234.5, 12.5, 12345000, '10:15:00'] },
}
const LIVE = (hms = '10:20:30', price = 1500, extra = {}) => ({
  source: 'finmind', phase: 'OPEN', at: `${TODAY}T${hms}+08:00`, fetchedAt: new Date().toISOString(), stale: false, intervalSeconds: 30,
  quotes: { 2330: [price, 20, 9999000, hms], 2317: [null, null, null, hms] }, ...extra,
})
/* 假的後端狀態：live 是物件＝200；{ status, code, retryAfter } ＝錯誤 */
const M = { live: LIVE(), intraday: MIS, calls: [] }
const liveCalls = () => M.calls.filter((c) => c === 'live').length
const misCalls = () => M.calls.filter((c) => c === 'intraday').length

async function open(hash = '', { clock = true, vp = { width: 1280, height: 900 }, seed = {} } = {}) {
  const ctx = await b.newContext({ viewport: vp })
  await routeBackend(ctx)
  await seedSession(ctx, 't-user', { kupei3_watch: JSON.stringify({ groups: [{ id: 1, name: '自選1', ids: ['2330', '2317'] }], cur: 1 }), ...seed })
  await ctx.route(/\/api\/market\/(intraday|live)(\?|$)/, (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const live = new URL(r.url()).pathname.endsWith('/live')
    M.calls.push(live ? 'live' : 'intraday')
    if (!/^Bearer kps_/.test(r.headers().authorization || '')) return route.fulfill({ status: 401, headers: CORS, body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: '需要登入' } }) })
    if (!live) return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(M.intraday) })
    const x = M.live
    if (x.status) {
      const headers = { ...CORS, 'access-control-expose-headers': 'Retry-After', ...(x.retryAfter ? { 'retry-after': String(x.retryAfter) } : {}) }
      return route.fulfill({ status: x.status, headers, body: JSON.stringify({ error: { code: x.code, message: x.code } }) })
    }
    return route.fulfill({ status: 200, headers: { ...CORS, 'cache-control': 'private, no-store' }, body: JSON.stringify(x) })
  })
  await ctx.route(/\/api\/(news|reports)/, (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'NOT_FOUND' } }) }))
  const p = await ctx.newPage()
  if (clock) await p.clock.install()
  p.on('pageerror', (e) => errs.push('JS 錯誤：' + e.message))
  await p.goto(BASE + hash)
  await p.waitForFunction(() => document.getElementById('loading')?.hidden && /\S/.test(document.getElementById('h-upd')?.textContent || '') && document.querySelector('.page.on'), null, { timeout: 40000 })
  await p.waitForTimeout(800)
  return p
}
const go = async (p, h, ms = 1200) => { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(ms) }
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }) }
const upd = (p) => p.innerText('#h-upd')
const ff = async (p, ms) => { await p.clock.fastForward(ms); await p.waitForTimeout(900) }
const setVisible = (p, vis) => p.evaluate((v) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v })
  document.dispatchEvent(new Event('visibilitychange'))
}, vis)
const priceOf = (p, id) => p.$eval(`#h-body td[data-q="${id}"]`, (td) => td.innerText)


const BATCH = (status = 'ok', price = 1500, extra = {}) => LIVE('10:20:30', price, {
  intervalSeconds: 15, stale: true,
  quotes: {2330: [price, 20, 9999000, '10:20:30', status, new Date().toISOString()]},
  ...extra,
});
const quote = async p => (await p.evaluate(async () => (await window.KupeiAPI.req('GET', '/quotes')).data));
await check('15-second poll and same aggregate timestamp receives new stock price', async () => {
  M.live = BATCH(); M.calls = [];
  const p = await open('');
  let q = await quote(p);
  must(q.quotes['2330'].status === 'LIVE' && q.quotes['2330'].price === 1500, 'global stale suppressed good stock');
  must(q.live.interval === 15, 'interval not 15');
  const n = liveCalls();
  M.live = BATCH('ok', 1600);
  await ff(p, 15500);
  q = await quote(p);
  must(liveCalls() === n + 1, 'poll count ' + liveCalls());
  must(q.quotes['2330'].price === 1600, 'same timestamp ignored update');
  must((await priceOf(p,'2330')).includes('1,600'), 'DOM not refreshed');
  must((await upd(p)).includes('15 秒'), 'interval label missing');
  await p.context().close();
});
await check('delayed stock retains price and warning but has no margin', async () => {
  M.live = BATCH('delayed'); const p = await open('');
  const q = await quote(p);
  must(q.quotes['2330'].status === 'DELAYED' && q.quotes['2330'].price === 1500, 'delayed state/price');
  must((await priceOf(p,'2330')).includes('⚠'), 'warning missing');
  must((await p.innerText('[data-m="2330"]')).trim() === '—', 'delayed used in margin');
  await p.context().close();
});
await check('unavailable and omitted stocks never inherit daily price', async () => {
  M.live = BATCH('unavailable'); const p = await open('');
  const q = await quote(p);
  for (const id of ['2330','2317']) {
    must(q.quotes[id].status === 'REALTIME_UNAVAILABLE' && q.quotes[id].price === null, 'fallback quote ' + id);
  }
  must((await p.innerText('[data-m="2330"]')).trim() === '—', 'unavailable margin');
  await p.context().close();
});
await check('unknown state or invalid fetch timestamp fail closed', async () => {
  for (const t of [[1500,20,1,'10:20:30','unknown',new Date().toISOString()], [1500,20,1,'10:20:30','ok','bad']]) {
    M.live = BATCH('ok',1500,{quotes:{2330:t}});
    const p = await open(''); const q = await quote(p);
    must(q.quotes['2330'].price === null, 'malformed quote accepted');
    await p.context().close();
  }
});
await check('stock state change alone refreshes margin; recovery resumes', async () => {
  M.live = BATCH(); const p = await open('');
  const before = await p.innerText('[data-m="2330"]');
  must(before.trim() !== '—', 'good quote should have a margin');
  M.live = BATCH('delayed'); await ff(p,15500);
  must((await p.innerText('[data-m="2330"]')).trim() === '—', 'state change ignored');
  M.live = BATCH(); await ff(p,15500);
  must((await p.innerText('[data-m="2330"]')).trim() === before.trim(), 'margin did not recover');
  await p.context().close();
});
await check('hidden tab stops 15-second polling; return refreshes once', async () => {
  M.live = BATCH(); M.calls=[]; const p=await open(''); const n=liveCalls();
  await setVisible(p,false); await ff(p,31000);
  must(liveCalls()===n, 'hidden requests');
  await setVisible(p,true); await p.waitForTimeout(900);
  must(liveCalls()===n+1,'resume requests');
  await p.context().close();
});

await check('closing snapshot delayed stock also blocks margin', async () => {
  M.live = BATCH('delayed',1500,{phase:'CLOSED',stale:false,closing:true,officialClose:{L:false,O:false}});
  const p=await open(''); const q=await quote(p);
  must(q.quotes['2330'].status==='DELAYED', 'closing ignored per-stock state');
  must((await p.innerText('[data-m="2330"]')).trim()==='—','closing delayed margin');
  M.live = BATCH('ok',1600,{phase:'CLOSED',stale:false,closing:true,officialClose:{L:false,O:false}});
  await ff(p,300500);
  must((await priceOf(p,'2330')).includes('1,600'),'closing same timestamp update lost');
  must((await p.innerText('[data-m="2330"]')).trim()!=='—','closing margin did not recover');
  await p.context().close();
});

// 2026-12-16 正式站實測：後端第 6 欄抓取時間送台北 HH:MM:SS（例 "09:36:45"），不是 ISO
await check('production HH:MM:SS fetch time is accepted (live and closing snapshot)', async () => {
  M.live = BATCH('ok',1500,{quotes:{2330:[1500,20,9999000,'10:20:15','ok','10:20:45'],2317:[98.5,-0.5,1234,'10:19:58','delayed','10:20:45']}});
  let p = await open(''); let q = await quote(p);
  must(q.quotes['2330'].status==='LIVE' && q.quotes['2330'].price===1500, 'HH:MM:SS live rejected');
  must(q.quotes['2330'].fetched_at===`${TODAY}T10:20:45+08:00`, 'fetched_at ' + q.quotes['2330'].fetched_at);
  must(q.quotes['2317'].status==='DELAYED' && q.quotes['2317'].price===98.5, 'HH:MM:SS delayed rejected');
  must((await p.innerText('[data-m="2317"]')).trim()==='—', 'HH:MM:SS delayed used in margin');
  must((await priceOf(p,'2330')).includes('1,500'), 'price not shown');
  must((await p.innerText('[data-m="2330"]')).trim()!=='—', 'margin missing for ok quote');
  await p.context().close();
  M.live = BATCH('ok',1600,{phase:'CLOSED',stale:false,closing:true,officialClose:{L:false,O:false},quotes:{2330:[1600,20,9999000,'13:30:00','ok','13:31:05']}});
  p = await open(''); q = await quote(p);
  must(q.quotes['2330'].price===1600 && q.quotes['2330'].status==='CLOSING', 'closing HH:MM:SS rejected');
  await p.context().close();
  M.live = BATCH('ok',1500,{at:null,quotes:{2330:[1500,20,1,'10:20:30','ok','10:20:45']}});
  p = await open(''); q = await quote(p);
  must(q.quotes['2330'].fetched_at===null, 'unknown source date guessed from current day');
  await p.context().close();
  for (const bad of ['25:00:00','10:61','9:30:00']) {
    M.live = BATCH('ok',1500,{quotes:{2330:[1500,20,1,'10:20:30','ok',bad]}});
    p = await open(''); q = await quote(p);
    must(q.quotes['2330'].price===null, 'malformed fetch time accepted ' + bad);
    await p.context().close();
  }
});

await b.close();
for (const r of results) console.log(...r);
if (errs.length) console.log(...errs);
const fail=results.filter(r=>r[0]==='FAIL').length;
console.log(results.length-fail+'/'+results.length+' passed');
process.exit(fail||errs.length?1:0);
