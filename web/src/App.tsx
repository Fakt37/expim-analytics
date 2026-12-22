import { useCallback, useEffect, useState } from 'react'
import { api, type Report } from './api.ts'
import { Finance } from './views/Finance.tsx'
import { Products, Marketplaces } from './views/Breakdown.tsx'
import { Stock } from './views/Stock.tsx'
import { Operations } from './views/Operations.tsx'
import { Integrations } from './views/Integrations.tsx'
import { AddOperation } from './views/AddOperation.tsx'

const SECTIONS = [
  ['finance', 'Финансы'],
  ['products', 'Товары'],
  ['marketplaces', 'Площадки'],
  ['stock', 'Остатки'],
  ['operations', 'Операции'],
  ['integrations', 'Интеграции'],
] as const
type Section = (typeof SECTIONS)[number][0]

const PRESETS = [
  ['week', 'Неделя', '2026-12-01', '2026-12-07'],
  ['month', 'Декабрь', '2026-12-01', '2026-12-31'],
  ['all', 'Всё время', '2000-01-01', '2099-12-31'],
] as const

const fmtPeriod = (from: string, to: string) =>
  from === '2000-01-01' ? 'за всё время' : `${from.split('-').reverse().join('.')} – ${to.split('-').reverse().join('.')}`

export function App() {
  const [section, setSection] = useState<Section>(() => {
    const s = location.hash.slice(1) as Section
    return SECTIONS.some(([k]) => k === s) ? s : 'finance'
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const [preset, setPreset] = useState<string>('week')
  const [period, setPeriod] = useState({ from: '2026-12-01', to: '2026-12-07' })
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    try {
      setReport(await api.report(period.from, period.to))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [period])
  useEffect(() => void load(), [load])
  useEffect(() => {
    const onHash = () => {
      const s = location.hash.slice(1) as Section
      if (SECTIONS.some(([k]) => k === s)) setSection(s)
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  const go = (s: Section) => {
    setSection(s)
    setMenuOpen(false)
    history.replaceState(null, '', `#${s}`)
  }
  const title = SECTIONS.find(([k]) => k === section)![1]

  return (
    <div className="layout">
      <nav className={menuOpen ? 'open' : ''}>
        <div className="logo">EXPIM</div>
        <span className="cur">{title}</span>
        <button className="burger" aria-label="Меню" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <i /><i /><i />
        </button>
        <div className="links">
          {SECTIONS.map(([key, label]) => (
            <a key={key} href={`#${key}`} className={key === section ? 'on' : ''} onClick={(e) => { e.preventDefault(); go(key) }}>
              {label}
            </a>
          ))}
        </div>
      </nav>

      <main>
        <div className="head">
          <div>
            <h1>{section === 'finance' ? 'Финансовый результат' : title}</h1>
            <div className="sub">{fmtPeriod(period.from, period.to)} · все площадки</div>
          </div>
          <div className="controls">
            <div className="seg">
              {PRESETS.map(([key, label, from, to]) => (
                <button key={key} className={preset === key ? 'on' : ''} onClick={() => { setPreset(key); setPeriod({ from, to }) }}>
                  {label}
                </button>
              ))}
              <button className={preset === 'custom' ? 'on' : ''} onClick={() => setPreset('custom')}>Период…</button>
            </div>
            <button className="primary" onClick={() => setAdding(true)}>+ Операция</button>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="custom-period">
            <label>С <input type="date" value={period.from} max={period.to} onChange={(e) => e.target.value && setPeriod({ ...period, from: e.target.value })} /></label>
            <label>по <input type="date" value={period.to} min={period.from} onChange={(e) => e.target.value && setPeriod({ ...period, to: e.target.value })} /></label>
          </div>
        )}

        {error && <div className="alert error">{error}</div>}
        {report?.warnings.map((w) => <div key={w} className="alert">{w}</div>)}

        {!report ? (
          <div className="box muted">Загружаем…</div>
        ) : (
          <>
            {section === 'finance' && <Finance r={report} />}
            {section === 'products' && <Products r={report} />}
            {section === 'marketplaces' && <Marketplaces r={report} />}
            {section === 'stock' && <Stock r={report} />}
            {section === 'operations' && <Operations r={report} onChange={load} />}
            {section === 'integrations' && <Integrations onChange={load} />}
          </>
        )}
      </main>

      {adding && report && (
        <AddOperation products={report.products} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />
      )}
    </div>
  )
}
