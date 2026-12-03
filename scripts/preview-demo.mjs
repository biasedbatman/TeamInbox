import { cp, access } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const standalone = new URL('.next/standalone/', root)
await access(new URL('server.js', standalone))
await Promise.all([
  cp(new URL('public/', root), new URL('public/', standalone), { recursive: true }),
  cp(new URL('.next/static/', root), new URL('.next/static/', standalone), { recursive: true }),
])

process.env.HOSTNAME = '127.0.0.1'
process.env.PORT ??= '3193'
await import(new URL('server.js', standalone).href)
