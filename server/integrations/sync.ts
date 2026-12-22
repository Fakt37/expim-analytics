// Загрузка продаж из площадки: идемпотентно, с обновлением задним числом и журналом.
import { recomputeCogs, tx, type DB } from '../db.ts'
import type { NormalizedSale } from './marketplaces.ts'

export type SyncStats = { fetched: number; inserted: number; updated: number; unchanged: number; skipped: number; unknownSkus: string[] }

export function syncSales(db: DB, marketplace: string, rows: NormalizedSale[]): SyncStats {
  const stats: SyncStats = { fetched: rows.length, inserted: 0, updated: 0, unchanged: 0, skipped: 0, unknownSkus: [] }
  const findProduct = db.prepare('SELECT product_id FROM product_listings WHERE marketplace = ? AND external_sku = ?')
  const findSale = db.prepare('SELECT id, date, product_id, qty, unit_price FROM sales WHERE marketplace = ? AND external_id = ?')
  const insertSale = db.prepare(
    `INSERT INTO sales (date, marketplace, product_id, qty, unit_price, source, external_id) VALUES (?, ?, ?, ?, ?, 'api', ?)`,
  )
  const updateSale = db.prepare(
    `UPDATE sales SET date = ?, product_id = ?, qty = ?, unit_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
  )
  const upsertExpense = db.prepare(
    `INSERT INTO expenses (date, marketplace, product_id, sale_id, type, amount, external_id) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (marketplace, external_id) DO UPDATE SET date = excluded.date, product_id = excluded.product_id,
       sale_id = excluded.sale_id, amount = excluded.amount`,
  )

  return tx(db, () => {
    for (const row of rows) {
      const product = findProduct.get(marketplace, row.externalSku) as { product_id: number } | undefined
      if (!product) {
        stats.skipped++
        stats.unknownSkus.push(row.externalSku)
        continue
      }
      const existing = findSale.get(marketplace, row.externalId) as
        | { id: number; date: string; product_id: number; qty: number; unit_price: number }
        | undefined
      let saleId: number
      if (!existing) {
        saleId = Number(insertSale.run(row.date, marketplace, product.product_id, row.qty, row.unitPrice, row.externalId).lastInsertRowid)
        stats.inserted++
      } else {
        saleId = existing.id
        const changed =
          existing.date !== row.date || existing.product_id !== product.product_id ||
          existing.qty !== row.qty || existing.unit_price !== row.unitPrice
        if (changed) {
          updateSale.run(row.date, product.product_id, row.qty, row.unitPrice, saleId)
          stats.updated++
        } else stats.unchanged++
      }
      for (const e of row.expenses) {
        upsertExpense.run(row.date, marketplace, product.product_id, saleId, e.type, e.amount, `${row.externalId}:${e.type}`)
      }
    }
    recomputeCogs(db)
    db.prepare(
      `INSERT INTO sync_runs (marketplace, fetched, inserted, updated, unchanged, skipped, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(marketplace, stats.fetched, stats.inserted, stats.updated, stats.unchanged, stats.skipped, stats.skipped ? 'warning' : 'ok')
    return stats
  })
}
