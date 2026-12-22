// Shared helpers for the admin scripts: load .env.local and connect to MongoDB.
import dns from 'node:dns'
import fs from 'node:fs'
import { MongoClient } from 'mongodb'

export function loadEnv(file = '.env.local') {
  const env = {}
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
  return { ...env, ...process.env }
}

export async function connectMongo(env) {
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is missing from .env.local')
  const servers = env.MONGODB_DNS_SERVERS?.split(',').map((s) => s.trim()).filter(Boolean)
  if (servers?.length) dns.setServers(servers)
  const client = await new MongoClient(env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 }).connect()
  return { client, db: client.db(env.MONGODB_DB || 'metlamarc') }
}
