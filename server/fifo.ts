// Себестоимость по FIFO. Чистая функция без базы: её проверяют тесты.

export type Batch = { id: number; productId: number; date: string; qty: number; unitCost: number }
export type SaleLine = { id: number; productId: number; date: string; qty: number }
/** purchaseId = null: остатка не хватило, себестоимость этой части неизвестна. */
export type Allocation = { saleId: number; purchaseId: number | null; qty: number; unitCost: number }

const byDateThenId = (a: { date: string; id: number }, b: { date: string; id: number }) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id

/**
 * Списывает продажи с партий в порядке поступления.
 * Партия доступна продаже, только если поступила не позже даты продажи.
 * Порядок входа не важен: всё сортируется по дате, поэтому данные задним числом
 * дают тот же результат, что и пришедшие вовремя.
 */
export function allocateFifo(batches: Batch[], sales: SaleLine[]): Allocation[] {
  const result: Allocation[] = []
  const productIds = new Set([...batches, ...sales].map((x) => x.productId))

  for (const productId of productIds) {
    const queue = batches
      .filter((b) => b.productId === productId)
      .sort(byDateThenId)
      .map((b) => ({ ...b, left: b.qty }))
    const productSales = sales.filter((s) => s.productId === productId && s.qty > 0).sort(byDateThenId)

    let head = 0
    for (const sale of productSales) {
      let need = sale.qty
      while (need > 0 && head < queue.length && queue[head].date <= sale.date) {
        const batch = queue[head]
        const take = Math.min(batch.left, need)
        result.push({ saleId: sale.id, purchaseId: batch.id, qty: take, unitCost: batch.unitCost })
        batch.left -= take
        need -= take
        if (batch.left === 0) head++
      }
      if (need > 0) result.push({ saleId: sale.id, purchaseId: null, qty: need, unitCost: 0 })
    }
  }
  return result
}

/** Остатки по партиям на дату: поступило до даты минус списано продажами до даты. */
export function stockByBatch(batches: Batch[], allocations: Allocation[], soldBefore: Set<number>) {
  const used = new Map<number, number>()
  for (const a of allocations) {
    if (a.purchaseId !== null && soldBefore.has(a.saleId)) {
      used.set(a.purchaseId, (used.get(a.purchaseId) ?? 0) + a.qty)
    }
  }
  return batches
    .map((b) => ({ ...b, left: b.qty - (used.get(b.id) ?? 0) }))
    .filter((b) => b.left > 0)
}
