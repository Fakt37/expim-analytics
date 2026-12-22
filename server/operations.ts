// Ручной ввод операций. После каждой записи FIFO пересчитывается в той же транзакции.
import { recomputeCogs, tx, type DB } from './db.ts'

export class ValidationError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const toKop = (v: unknown, field: string) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) throw new ValidationError(`${field}: нужно неотрицательное число`)
  return Math.round(n * 100)
}
const toQty = (v: unknown) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError('Количество: нужно целое число больше нуля')
  return n
}
const checkDate = (v: unknown) => {
  if (typeof v !== 'string' || !DATE.test(v) || Number.isNaN(Date.parse(v))) throw new ValidationError('Дата: формат ГГГГ-ММ-ДД')
  return v
}
const checkProduct = (db: DB, id: unknown) => {
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(Number(id))) throw new ValidationError('Товар не найден')
  return Number(id)
}

export function addPurchase(db: DB, body: any) {
  const row = [checkDate(body.date), checkProduct(db, body.productId), toQty(body.qty), toKop(body.unitCost, 'Цена закупки')] as const
  return tx(db, () => {
    const id = Number(db.prepare('INSERT INTO purchases (date, product_id, qty, unit_cost) VALUES (?, ?, ?, ?)').run(...row).lastInsertRowid)
    recomputeCogs(db)
    return { id }
  })
}

export function addSale(db: DB, body: any) {
  const date = checkDate(body.date)
  const productId = checkProduct(db, body.productId)
  const marketplace = String(body.marketplace)
  if (!db.prepare('SELECT 1 FROM marketplaces WHERE code = ?').get(marketplace)) throw new ValidationError('Площадка не найдена')
  const qty = toQty(body.qty)
  const price = toKop(body.unitPrice, 'Цена продажи')
  const expenses = (['commission', 'logistics', 'ads'] as const)
    .map((type) => ({ type, amount: body[type] === '' || body[type] == null ? 0 : toKop(body[type], 'Расход') }))
    .filter((e) => e.amount > 0)
  return tx(db, () => {
    const id = Number(
      db.prepare('INSERT INTO sales (date, marketplace, product_id, qty, unit_price) VALUES (?, ?, ?, ?, ?)')
        .run(date, marketplace, productId, qty, price).lastInsertRowid,
    )
    const ins = db.prepare('INSERT INTO expenses (date, marketplace, product_id, sale_id, type, amount) VALUES (?, ?, ?, ?, ?, ?)')
    for (const e of expenses) ins.run(date, marketplace, productId, id, e.type, e.amount)
    recomputeCogs(db)
    return { id }
  })
}

export function deleteOperation(db: DB, kind: string, id: number) {
  const table = kind === 'purchase' ? 'purchases' : kind === 'sale' ? 'sales' : null
  if (!table) throw new ValidationError('Неизвестный тип операции')
  return tx(db, () => {
    const r = db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id)
    recomputeCogs(db)
    return { deleted: Number(r.changes) }
  })
}
