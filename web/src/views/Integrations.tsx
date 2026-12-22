import { useEffect, useState } from 'react'
import { api, type SyncRun } from '../api.ts'

export function Integrations({ onChange }: { onChange: () => void }) {
  const [runs, setRuns] = useState<SyncRun[]>([])
  const [busy, setBusy] = useState(false)
  const load = () => api.syncRuns().then(setRuns)
  useEffect(() => void load(), [])
  const sync = async () => {
    setBusy(true)
    try {
      await api.sync()
      await load()
      onChange()
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box">
      <div className="card-head">
        <h3>Загрузка из Ozon и Wildberries</h3>
        <button className="primary" disabled={busy} onClick={sync}>{busy ? 'Загружаем…' : 'Загрузить сейчас'}</button>
      </div>
      <p className="muted">
        В прототипе вместо API площадок — сохранённые ответы (server/integrations/mock). Повторная загрузка не создаёт дублей:
        операции сверяются по номеру отправления, а изменённые задним числом обновляются и запускают пересчёт FIFO.
      </p>
      <div className="scroll-x">
        <table>
          <thead><tr><th>Когда</th><th>Площадка</th><th>Получено</th><th>Новых</th><th>Изменено</th><th>Без изменений</th><th>Пропущено</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className={r.status === 'warning' ? 'warn' : ''}>
                <td>{new Date(r.started_at.replace(' ', 'T') + 'Z').toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td><td>{r.marketplace}</td><td>{r.fetched}</td>
                <td>{r.inserted}</td><td>{r.updated}</td><td>{r.unchanged}</td><td>{r.skipped}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
