import { useState } from 'react'
import { EXPENSE_LABEL, dm, money, num, pct, type ExpenseType, type Position, type Report, type Sale } from '../api.ts'
import { PositionDetail } from './PositionDetail.tsx'

type Line = 'revenue' | 'cogs' | ExpenseType

export function Finance({ r }: { r: Report }) {
  const t = r.totals
  const [open, setOpen] = useState<Set<Line>>(new Set(['cogs']))
  const [selected, setSelected] = useState<string | null>(null)
  const toggle = (l: Line) => setOpen((s) => {
    const n = new Set(s)
    if (n.has(l)) n.delete(l)
    else n.add(l)
    return n
  })
  const show = (...ls: Line[]) => setOpen(new Set(ls))
  const key = (p: Position) => `${p.productId}:${p.marketplace}`
  const pos = r.positions.find((p) => key(p) === selected)

  return (
    <>
      <div className="kpi">
        <Kpi label="Выручка" value={money(t.revenue)} note={`${t.qty} шт. в ${t.salesCount} продажах`} onClick={() => show('revenue')} />
        <Kpi label="Прибыль" value={money(t.profit)} note={`маржа ${pct(t.margin)}`} tone={t.profit >= 0 ? 'pos' : 'neg'} onClick={() => show('revenue', 'cogs', 'commission', 'logistics', 'ads')} />
        <Kpi label="Расходы площадок" value={money(t.expenses)} note={t.revenue ? `${pct(Math.round((t.expenses / t.revenue) * 1000) / 10)} от выручки` : '—'} onClick={() => show('commission', 'logistics', 'ads')} />
        <Kpi label="Деньги в остатках" value={money(t.stockValue)} note={`${t.stockQty} шт. по FIFO на ${dm(r.period.to)}`} />
      </div>

      <div className="cols">
        <section className="box">
          <h3>Отчёт о прибыли</h3>
          <PnlRow label="Выручка" value={t.revenue} line="revenue" open={open} toggle={toggle}>
            {r.sales.map((s) => (
              <div key={s.id}><span>{dm(s.date)} {s.marketplaceName} · {s.product} · {s.netQty} × {num(s.unitPrice)}</span><b>{num(s.revenue)}</b></div>
            ))}
          </PnlRow>
          <PnlRow label="Себестоимость (FIFO)" value={-t.cogs} line="cogs" open={open} toggle={toggle}>
            {r.sales.map((s) => <CogsLine key={s.id} s={s} />)}
          </PnlRow>
          {(['commission', 'logistics', 'ads', 'other'] as const).filter((k) => k !== 'other' || t.other).map((k) => (
            <PnlRow key={k} label={EXPENSE_LABEL[k]} value={-t[k]} line={k} open={open} toggle={toggle} sub>
              {r.sales.flatMap((s) => s.expenses.filter((e) => e.type === k).map((e, i) => (
                <div key={`${s.id}-${i}`}><span>{dm(s.date)} {s.marketplaceName} · {s.product}</span><b>{num(e.amount)}</b></div>
              )))}
              {r.looseExpenses.filter((e) => e.type === k).map((e) => (
                <div key={`l${e.id}`}><span>{dm(e.date)} {e.marketplace} · {e.product ?? 'без товара'}</span><b>{num(e.amount)}</b></div>
              ))}
            </PnlRow>
          ))}
          <div className="row tot"><span>Прибыль</span><span className={t.profit >= 0 ? 'pos' : 'neg'}>{money(t.profit)}</span></div>
        </section>

        <section className="box">
          <h3>Товары и площадки</h3>
          {r.positions.length === 0 ? <p className="muted">За период нет продаж.</p> : (
            <table className="clickable">
              <thead><tr><th>Позиция</th><th>Выручка</th><th>Прибыль</th><th>Маржа</th></tr></thead>
              <tbody>
                {r.positions.map((p) => (
                  <tr key={key(p)} className={selected === key(p) ? 'sel' : ''} onClick={() => setSelected(selected === key(p) ? null : key(p))}>
                    <td>{p.product} · {p.marketplaceName}</td><td>{num(p.revenue)}</td><td>{num(p.profit)}</td>
                    <td><Margin v={p.margin} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="hint">{pos ? '' : 'Нажмите на строку, чтобы увидеть расчёт'}</p>
          {pos && <PositionDetail p={pos} sales={r.sales.filter((s) => s.productId === pos.productId && s.marketplace === pos.marketplace)} />}

          <h3 className="mt">Остатки на {dm(r.period.to)}</h3>
          <table>
            <tbody>
              {r.stock.map((s) => (
                <tr key={s.productId}><td>{s.product}</td><td>{s.qty} шт.</td><td>{money(s.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  )
}

function Kpi({ label, value, note, tone, onClick }: { label: string; value: string; note: string; tone?: 'pos' | 'neg'; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className="k" onClick={onClick} title={onClick ? 'Показать расчёт' : undefined}>
      <div className="l">{label}</div>
      <div className={`v ${tone ?? ''}`}>{value}</div>
      <div className="d">{note}</div>
    </Tag>
  )
}

function PnlRow({ label, value, line, open, toggle, sub, children }: {
  label: string; value: number; line: Line; open: Set<Line>; toggle: (l: Line) => void; sub?: boolean; children: React.ReactNode
}) {
  const isOpen = open.has(line)
  return (
    <>
      <button className={`row ${sub ? 'sub1' : ''}`} onClick={() => toggle(line)} aria-expanded={isOpen}>
        <span><span className={`caret ${isOpen ? 'open' : ''}`}>▸</span>{label}</span>
        <span className={value < 0 ? 'neg' : ''}>{money(value)}</span>
      </button>
      {isOpen && <div className="drill">{children}</div>}
    </>
  )
}

export function CogsLine({ s }: { s: Sale }) {
  const parts = s.allocations.map((a) =>
    a.purchaseId === null ? `нет на складе ${a.qty} шт.` : `${a.qty} × ${num(a.unitCost)} (партия ${dm(a.purchaseDate)})`,
  )
  return (
    <div>
      <span>{dm(s.date)} {s.marketplaceName} · {s.product} ← {parts.join(' + ') || 'возврат'}</span>
      <b>{num(s.cogs)}</b>
    </div>
  )
}

export function Margin({ v }: { v: number }) {
  const cls = v >= 25 ? 'm good' : v >= 15 ? 'm ok' : 'm low'
  return <span className={cls}>{pct(v)}</span>
}
