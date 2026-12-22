import { api, dm, num, type Report } from '../api.ts'

export function Operations({ r, onChange }: { r: Report; onChange: () => void }) {
  const remove = async (kind: 'purchase' | 'sale', id: number) => {
    if (!confirm('Удалить операцию? Показатели пересчитаются.')) return
    await api.remove(kind, id)
    onChange()
  }
  return (
    <div className="cols even">
      <section className="box">
        <h3>Поступления</h3>
        <div className="scroll-x">
          <table>
            <thead><tr><th>Дата</th><th>Товар</th><th>Кол-во</th><th>Цена</th><th>Сумма</th><th></th></tr></thead>
            <tbody>
              {r.purchases.map((p) => (
                <tr key={p.id}>
                  <td>{dm(p.date)}</td><td>{p.product}</td><td>{p.qty}</td><td>{num(p.unitCost)}</td><td>{num(p.qty * p.unitCost)}</td>
                  <td><button className="icon" aria-label="Удалить" onClick={() => remove('purchase', p.id)}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!r.purchases.length && <p className="muted">За период поступлений нет.</p>}
      </section>
      <section className="box">
        <h3>Продажи</h3>
        <div className="scroll-x">
          <table>
            <thead><tr><th>Дата</th><th>Площадка</th><th>Товар</th><th>Кол-во</th><th>Цена</th><th>Источник</th><th></th></tr></thead>
            <tbody>
              {r.sales.map((s) => (
                <tr key={s.id}>
                  <td>{dm(s.date)}</td><td>{s.marketplaceName}</td><td>{s.product}</td><td>{s.netQty}</td><td>{num(s.unitPrice)}</td>
                  <td className="muted">{s.source === 'api' ? 'API' : 'вручную'}</td>
                  <td><button className="icon" aria-label="Удалить" onClick={() => remove('sale', s.id)}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!r.sales.length && <p className="muted">За период продаж нет.</p>}
      </section>
    </div>
  )
}
