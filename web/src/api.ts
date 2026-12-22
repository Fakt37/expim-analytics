export type Alloc = { purchaseId: number | null; purchaseDate: string | null; qty: number; unitCost: number }
export type Sale = {
  id: number; date: string; marketplace: string; marketplaceName: string; productId: number; product: string
  qty: number; netQty: number; unitPrice: number; revenue: number; cogs: number; source: string; externalId: string | null
  allocations: Alloc[]; expenses: { type: ExpenseType; amount: number }[]
}
export type ExpenseType = 'commission' | 'logistics' | 'ads' | 'other'
export type Position = {
  productId: number; product: string; marketplace: string; marketplaceName: string; qty: number
  revenue: number; cogs: number; unknownCostQty: number; commission: number; logistics: number; ads: number; other: number
  expenses: number; profit: number; margin: number
}
export type Report = {
  period: { from: string; to: string }
  totals: {
    revenue: number; profit: number; margin: number; cogs: number; commission: number; logistics: number; ads: number
    other: number; expenses: number; qty: number; salesCount: number; stockValue: number; stockQty: number
  }
  positions: Position[]
  sales: Sale[]
  looseExpenses: { id: number; date: string; marketplace: string; product: string | null; type: ExpenseType; amount: number }[]
  stock: { productId: number; product: string; qty: number; value: number; batches: { id: number; date: string; left: number; unitCost: number }[] }[]
  purchases: { id: number; date: string; productId: number; product: string; qty: number; unitCost: number }[]
  products: { id: number; name: string; sku: string }[]
  warnings: string[]
}
export type SyncRun = { id: number; marketplace: string; started_at: string; fetched: number; inserted: number; updated: number; unchanged: number; skipped: number; status: string }

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { 'content-type': 'application/json' }, ...init })
  const body = await res.json()
  if (!res.ok) throw new Error(body.error ?? 'Ошибка запроса')
  return body as T
}

export const api = {
  report: (from: string, to: string) => call<Report>(`/api/report?from=${from}&to=${to}`),
  addPurchase: (b: object) => call<{ id: number }>('/api/purchases', { method: 'POST', body: JSON.stringify(b) }),
  addSale: (b: object) => call<{ id: number }>('/api/sales', { method: 'POST', body: JSON.stringify(b) }),
  remove: (kind: 'purchase' | 'sale', id: number) => call(`/api/${kind}/${id}`, { method: 'DELETE' }),
  sync: () => call<Record<string, { fetched: number; inserted: number; updated: number; unchanged: number; skipped: number }>>('/api/sync', { method: 'POST', body: '{}' }),
  syncRuns: () => call<SyncRun[]>('/api/sync-runs'),
}

const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
/** Копейки → «6 900 ₽». */
export const money = (kop: number, sign = false) => `${sign && kop > 0 ? '+' : ''}${kop < 0 ? '−' : ''}${rub.format(Math.abs(kop) / 100)} ₽`
export const num = (kop: number) => rub.format(kop / 100)
export const pct = (v: number) => `${v.toLocaleString('ru-RU')}%`
export const dm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '—')
export const EXPENSE_LABEL: Record<ExpenseType, string> = { commission: 'Комиссии', logistics: 'Логистика', ads: 'Реклама', other: 'Прочее' }
