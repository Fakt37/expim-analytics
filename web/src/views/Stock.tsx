import { dm, money, num, type Report } from '../api.ts'

export function Stock({ r }: { r: Report }) {
  return (
    <div className="cards">
      {r.stock.map((s) => (
        <section key={s.productId} className="box">
          <div className="card-head"><h3>{s.product}</h3><span className="big">{money(s.value)}</span></div>
          <p className="muted">{s.qty} шт. на {dm(r.period.to)}{s.batches.length > 1 ? '. Следующей продажей спишется самая ранняя партия' : ''}</p>
          {s.batches.length ? (
            <table>
              <thead><tr><th>Партия</th><th>Осталось</th><th>Цена</th><th>Сумма</th></tr></thead>
              <tbody>
                {s.batches.map((b) => (
                  <tr key={b.id}><td>{dm(b.date)}</td><td>{b.left} шт.</td><td>{num(b.unitCost)}</td><td>{num(b.left * b.unitCost)}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted">Нет на складе.</p>}
        </section>
      ))}
    </div>
  )
}
