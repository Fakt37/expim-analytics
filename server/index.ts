import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDb } from './db.ts'
import { seed } from './seed.ts'
import { buildReport } from './report.ts'
import { addPurchase, addSale, deleteOperation, ValidationError } from './operations.ts'
import { adapters } from './integrations/marketplaces.ts'
import { syncSales } from './integrations/sync.ts'

const PORT = Number(process.env.PORT ?? 3001)
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const db = openDb(process.env.DB_PATH)
if (!(db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n) seed(db)

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}
const readBody = async (req: IncomingMessage) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw ? JSON.parse(raw) : {}
}
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x')
  try {
    if (url.pathname === '/api/report' && req.method === 'GET') {
      const from = url.searchParams.get('from') ?? '2026-12-01'
      const to = url.searchParams.get('to') ?? '2026-12-07'
      return json(res, 200, buildReport(db, from, to))
    }
    if (url.pathname === '/api/purchases' && req.method === 'POST') return json(res, 201, addPurchase(db, await readBody(req)))
    if (url.pathname === '/api/sales' && req.method === 'POST') return json(res, 201, addSale(db, await readBody(req)))
    const del = url.pathname.match(/^\/api\/(purchase|sale)\/(\d+)$/)
    if (del && req.method === 'DELETE') return json(res, 200, deleteOperation(db, del[1], Number(del[2])))
    if (url.pathname === '/api/sync' && req.method === 'POST') {
      const { from = '2026-12-01', to = '2026-12-31' } = await readBody(req)
      const result = Object.fromEntries(Object.values(adapters).map((a) => [a.code, syncSales(db, a.code, a.fetchSales(from, to))]))
      return json(res, 200, result)
    }
    if (url.pathname === '/api/sync-runs') return json(res, 200, db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 20').all())
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Не найдено' })

    // Статика собранного фронтенда.
    let file = normalize(join(dist, url.pathname))
    if (!file.startsWith(dist) || !existsSync(file) || extname(file) === '') file = join(dist, 'index.html')
    if (!existsSync(file)) return json(res, 503, { error: 'Фронтенд не собран: запустите npm start' })
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) return json(res, 400, { error: e.message })
    console.error(e)
    json(res, 500, { error: 'Внутренняя ошибка' })
  }
}).listen(PORT, () => console.log(`EXPIM: http://localhost:${PORT}`))
