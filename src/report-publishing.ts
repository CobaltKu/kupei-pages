/*
 * 報告自動發布與跨公司清單的 client 擴充（REPORT-05，契約 2026-12-27 定稿）。
 * 後端的 starter（kupei-client.ts）整檔覆蓋更新、不手改，也沒有通用的請求方法，所以這四個端點放在這裡：
 * 借 starter 既有的 report()（GET）與 requestReport()（POST）送出，在 bridge 給 starter 的 fetch 包裝裡換成真正的端點。
 * 登入狀態、逾時、限流重試（只有 GET）、401 清 session、錯誤形狀都由 starter 處理，本檔不接觸登入憑證。
 * 日後 starter 納入同樣的方法時，改用 starter 並刪掉本檔。
 */
import type { createKupeiClient } from './kupei-client'

type Client = Pick<ReturnType<typeof createKupeiClient>, 'report' | 'requestReport'>
interface Target { method: string; path: string; body?: unknown }

const PREFIX = 'x-publishing-'
const pending = new Map<string, Target>()
let seq = 0

/** 後端網址去掉尾端斜線：規則必須和 starter 的 createKupeiClient 相同，否則認不出佔位請求 */
const trimBase = (base: string) => base.replace(/\/+$/, '')

/** 給 fetch 包裝用：是本檔的佔位請求就換成真正的端點，其他請求原樣回傳 */
export function redirectPublishing(base: string, url: string, init?: RequestInit): [string, RequestInit | undefined] {
  const root = trimBase(base)
  const m = url.startsWith(`${root}/api/reports/${PREFIX}`) ? /\/(x-publishing-\d+)\//.exec(url) : null
  if (!m) return [url, init]
  const t = pending.get(m[1])
  if (!t) throw new Error('publishing: 沒有對應的請求')
  return [root + t.path, { ...init, method: t.method, body: t.body === undefined ? undefined : JSON.stringify(t.body) }]
}

export function createReportPublishing(client: Client) {
  async function call(t: Target): Promise<unknown> {
    const id = PREFIX + ++seq
    pending.set(id, t)
    // 寫入一定走 requestReport：starter 只對 GET 自動重試，寫入不會被重送
    try { return await (t.method === 'GET' ? client.report(id, '-', 1) : client.requestReport(id, '-')) } finally { pending.delete(id) }
  }
  const seg = encodeURIComponent
  return {
    /** 每家現行版一筆＋最近一次未上架原因；形狀由呼叫端驗證 */
    overview: () => call({ method: 'GET', path: '/api/reports/overview' }),
    /** { enabled, pilotCodes, version, updatedAt, updatedBy } */
    autoPublish: () => call({ method: 'GET', path: '/api/reports/auto-publish' }),
    /** baseVersion 不符 409 */
    setAutoPublish: (enabled: boolean, baseVersion: number) => call({ method: 'PUT', path: '/api/reports/auto-publish', body: { enabled, baseVersion } }),
    /** expectedCurrent＝畫面上看到的現行版 rev，已被別人換掉就 409 */
    rollback: (code: string, period: string, rev: number, expectedCurrent: number) =>
      call({ method: 'POST', path: `/api/reports/${seg(code)}/${seg(period)}/rollback`, body: { rev, expectedCurrent } }),
  }
}
