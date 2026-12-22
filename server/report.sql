-- Финансовый результат по товарам и площадкам за период.
-- Параметры: :from, :to (YYYY-MM-DD). Суммы в копейках.
WITH period_sales AS (
  SELECT s.id, s.product_id, s.marketplace, s.unit_price,
         s.qty - COALESCE((SELECT SUM(r.qty) FROM returns r WHERE r.sale_id = s.id), 0) AS net_qty
  FROM sales s
  WHERE s.date BETWEEN :from AND :to
),
sale_totals AS (
  SELECT ps.product_id, ps.marketplace,
         SUM(ps.net_qty)                  AS qty,
         SUM(ps.net_qty * ps.unit_price)  AS revenue,
         SUM(COALESCE(c.cogs, 0))         AS cogs,
         SUM(COALESCE(c.unknown_qty, 0))  AS unknown_cost_qty
  FROM period_sales ps
  LEFT JOIN (
    SELECT sale_id,
           SUM(qty * unit_cost)                                   AS cogs,
           SUM(CASE WHEN purchase_id IS NULL THEN qty ELSE 0 END) AS unknown_qty
    FROM cogs_allocations GROUP BY sale_id
  ) c ON c.sale_id = ps.id
  GROUP BY ps.product_id, ps.marketplace
),
expense_totals AS (
  SELECT product_id, marketplace,
         SUM(CASE WHEN type = 'commission' THEN amount ELSE 0 END) AS commission,
         SUM(CASE WHEN type = 'logistics'  THEN amount ELSE 0 END) AS logistics,
         SUM(CASE WHEN type = 'ads'        THEN amount ELSE 0 END) AS ads,
         SUM(CASE WHEN type = 'other'      THEN amount ELSE 0 END) AS other
  FROM expenses
  WHERE date BETWEEN :from AND :to
  GROUP BY product_id, marketplace
),
keys AS (
  SELECT product_id, marketplace FROM sale_totals
  UNION
  SELECT product_id, marketplace FROM expense_totals
)
SELECT k.product_id                         AS productId,
       p.name                               AS product,
       k.marketplace                        AS marketplace,
       m.name                               AS marketplaceName,
       COALESCE(st.qty, 0)                  AS qty,
       COALESCE(st.revenue, 0)              AS revenue,
       COALESCE(st.cogs, 0)                 AS cogs,
       COALESCE(st.unknown_cost_qty, 0)     AS unknownCostQty,
       COALESCE(et.commission, 0)           AS commission,
       COALESCE(et.logistics, 0)            AS logistics,
       COALESCE(et.ads, 0)                  AS ads,
       COALESCE(et.other, 0)                AS other,
       COALESCE(st.revenue, 0) - COALESCE(st.cogs, 0)
         - COALESCE(et.commission, 0) - COALESCE(et.logistics, 0)
         - COALESCE(et.ads, 0) - COALESCE(et.other, 0) AS profit
FROM keys k
JOIN products p      ON p.id = k.product_id
JOIN marketplaces m  ON m.code = k.marketplace
LEFT JOIN sale_totals st    ON st.product_id = k.product_id AND st.marketplace = k.marketplace
LEFT JOIN expense_totals et ON et.product_id IS k.product_id AND et.marketplace = k.marketplace
ORDER BY profit DESC;
