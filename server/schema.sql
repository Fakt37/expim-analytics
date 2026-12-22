-- Деньги храним в копейках (INTEGER), даты в ISO (YYYY-MM-DD).

-- Справочник товаров: один товар — одна строка, независимо от площадок.
CREATE TABLE IF NOT EXISTS products (
  id    INTEGER PRIMARY KEY,
  sku   TEXT NOT NULL UNIQUE,          -- внутренний артикул
  name  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplaces (
  code  TEXT PRIMARY KEY,              -- 'ozon', 'wb'; новая площадка = новая строка
  name  TEXT NOT NULL
);

-- У одного товара на разных площадках свои идентификаторы.
CREATE TABLE IF NOT EXISTS product_listings (
  marketplace   TEXT NOT NULL REFERENCES marketplaces(code),
  external_sku  TEXT NOT NULL,         -- offer_id Ozon, nmId WB
  product_id    INTEGER NOT NULL REFERENCES products(id),
  PRIMARY KEY (marketplace, external_sku)
);

-- Поступления = партии для FIFO.
CREATE TABLE IF NOT EXISTS purchases (
  id          INTEGER PRIMARY KEY,
  date        TEXT NOT NULL,
  product_id  INTEGER NOT NULL REFERENCES products(id),
  qty         INTEGER NOT NULL CHECK (qty > 0),
  unit_cost   INTEGER NOT NULL CHECK (unit_cost >= 0),
  created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Продажи. external_id + marketplace дают идемпотентную загрузку из API.
CREATE TABLE IF NOT EXISTS sales (
  id           INTEGER PRIMARY KEY,
  date         TEXT NOT NULL,
  marketplace  TEXT NOT NULL REFERENCES marketplaces(code),
  product_id   INTEGER NOT NULL REFERENCES products(id),
  qty          INTEGER NOT NULL CHECK (qty > 0),
  unit_price   INTEGER NOT NULL CHECK (unit_price >= 0),
  source       TEXT NOT NULL DEFAULT 'manual',   -- manual | api
  external_id  TEXT,
  updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (marketplace, external_id)
);

CREATE TABLE IF NOT EXISTS returns (
  id           INTEGER PRIMARY KEY,
  sale_id      INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  qty          INTEGER NOT NULL CHECK (qty > 0),
  external_id  TEXT,
  UNIQUE (sale_id, external_id)
);

-- Расходы площадок. sale_id заполнен, если расход относится к конкретной продаже.
CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY,
  date         TEXT NOT NULL,
  marketplace  TEXT NOT NULL REFERENCES marketplaces(code),
  product_id   INTEGER REFERENCES products(id),
  sale_id      INTEGER REFERENCES sales(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('commission', 'logistics', 'ads', 'other')),
  amount       INTEGER NOT NULL,
  external_id  TEXT,
  UNIQUE (marketplace, external_id)
);

-- Результат FIFO: какая продажа из какой партии списала сколько штук.
-- Полностью пересчитывается после любого изменения (данные могут прийти задним числом).
-- purchase_id = NULL означает нехватку остатка: продано больше, чем было на складе.
CREATE TABLE IF NOT EXISTS cogs_allocations (
  id           INTEGER PRIMARY KEY,
  sale_id      INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  purchase_id  INTEGER REFERENCES purchases(id) ON DELETE CASCADE,
  qty          INTEGER NOT NULL CHECK (qty > 0),
  unit_cost    INTEGER NOT NULL
);

-- Выплаты площадки продавцу по отчёту реализации (Ozon: отчёт о реализации,
-- WB: еженедельный отчёт реализации). Нужны для сверки «заработали по продажам»
-- с «площадка начислила к выплате».
CREATE TABLE IF NOT EXISTS payouts (
  id           INTEGER PRIMARY KEY,
  marketplace  TEXT NOT NULL REFERENCES marketplaces(code),
  period_from  TEXT NOT NULL,
  period_to    TEXT NOT NULL,
  amount       INTEGER NOT NULL,          -- к выплате за период, копейки
  paid_at      TEXT,                      -- когда деньги пришли на счёт
  external_id  TEXT,                      -- номер отчёта площадки
  UNIQUE (marketplace, external_id)
);

-- Журнал загрузок из API: контроль полноты и повторов.
CREATE TABLE IF NOT EXISTS sync_runs (
  id           INTEGER PRIMARY KEY,
  marketplace  TEXT NOT NULL,
  started_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fetched      INTEGER NOT NULL,
  inserted     INTEGER NOT NULL,
  updated      INTEGER NOT NULL,
  unchanged    INTEGER NOT NULL,
  skipped      INTEGER NOT NULL,
  status       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS idx_sales_product ON sales(product_id, date);
CREATE INDEX IF NOT EXISTS idx_purchases_product ON purchases(product_id, date);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
CREATE INDEX IF NOT EXISTS idx_alloc_sale ON cogs_allocations(sale_id);
