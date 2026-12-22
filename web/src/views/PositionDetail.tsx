import { EXPENSE_LABEL, money, num, type Position, type Sale } from '../api.ts'
import { CogsLine } from './Finance.tsx'

export function PositionDetail({ p, sales }: { p: Position; sales: Sale[] }) {
  return (
    <div className="detail">
      <div className="detail-title">Прибыль {money(p.profit)}: {p.product} · {p.marketplaceName}</div>
      <div className="dl"><span>Выручка</span><b>{num(p.revenue)}</b></div>
      <div className="dl-group">Себестоимость по FIFO</div>
      {sales.map((s) => <CogsLine key={s.id} s={s} />)}
      <div className="dl-group">Расходы площадки</div>
      {(['commission', 'logistics', 'ads', 'other'] as const).filter((k) => p[k]).map((k) => (
        <div key={k} className="dl"><span>{EXPENSE_LABEL[k]}</span><b>−{num(p[k])}</b></div>
      ))}
      <div className="dl total"><span>Прибыль</span><b>{num(p.profit)}</b></div>
      {p.unknownCostQty > 0 && <div className="alert">Для {p.unknownCostQty} шт. не хватило остатка: себестоимость неизвестна.</div>}
    </div>
  )
}
