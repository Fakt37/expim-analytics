// Тестовые данные из задания: справочники, поступления, продажи через имитацию API.
import { openDb, recomputeCogs, tx, type DB } from './db.ts'
import { adapters } from './integrations/marketplaces.ts'
import { syncSales } from './integrations/sync.ts'

export function seed(db: DB) {
  tx(db, () => {
    db.exec(`
      INSERT INTO marketplaces (code, name) VALUES ('ozon', 'Ozon'), ('wb', 'Wildberries');
      INSERT INTO products (id, sku, name) VALUES (1, 'A', 'Товар А'), (2, 'B', 'Товар Б');
      INSERT INTO product_listings (marketplace, external_sku, product_id) VALUES
        ('ozon', 'A-001', 1), ('wb', '123456', 1), ('ozon', 'B-001', 2), ('wb', '654321', 2);
      INSERT INTO purchases (date, product_id, qty, unit_cost) VALUES
        ('2026-12-01', 1, 1, 80000), ('2026-12-03', 1, 3, 100000), ('2026-12-04', 2, 5, 60000);
    `)
    recomputeCogs(db)
  })
  for (const a of Object.values(adapters)) syncSales(db, a.code, a.fetchSales('2026-12-01', '2026-12-31'))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const db = openDb()
  const empty = !(db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n
  if (empty) seed(db)
  console.log(empty ? 'База заполнена тестовыми данными' : 'База уже заполнена')
}
