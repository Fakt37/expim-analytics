import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../db.ts'
import { seed } from '../seed.ts'
import { buildReport } from '../report.ts'
import { addSale, addPurchase, ValidationError } from '../operations.ts'
import { ozon } from '../integrations/marketplaces.ts'
import { syncSales } from '../integrations/sync.ts'

const fresh = () => {
  const db = openDb(':memory:')
  seed(db)
  return db
}
const R = 100 // копеек в рубле

test('отчёт по данным задания: выручка 6900, себестоимость 4000, расходы 1290, прибыль 1610', () => {
  const { totals } = buildReport(fresh(), '2026-12-01', '2026-12-07')
  assert.equal(totals.revenue, 6900 * R)
  assert.equal(totals.cogs, 4000 * R)
  assert.equal(totals.expenses, 1290 * R)
  assert.equal(totals.profit, 1610 * R)
  assert.equal(totals.margin, 23.3)
  assert.equal(totals.stockValue, 2800 * R)
})

test('прибыль по позициям: А·Ozon 650, А·WB 200, Б·Ozon 760', () => {
  const { positions } = buildReport(fresh(), '2026-12-01', '2026-12-07')
  const get = (p: string, m: string) => positions.find((x) => x.product === p && x.marketplace === m)!.profit / R
  assert.equal(get('Товар А', 'ozon'), 650)
  assert.equal(get('Товар А', 'wb'), 200)
  assert.equal(get('Товар Б', 'ozon'), 760)
})

test('фильтр периода: 05.12 – 05.12 видит только первую продажу, остатки на 05.12', () => {
  const r = buildReport(fresh(), '2026-12-05', '2026-12-05')
  assert.equal(r.totals.revenue, 3000 * R)
  assert.equal(r.totals.profit, 650 * R)
  assert.equal(r.stock.find((s) => s.product === 'Товар А')!.qty, 2)
})

test('новая продажа пересчитывает FIFO и остатки', () => {
  const db = fresh()
  addSale(db, { date: '2026-12-07', marketplace: 'wb', productId: 2, qty: 3, unitPrice: 1100, commission: 100 })
  const r = buildReport(db, '2026-12-01', '2026-12-07')
  assert.equal(r.totals.cogs, (4000 + 1800) * R)
  assert.equal(r.stock.find((s) => s.product === 'Товар Б')!.qty, 0)
})

test('повторная загрузка тех же операций ничего не дублирует, изменение задним числом обновляется', () => {
  const db = fresh()
  const again = syncSales(db, 'ozon', ozon.fetchSales('2026-12-01', '2026-12-31'))
  assert.deepEqual([again.inserted, again.updated, again.unchanged], [0, 0, 2])

  const changed = ozon.fetchSales('2026-12-01', '2026-12-31').map((s) => (s.externalId === 'OZ-0001-1' ? { ...s, qty: 1 } : s))
  const upd = syncSales(db, 'ozon', changed)
  assert.equal(upd.updated, 1)
  assert.equal(buildReport(db, '2026-12-01', '2026-12-07').totals.revenue, (6900 - 1500) * R)
})

test('неверный ввод отклоняется', () => {
  const db = fresh()
  assert.throws(() => addPurchase(db, { date: '2026-13-45', productId: 1, qty: 1, unitCost: 10 }), ValidationError)
  assert.throws(() => addSale(db, { date: '2026-12-08', marketplace: 'wb', productId: 1, qty: 0, unitPrice: 10 }), ValidationError)
})
