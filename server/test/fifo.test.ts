import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allocateFifo, type Batch, type SaleLine } from '../fifo.ts'

const batches: Batch[] = [
  { id: 1, productId: 1, date: '2026-12-01', qty: 1, unitCost: 800 },
  { id: 2, productId: 1, date: '2026-12-03', qty: 3, unitCost: 1000 },
  { id: 3, productId: 2, date: '2026-12-04', qty: 5, unitCost: 600 },
]
const sales: SaleLine[] = [
  { id: 10, productId: 1, date: '2026-12-05', qty: 2 },
  { id: 11, productId: 1, date: '2026-12-06', qty: 1 },
  { id: 12, productId: 2, date: '2026-12-07', qty: 2 },
]
const costBySale = (a: ReturnType<typeof allocateFifo>) =>
  a.reduce<Record<number, number>>((m, x) => ({ ...m, [x.saleId]: (m[x.saleId] ?? 0) + x.qty * x.unitCost }), {})

test('данные из задания: себестоимость по FIFO 1800 + 1000 + 1200', () => {
  assert.deepEqual(costBySale(allocateFifo(batches, sales)), { 10: 1800, 11: 1000, 12: 1200 })
})

test('первая продажа берёт 1 шт. из старой партии и 1 шт. из новой', () => {
  const a = allocateFifo(batches, sales).filter((x) => x.saleId === 10)
  assert.deepEqual(a.map((x) => [x.purchaseId, x.qty]), [[1, 1], [2, 1]])
})

test('порядок входа не важен: результат зависит только от дат', () => {
  const shuffled = allocateFifo([...batches].reverse(), [...sales].reverse())
  assert.deepEqual(costBySale(shuffled), costBySale(allocateFifo(batches, sales)))
})

test('поступление задним числом меняет себестоимость более поздних продаж', () => {
  const cheapEarly: Batch = { id: 4, productId: 1, date: '2026-11-30', qty: 2, unitCost: 500 }
  const cost = costBySale(allocateFifo([...batches, cheapEarly], sales))
  assert.equal(cost[10], 1000) // 2 × 500 из партии 30.11
  assert.equal(cost[11], 800) // следующая по очереди партия 01.12
})

test('партия, пришедшая после продажи, этой продаже недоступна; нехватка помечается', () => {
  const a = allocateFifo([{ id: 1, productId: 1, date: '2026-12-10', qty: 5, unitCost: 100 }], [{ id: 1, productId: 1, date: '2026-12-05', qty: 2 }])
  assert.deepEqual(a, [{ saleId: 1, purchaseId: null, qty: 2, unitCost: 0 }])
})
