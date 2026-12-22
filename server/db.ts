import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allocateFifo, type Batch, type SaleLine } from './fifo.ts'

const here = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_DB = join(here, '..', 'data', 'expim.db')

export type DB = DatabaseSync

export function openDb(path = DEFAULT_DB): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
  db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'))
  return db
}

export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

/** Пересчитывает FIFO целиком. Вызывать в той же транзакции, что и изменение данных. */
export function recomputeCogs(db: DB) {
  const batches = db
    .prepare('SELECT id, product_id AS productId, date, qty, unit_cost AS unitCost FROM purchases')
    .all() as Batch[]
  const sales = db
    .prepare(
      `SELECT s.id, s.product_id AS productId, s.date,
              s.qty - COALESCE((SELECT SUM(r.qty) FROM returns r WHERE r.sale_id = s.id), 0) AS qty
       FROM sales s`,
    )
    .all() as SaleLine[]
  const allocations = allocateFifo(batches, sales)
  db.exec('DELETE FROM cogs_allocations')
  const ins = db.prepare('INSERT INTO cogs_allocations (sale_id, purchase_id, qty, unit_cost) VALUES (?, ?, ?, ?)')
  for (const a of allocations) ins.run(a.saleId, a.purchaseId, a.qty, a.unitCost)
  return allocations.length
}
