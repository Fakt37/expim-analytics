import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DB } from './db.ts'
import { stockByBatch, type Allocation, type Batch } from './fifo.ts'

const REPORT_SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'report.sql'), 'utf8')

export type Position = {
  productId: number; product: string; marketplace: string; marketplaceName: string
  qty: number; revenue: number; cogs: number; unknownCostQty: number
  commission: number; logistics: number; ads: number; other: number; profit: number
}

const margin = (profit: number, revenue: number) => (revenue ? Math.round((profit / revenue) * 1000) / 10 : 0)

export function buildReport(db: DB, from: string, to: string) {
  const positions = (db.prepare(REPORT_SQL).all({ from, to }) as Position[]).map((p) => ({
    ...p,
    expenses: p.commission + p.logistics + p.ads + p.other,
    margin: margin(p.profit, p.revenue),
  }))

  const sum = (k: keyof Position) => positions.reduce((s, p) => s + (p[k] as number), 0)
  const revenue = sum('revenue')
  const profit = sum('profit')

  // Детализация: каждая продажа периода со списанием по партиям и расходами.
  const sales = db
    .prepare(
      `SELECT s.id, s.date, s.marketplace, m.name AS marketplaceName, s.product_id AS productId, p.name AS product,
              s.qty, s.unit_price AS unitPrice, s.source, s.external_id AS externalId,
              s.qty - COALESCE((SELECT SUM(r.qty) FROM returns r WHERE r.sale_id = s.id), 0) AS netQty
       FROM sales s JOIN products p ON p.id = s.product_id JOIN marketplaces m ON m.code = s.marketplace
       WHERE s.date BETWEEN ? AND ? ORDER BY s.date, s.id`,
    )
    .all(from, to) as Record<string, any>[]
  const allocStmt = db.prepare(
    `SELECT a.purchase_id AS purchaseId, pu.date AS purchaseDate, a.qty, a.unit_cost AS unitCost
     FROM cogs_allocations a LEFT JOIN purchases pu ON pu.id = a.purchase_id WHERE a.sale_id = ? ORDER BY pu.date, a.id`,
  )
  const expStmt = db.prepare('SELECT type, amount FROM expenses WHERE sale_id = ? ORDER BY id')
  for (const s of sales) {
    s.revenue = s.netQty * s.unitPrice
    s.allocations = allocStmt.all(s.id)
    s.cogs = (s.allocations as any[]).reduce((t, a) => t + a.qty * a.unitCost, 0)
    s.expenses = expStmt.all(s.id)
  }
  const looseExpenses = db
    .prepare(
      `SELECT e.id, e.date, e.marketplace, p.name AS product, e.type, e.amount FROM expenses e
       LEFT JOIN products p ON p.id = e.product_id
       WHERE e.sale_id IS NULL AND e.date BETWEEN ? AND ? ORDER BY e.date`,
    )
    .all(from, to)

  // Остатки на конец периода по FIFO.
  const batches = db
    .prepare('SELECT id, product_id AS productId, date, qty, unit_cost AS unitCost FROM purchases WHERE date <= ?')
    .all(to) as Batch[]
  const allocations = db
    .prepare('SELECT sale_id AS saleId, purchase_id AS purchaseId, qty, unit_cost AS unitCost FROM cogs_allocations')
    .all() as Allocation[]
  const soldBefore = new Set(
    (db.prepare('SELECT id FROM sales WHERE date <= ?').all(to) as { id: number }[]).map((r) => r.id),
  )
  const products = db.prepare('SELECT id, name, sku FROM products ORDER BY name').all() as { id: number; name: string; sku: string }[]
  const left = stockByBatch(batches, allocations, soldBefore)
  const stock = products.map((p) => {
    const b = left.filter((x) => x.productId === p.id)
    return {
      productId: p.id,
      product: p.name,
      qty: b.reduce((t, x) => t + x.left, 0),
      value: b.reduce((t, x) => t + x.left * x.unitCost, 0),
      batches: b.map((x) => ({ id: x.id, date: x.date, left: x.left, unitCost: x.unitCost })),
    }
  })

  const purchases = db
    .prepare(
      `SELECT pu.id, pu.date, pu.product_id AS productId, p.name AS product, pu.qty, pu.unit_cost AS unitCost
       FROM purchases pu JOIN products p ON p.id = pu.product_id WHERE pu.date BETWEEN ? AND ? ORDER BY pu.date, pu.id`,
    )
    .all(from, to)

  const unknownCostQty = sum('unknownCostQty')
  const warnings: string[] = []
  if (unknownCostQty > 0) warnings.push(`Продано ${unknownCostQty} шт. без остатка на складе: себестоимость этих штук неизвестна, прибыль завышена.`)
  const syncWarn = db.prepare(`SELECT marketplace, skipped FROM sync_runs WHERE status = 'warning' ORDER BY id DESC LIMIT 3`).all() as any[]
  for (const w of syncWarn) warnings.push(`Загрузка ${w.marketplace}: пропущено ${w.skipped} строк с неизвестным артикулом.`)

  return {
    period: { from, to },
    totals: {
      revenue, profit, margin: margin(profit, revenue),
      cogs: sum('cogs'), commission: sum('commission'), logistics: sum('logistics'), ads: sum('ads'), other: sum('other'),
      expenses: sum('commission') + sum('logistics') + sum('ads') + sum('other'),
      qty: sum('qty'), salesCount: sales.length,
      stockValue: stock.reduce((t, s) => t + s.value, 0), stockQty: stock.reduce((t, s) => t + s.qty, 0),
    },
    positions, sales, looseExpenses, stock, purchases, products, warnings,
  }
}
