import { money, num, type Position, type Report } from '../api.ts'
import { Margin } from './Finance.tsx'

type Group = { key: string; title: string; rows: Position[] }

function Table({ groups, rowLabel }: { groups: Group[]; rowLabel: (p: Position) => string }) {
  if (!groups.length) return <div className="box muted">За период нет продаж.</div>
  return (
    <div className="cards">
      {groups.map((g) => {
        const s = (k: keyof Position) => g.rows.reduce((t, p) => t + (p[k] as number), 0)
        const revenue = s('revenue'), profit = s('profit')
        const margin = revenue ? Math.round((profit / revenue) * 1000) / 10 : 0
        return (
          <section key={g.key} className="box">
            <div className="card-head"><h3>{g.title}</h3><span className={profit >= 0 ? 'pos big' : 'neg big'}>{money(profit, true)}</span></div>
            <div className="mini">
              <div><span>Выручка</span><b>{money(revenue)}</b></div>
              <div><span>Продано</span><b>{s('qty')} шт.</b></div>
              <div><span>Маржа</span><b><Margin v={margin} /></b></div>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th></th><th>Выручка</th><th>Себест.</th><th>Расходы</th><th>Прибыль</th></tr></thead>
                <tbody>
                  {g.rows.map((p) => (
                    <tr key={`${p.productId}:${p.marketplace}`}>
                      <td>{rowLabel(p)}</td><td>{num(p.revenue)}</td><td>{num(p.cogs)}</td><td>{num(p.expenses)}</td><td>{num(p.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}

const groupBy = (rows: Position[], key: (p: Position) => string, title: (p: Position) => string): Group[] => {
  const m = new Map<string, Group>()
  for (const p of rows) {
    const k = key(p)
    if (!m.has(k)) m.set(k, { key: k, title: title(p), rows: [] })
    m.get(k)!.rows.push(p)
  }
  return [...m.values()].sort((a, b) => b.rows.reduce((t, p) => t + p.profit, 0) - a.rows.reduce((t, p) => t + p.profit, 0))
}

export const Products = ({ r }: { r: Report }) => (
  <Table groups={groupBy(r.positions, (p) => String(p.productId), (p) => p.product)} rowLabel={(p) => p.marketplaceName} />
)
export const Marketplaces = ({ r }: { r: Report }) => (
  <Table groups={groupBy(r.positions, (p) => p.marketplace, (p) => p.marketplaceName)} rowLabel={(p) => p.product} />
)
