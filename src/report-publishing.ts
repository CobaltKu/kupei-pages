/** REPORT-05 bridge adapter. Official starter source: PR10 12453bdd. */
import type { createKupeiClient } from './kupei-client'
type Client = Pick<ReturnType<typeof createKupeiClient>, 'reportPublishing'>
export function createReportPublishing(client: Client) {
  const api = client.reportPublishing
  return {
    overview: async () => ({ reports: await api.overview() }),
    autoPublish: () => api.autoPublish(),
    setAutoPublish: (enabled: boolean, baseVersion: number) => api.setAutoPublish({ enabled, baseVersion }),
    rollback: (code: string, period: string, rev: number, expectedCurrent: number) => api.rollback(code, period, { rev, expectedCurrent }),
  }
}
