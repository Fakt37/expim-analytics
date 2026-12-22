import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDb } from '../db.ts'
import { seed } from '../seed.ts'

const SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'reconciliation.sql'), 'utf8')

test('сверка с выплатами: Ozon начислил на 50 ₽ меньше ожидаемого, WB совпал', () => {
  const db = openDb(':memory:')
  seed(db)
  // Ожидаемо: Ozon 5 400 − 990 = 4 410 ₽, WB 1 500 − 300 = 1 200 ₽.
  db.prepare(`INSERT INTO payouts (marketplace, period_from, period_to, amount, external_id) VALUES (?, ?, ?, ?, ?)`)
    .run('ozon', '2026-12-01', '2026-12-07', 436000, 'OZ-REP-1')
  db.prepare(`INSERT INTO payouts (marketplace, period_from, period_to, amount, external_id) VALUES (?, ?, ?, ?, ?)`)
    .run('wb', '2026-12-01', '2026-12-07', 120000, 'WB-REP-1')
  const rows = db.prepare(SQL).all({ from: '2026-12-01', to: '2026-12-07' }) as { marketplace: string; expected: number; payout: number; difference: number }[]
  const by = Object.fromEntries(rows.map((r) => [r.marketplace, r]))
  assert.equal(by.ozon.expected, 441000)
  assert.equal(by.ozon.difference, -5000)
  assert.equal(by.wb.difference, 0)
})
