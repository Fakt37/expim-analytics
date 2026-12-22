-- Сверка с площадкой: сколько должны были получить по нашим данным и сколько площадка начислила.
-- Ожидаемо к выплате = выручка − расходы площадки (комиссия, логистика, реклама и прочие удержания).
-- Параметры: :from, :to. Суммы в копейках.
WITH expected AS (
  SELECT s.marketplace,
         SUM((s.qty - COALESCE((SELECT SUM(r.qty) FROM returns r WHERE r.sale_id = s.id), 0)) * s.unit_price) AS revenue
  FROM sales s WHERE s.date BETWEEN :from AND :to
  GROUP BY s.marketplace
),
fees AS (
  SELECT marketplace, SUM(amount) AS fees FROM expenses WHERE date BETWEEN :from AND :to GROUP BY marketplace
),
paid AS (
  SELECT marketplace, SUM(amount) AS payout, COUNT(*) AS reports
  FROM payouts WHERE period_from >= :from AND period_to <= :to
  GROUP BY marketplace
)
SELECT m.code AS marketplace,
       COALESCE(e.revenue, 0) - COALESCE(f.fees, 0)                       AS expected,
       COALESCE(p.payout, 0)                                              AS payout,
       COALESCE(p.payout, 0) - (COALESCE(e.revenue, 0) - COALESCE(f.fees, 0)) AS difference,
       COALESCE(p.reports, 0)                                             AS reports
FROM marketplaces m
LEFT JOIN expected e ON e.marketplace = m.code
LEFT JOIN fees f     ON f.marketplace = m.code
LEFT JOIN paid p     ON p.marketplace = m.code
ORDER BY m.code;
