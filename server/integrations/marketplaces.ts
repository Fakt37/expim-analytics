// Адаптеры площадок: каждый приводит ответ своего API к общему формату.
// Новая площадка = новый адаптер + строка в marketplaces, ядро не меняется.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const mockDir = join(dirname(fileURLToPath(import.meta.url)), 'mock')
const rub = (v: number) => Math.round(v * 100)

export type ExpenseType = 'commission' | 'logistics' | 'ads' | 'other'
export type NormalizedSale = {
  externalId: string
  date: string
  externalSku: string
  qty: number
  unitPrice: number // копейки
  expenses: { type: ExpenseType; amount: number }[]
}

export type MarketplaceAdapter = {
  code: string
  /** В реальной версии здесь HTTP-запрос к API с пагинацией и ретраями. */
  fetchSales(from: string, to: string, mock?: unknown): NormalizedSale[]
}

type OzonMock = { postings: { posting_number: string; date: string; offer_id: string; quantity: number; price: number; services: Record<string, number> }[] }
type WbMock = { rows: { srid: string; sale_dt: string; nm_id: number; quantity: number; retail_price: number; commission_rub: number; delivery_rub: number; ads_rub: number }[] }

const readMock = (name: string) => JSON.parse(readFileSync(join(mockDir, name), 'utf8'))
const inPeriod = (d: string, from: string, to: string) => d >= from && d <= to

export const ozon: MarketplaceAdapter = {
  code: 'ozon',
  fetchSales(from, to, mock) {
    const data = (mock ?? readMock('ozon.json')) as OzonMock
    return data.postings
      .filter((p) => inPeriod(p.date, from, to))
      .map((p) => ({
        externalId: p.posting_number,
        date: p.date,
        externalSku: p.offer_id,
        qty: p.quantity,
        unitPrice: rub(p.price),
        expenses: Object.entries(p.services).map(([type, amount]) => ({
          type: (['commission', 'logistics', 'ads'].includes(type) ? type : 'other') as ExpenseType,
          amount: rub(amount),
        })),
      }))
  },
}

export const wb: MarketplaceAdapter = {
  code: 'wb',
  fetchSales(from, to, mock) {
    const data = (mock ?? readMock('wb.json')) as WbMock
    return data.rows
      .filter((r) => inPeriod(r.sale_dt, from, to))
      .map((r) => ({
        externalId: r.srid,
        date: r.sale_dt,
        externalSku: String(r.nm_id),
        qty: r.quantity,
        unitPrice: rub(r.retail_price),
        expenses: [
          { type: 'commission' as const, amount: rub(r.commission_rub) },
          { type: 'logistics' as const, amount: rub(r.delivery_rub) },
          { type: 'ads' as const, amount: rub(r.ads_rub) },
        ],
      }))
  },
}

export const adapters: Record<string, MarketplaceAdapter> = { ozon, wb }
