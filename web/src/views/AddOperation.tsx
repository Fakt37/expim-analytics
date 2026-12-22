import { useState } from 'react'
import { api, type Report } from '../api.ts'

export function AddOperation({ products, onClose, onSaved }: { products: Report['products']; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<'sale' | 'purchase'>('sale')
  const [f, setF] = useState({ date: '2026-12-07', productId: String(products[0]?.id ?? ''), marketplace: 'ozon', qty: '1', price: '', commission: '', logistics: '', ads: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setError('') }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!f.price) return setError('Укажите цену')
    try {
      if (kind === 'purchase') await api.addPurchase({ date: f.date, productId: Number(f.productId), qty: Number(f.qty), unitCost: Number(f.price) })
      else await api.addSale({ date: f.date, productId: Number(f.productId), marketplace: f.marketplace, qty: Number(f.qty), unitPrice: Number(f.price), commission: f.commission, logistics: f.logistics, ads: f.ads })
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="card-head"><h3>Новая операция</h3><button type="button" className="icon" aria-label="Закрыть" onClick={onClose}>×</button></div>
        <div className="seg full">
          <button type="button" className={kind === 'sale' ? 'on' : ''} onClick={() => setKind('sale')}>Продажа</button>
          <button type="button" className={kind === 'purchase' ? 'on' : ''} onClick={() => setKind('purchase')}>Поступление</button>
        </div>
        <div className="form">
          <label>Дата<input type="date" required value={f.date} onChange={set('date')} /></label>
          <label>Товар<select value={f.productId} onChange={set('productId')}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {kind === 'sale' && (
            <label>Площадка<select value={f.marketplace} onChange={set('marketplace')}><option value="ozon">Ozon</option><option value="wb">Wildberries</option></select></label>
          )}
          <label>Количество<input type="number" min="1" step="1" required value={f.qty} onChange={set('qty')} /></label>
          <label>{kind === 'sale' ? 'Цена продажи, ₽' : 'Цена закупки, ₽'}<input type="number" min="0" step="0.01" required value={f.price} onChange={set('price')} /></label>
          {kind === 'sale' && (
            <>
              <label>Комиссия, ₽<input type="number" min="0" step="0.01" value={f.commission} onChange={set('commission')} /></label>
              <label>Логистика, ₽<input type="number" min="0" step="0.01" value={f.logistics} onChange={set('logistics')} /></label>
              <label>Реклама, ₽<input type="number" min="0" step="0.01" value={f.ads} onChange={set('ads')} /></label>
            </>
          )}
        </div>
        {error && <div className="alert error">{error}</div>}
        <div className="actions"><button type="button" onClick={onClose}>Отмена</button><button className="primary" type="submit">Сохранить и пересчитать</button></div>
      </form>
    </div>
  )
}
