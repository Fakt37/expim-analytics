# Архитектура и структура данных

## Схема системы

```mermaid
flowchart LR
  subgraph Sources["Источники"]
    OZ[Ozon Seller API]
    WB[Wildberries API]
    MAN[Ручной ввод]
  end

  subgraph Ingest["Загрузка"]
    AD[Адаптеры площадок<br/>ozon.ts, wb.ts]
    SY[syncSales<br/>идемпотентный upsert]
    LOG[(sync_runs<br/>журнал загрузок)]
  end

  subgraph Core["Ядро учёта"]
    DB[(SQLite → PostgreSQL<br/>товары, партии, продажи,<br/>возвраты, расходы)]
    FIFO[FIFO-движок<br/>чистая функция]
    ALLOC[(cogs_allocations<br/>продажа ← партия)]
  end

  subgraph Out["Отчёты"]
    SQL[report.sql<br/>P&L по товарам и площадкам]
    API[HTTP API /api/*]
    UI[React-интерфейс<br/>для собственника]
  end

  OZ --> AD
  WB --> AD
  AD --> SY --> DB
  SY --> LOG
  MAN --> API --> DB
  DB --> FIFO --> ALLOC
  DB --> SQL
  ALLOC --> SQL
  SQL --> API --> UI
```

Поток данных: площадки и ручной ввод пишут факты (партии, продажи, возвраты, расходы). После каждой записи в той же транзакции FIFO пересчитывается целиком и сохраняет, какая продажа из какой партии списала штуки. Отчёт строится одним SQL-запросом по фактам и результату FIFO.

## Сущности и связи

```mermaid
erDiagram
  products ||--o{ product_listings : "артикулы на площадках"
  marketplaces ||--o{ product_listings : ""
  products ||--o{ purchases : "партии"
  products ||--o{ sales : ""
  marketplaces ||--o{ sales : ""
  sales ||--o{ returns : ""
  sales ||--o{ expenses : "расходы продажи"
  marketplaces ||--o{ expenses : ""
  sales ||--o{ cogs_allocations : "списание"
  purchases ||--o{ cogs_allocations : "из партии"

  products {
    int id PK
    text sku UK
    text name
  }
  marketplaces {
    text code PK
    text name
  }
  product_listings {
    text marketplace PK
    text external_sku PK
    int product_id FK
  }
  purchases {
    int id PK
    date date
    int product_id FK
    int qty
    int unit_cost
  }
  sales {
    int id PK
    date date
    text marketplace FK
    int product_id FK
    int qty
    int unit_price
    text external_id
  }
  returns {
    int id PK
    int sale_id FK
    date date
    int qty
  }
  expenses {
    int id PK
    date date
    text marketplace FK
    int product_id FK
    int sale_id FK
    text type
    int amount
    text external_id
  }
  cogs_allocations {
    int id PK
    int sale_id FK
    int purchase_id FK
    int qty
    int unit_cost
  }
```

Полный SQL: [`server/schema.sql`](../server/schema.sql).

| Условие задания | Как решено |
|---|---|
| Товар закупается несколько раз по разным ценам | Каждое поступление — отдельная партия в `purchases` со своей ценой |
| Товар продаётся на Ozon и WB одновременно | Продажа хранит `marketplace`; товар один на все площадки |
| Разные идентификаторы на площадках | `product_listings (marketplace, external_sku) → product_id`. Адаптер переводит offer_id Ozon и nmId WB во внутренний товар |
| Закупки, продажи, возвраты, расходы | Отдельные таблицы фактов. Расход может быть привязан к продаже (`sale_id`) или только к товару и площадке (реклама за период) |
| Себестоимость по FIFO | `server/fifo.ts`: партии и продажи сортируются по дате, продажа берёт только партии, поступившие не позже неё. Нехватка остатка помечается `purchase_id = NULL`, а не скрывается |
| Данные обновляются задним числом | FIFO не хранит «текущее состояние склада», а пересчитывается из фактов. Изменённая продажа или поздно внесённая партия дают тот же результат, как если бы пришли вовремя |

## Решения и почему

- **Деньги в копейках (INTEGER).** Без ошибок округления float в суммах.
- **FIFO как чистая функция + полный пересчёт.** Проще проверить тестами и невозможно получить расхождение после правок задним числом. На тысячах операций пересчёт занимает миллисекунды; когда станет медленно — пересчитывать только затронутый товар начиная с даты изменения.
- **Результат FIFO хранится в таблице.** Отчёт и детализация «из каких партий себестоимость» читают готовые строки, а не считают на лету.
- **SQLite в прототипе.** Ноль настройки для проверяющего. Схема переносится на PostgreSQL без изменений логики.
- **Сервер на встроенных модулях Node.** `node:http`, `node:sqlite`, `node:test`: в зависимостях только React и инструменты сборки.

## Интеграция с Ozon и Wildberries

Каждая площадка — адаптер с одним методом `fetchSales(from, to)`, который приводит ответ API к общему формату `NormalizedSale` (внешний ID, дата, внешний артикул, количество, цена, расходы). В прототипе адаптеры читают сохранённые ответы из `server/integrations/mock/`; в рабочей версии там будет HTTP-клиент с пагинацией, ретраями и учётом лимитов.

`syncSales` общий для всех площадок:
1. переводит внешний артикул во внутренний товар (неизвестный артикул пропускается и попадает в журнал);
2. ищет продажу по `(marketplace, external_id)`: новой — вставка, изменившейся — обновление, остальные не трогает;
3. расходы обновляются по `external_id` вида `<отправление>:<тип>`;
4. пересчитывает FIFO и пишет итог в `sync_runs` (получено, новых, изменено, без изменений, пропущено).

Повторная загрузка того же периода ничего не дублирует. Это покрыто тестом.

## Как подключать новые модули без переделки основы

- **Новая площадка** (Яндекс Маркет, свой сайт): строка в `marketplaces` и адаптер с `fetchSales`. Ядро, FIFO и отчёт не меняются.
- **Новый тип расхода** (хранение, штрафы): значение `type` в `expenses`; отчёт уже собирает `other`.
- **Склад, закупки у поставщиков, платежи**: новые таблицы со ссылкой на `products` и `purchases`. FIFO читает только партии и продажи, поэтому ему всё равно, откуда пришла партия.
- **ИИ-ассистент**: отдельный модуль поверх того же HTTP API (или MCP-сервера над ним). Он читает те же отчёты и детализацию, поэтому отвечает на вопросы собственника цифрами, которые можно проверить.
