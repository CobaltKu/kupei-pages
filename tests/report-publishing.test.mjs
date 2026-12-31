// REPORT-05 四個端點的轉接層（src/report-publishing.ts）：用真正的 starter 配假的 fetch，不連網。
// 跑法：node --test tests/report-publishing.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createKupeiClient } from '../src/kupei-client.ts'
import { createReportPublishing } from '../src/report-publishing.ts'

const ROOT = 'https://example.test'
const BASES = { 無斜線: ROOT, 一個斜線: ROOT + '/', 重複斜線: ROOT + '///', 子路徑加斜線: ROOT + '/sub/' }
const CALLS = {
  overview: [(p) => p.overview(), 'GET', '/api/reports/overview', undefined],
  autoPublish: [(p) => p.autoPublish(), 'GET', '/api/reports/auto-publish', undefined],
  setAutoPublish: [(p) => p.setAutoPublish(true, 4), 'PUT', '/api/reports/auto-publish', { enabled: true, baseVersion: 4 }],
  rollback: [(p) => p.rollback('2330', '2026Q3', 2, 3), 'POST', '/api/reports/2330/2026Q3/rollback', { rev: 2, expectedCurrent: 3 }],
}
/** reply(次數) → Response；和 bridge 一樣把同一個 base 原樣交給 starter 與 redirectPublishing */
function setup(base, reply = () => Response.json({ ok: 1, reports: [] }), loggedIn = true) {
  const store = new Map([['kupei:session', JSON.stringify({ token: 'kps_mock_1', username: 't-user', expiresAt: new Date(Date.now() + 864e5).toISOString() })]])
  if (!loggedIn) store.clear()
  const sent = [], sessions = []
  const client = createKupeiClient({
    baseUrl: base, token: '', onSessionChange: (s) => sessions.push(s),
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
    fetch: async (url, init) => { sent.push({ url: String(url), ...init }); return reply(sent.length) },
  })
  return { client, api: createReportPublishing(client), sent, sessions, store }
}
const fail = (status, code, headers) => Response.json({ error: { code, message: code } }, { status, headers })

for (const [label, base] of Object.entries(BASES)) for (const [name, [run, method, path, body]] of Object.entries(CALLS)) {
  test(`${name}：base ${label}，網址、方法、body、登入標頭正確`, async () => {
    const { api, sent } = setup(base); assert.deepEqual(await run(api), name === 'overview' ? { reports: [] } : { ok: 1, reports: [] }); assert.equal(sent.length, 1)
    assert.equal(sent[0].url, base.replace(/\/+$/, '') + path); assert.equal(sent[0].method, method)
    assert.deepEqual(sent[0].body === undefined ? undefined : JSON.parse(sent[0].body), body)
    assert.equal(new Headers(sent[0].headers).get('Authorization'), 'Bearer kps_mock_1')
  })
}
for (const [label, base] of Object.entries(BASES)) {
  test(`base ${label}：401 清掉登入；429 時 GET 重試一次且仍是正式網址，寫入不重送`, async () => {
    for (const [run] of Object.values(CALLS)) {
      const s = setup(base, () => fail(401, 'UNAUTHENTICATED')); await assert.rejects(run(s.api), { status: 401 }); assert.equal(s.sent.length, 1); assert.equal(s.client.getSession(), null); assert.deepEqual(s.sessions, [null])
    }
    for (const [run, method, path] of Object.values(CALLS)) {
      const s = setup(base, (n) => (n === 1 ? fail(429, 'RATE_LIMITED', { 'Retry-After': '0' }) : Response.json({ ok: 1, reports: [] })))
      if (method === 'GET') await run(s.api); else await assert.rejects(run(s.api), { status: 429 })
      assert.deepEqual(s.sent.map((x) => x.url), Array(method === 'GET' ? 2 : 1).fill(base.replace(/\/+$/, '') + path))
    }
  })
  test(`base ${label}：一般報告請求不受轉接影響`, async () => {
    const { client, sent } = setup(base); await client.report('2330', '2026Q3', 2); assert.equal(sent[0].url, base.replace(/\/+$/, '') + '/api/reports/2330/2026Q3/2')
  })
}

test('四方法未登入不送請求', async () => {
  for (const [run] of Object.values(CALLS)) {
    const s = setup(ROOT, undefined, false)
    await assert.rejects(run(s.api), { status: 401 })
    assert.equal(s.sent.length, 0)
  }
})
test('409保留details且不重送寫入', async () => {
  for (const key of ['setAutoPublish', 'rollback']) {
    const details = { reason: 'CURRENT_CHANGED', current: 8 }
    const s = setup(ROOT, () => Response.json({ error: { code: 'VERSION_CONFLICT', message: 'conflict', details } }, { status: 409 }))
    await assert.rejects(CALLS[key][0](s.api), e => e.status === 409 && JSON.stringify(e.details) === JSON.stringify(details))
    assert.equal(s.sent.length, 1)
  }
})
