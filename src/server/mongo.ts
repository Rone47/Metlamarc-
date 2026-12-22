import 'server-only'
import dns from 'node:dns'
import { MongoClient, type Db } from 'mongodb'

// One MongoDB connection per server process (reused across requests and
// hot reloads in development).
const g = globalThis as unknown as { _mmMongo?: Promise<MongoClient>; _mmIndexes?: Promise<void> }

export class ConfigError extends Error {}

/**
 * Some local networks (notably Windows) cannot resolve MongoDB SRV records
 * with Node's resolver. When MONGODB_DNS_SERVERS is set (comma separated, e.g.
 * "1.1.1.1,8.8.8.8"), resolve the SRV/TXT records with those servers and
 * connect with the equivalent standard connection string. Not needed on Render.
 */
async function expandSrv(uri: string): Promise<string> {
  const servers = process.env.MONGODB_DNS_SERVERS?.split(',').map((s) => s.trim()).filter(Boolean)
  if (!servers?.length || !uri.startsWith('mongodb+srv://')) return uri
  const url = new URL(uri.replace('mongodb+srv://', 'https://'))
  const resolver = new dns.promises.Resolver()
  resolver.setServers(servers)
  const [srv, txt] = await Promise.all([
    resolver.resolveSrv(`_mongodb._tcp.${url.hostname}`),
    resolver.resolveTxt(url.hostname).catch(() => [] as string[][]),
  ])
  const params = new URLSearchParams(txt.map((r) => r.join('')).join('&'))
  url.searchParams.forEach((v, k) => params.set(k, v))
  if (!params.has('tls') && !params.has('ssl')) params.set('tls', 'true')
  const auth = url.username ? `${url.username}${url.password ? `:${url.password}` : ''}@` : ''
  const hosts = srv.map((r) => `${r.name}:${r.port}`).join(',')
  return `mongodb://${auth}${hosts}${url.pathname || '/'}?${params.toString()}`
}

async function connect(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new ConfigError('MONGODB_URI is not set')
  const client = new MongoClient(await expandSrv(uri), { serverSelectionTimeoutMS: 15000, maxPoolSize: 10, appName: 'metlamarc-portal' })
  return client.connect()
}

export async function getDb(): Promise<Db> {
  if (!g._mmMongo) {
    g._mmMongo = connect().catch((err) => {
      g._mmMongo = undefined
      throw err
    })
  }
  const db = (await g._mmMongo).db(process.env.MONGODB_DB || 'metlamarc')
  if (!g._mmIndexes) g._mmIndexes = ensureIndexes(db).catch(() => { g._mmIndexes = undefined })
  await g._mmIndexes
  return db
}

export async function getClient(): Promise<MongoClient> {
  await getDb()
  return g._mmMongo!
}

async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection('users').createIndex({ emailLower: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('sessions').createIndex({ userId: 1 }),
    db.collection('auth_tokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('rate_limits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('projects').createIndex({ client_id: 1 }),
    db.collection('invoices').createIndex({ client_id: 1 }),
    db.collection('invoice_items').createIndex({ invoice_id: 1 }),
    db.collection('quotes').createIndex({ client_id: 1 }),
    db.collection('quote_items').createIndex({ quote_id: 1 }),
    db.collection('tickets').createIndex({ client_id: 1 }),
    db.collection('ticket_messages').createIndex({ ticket_id: 1 }),
    db.collection('documents').createIndex({ client_id: 1 }),
    db.collection('audit_log').createIndex({ occurred_at: -1 }),
    db.collection('case_studies').createIndex({ slug: 1 }, { unique: true }),
    db.collection('monitor_checks').createIndex({ at: 1 }, { expireAfterSeconds: 30 * 86400 }),
    db.collection('monitor_checks').createIndex({ monitor_id: 1, at: -1 }),
    db.collection('monitor_events').createIndex({ at: 1 }, { expireAfterSeconds: 90 * 86400 }),
    db.collection('monitors').createIndex({ heartbeat_token_hash: 1 }, { sparse: true }),
    db.collection('sourcing_requests').createIndex({ created_at: -1 }),
    db.collection('containers').createIndex({ monitor_id: 1 }),
    db.collection('container_commands').createIndex({ monitor_id: 1, status: 1, created_at: 1 }),
    db.collection('container_commands').createIndex({ container_id: 1, created_at: -1 }),
    db.collection('data_backups').createIndex({ created_at: 1 }, { expireAfterSeconds: 30 * 86400 }),
    db.collection('data_backups').createIndex({ batch_id: 1 }),
  ])
}
