// Manage portal accounts in MongoDB from your own computer.
//
//   npm run admin:user -- set-password <email>      choose a new password (hidden prompt)
//   npm run admin:user -- make-superadmin <email>   top-level administrator
//   npm run admin:user -- make-admin <email>
//   npm run admin:user -- create-superadmin <email> new account + password prompt
//   npm run admin:user -- reset-2fa <email>         remove authenticators (lost phone)
//   npm run admin:user -- show <email>
//
// Reads MONGODB_URI from .env.local. Passwords are typed into a hidden prompt
// and stored only as bcrypt hashes; they are never printed or logged.
import crypto from 'node:crypto'
import readline from 'node:readline'
import bcrypt from 'bcryptjs'
import { connectMongo, loadEnv } from './_env.mjs'

const [command, emailArg] = process.argv.slice(2)
const USAGE = 'Usage: npm run admin:user -- <set-password|make-superadmin|make-admin|create-superadmin|reset-2fa|show> <email>'

function askHidden(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      // Non-interactive: read one line from stdin (e.g. piped from a password manager).
      const rl = readline.createInterface({ input: process.stdin })
      rl.once('line', (line) => {
        rl.close()
        resolve(line)
      })
      return
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s)
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

async function choosePassword() {
  const first = await askHidden('New password (at least 10 characters): ')
  if (first.length < 10) throw new Error('Password must be at least 10 characters.')
  if (process.stdin.isTTY) {
    const again = await askHidden('Type it again: ')
    if (again !== first) throw new Error('The two passwords did not match.')
  }
  return bcrypt.hash(first, 12)
}

async function main() {
  if (!command || !emailArg) throw new Error(USAGE)
  const email = emailArg.trim()
  const env = loadEnv()
  const { client, db } = await connectMongo(env)
  const users = db.collection('users')
  try {
    const user = await users.findOne({ emailLower: email.toLowerCase() })
    const now = new Date().toISOString()
    switch (command) {
      case 'show': {
        if (!user) throw new Error(`No account for ${email}.`)
        console.log({
          email: user.email,
          role: user.role,
          superadmin: Boolean(user.superadmin),
          client_id: user.client_id,
          emailVerified: user.emailVerified,
          hasPassword: Boolean(user.passwordHash),
          twoFactorDevices: (user.mfa || []).filter((f) => f.status === 'verified').length,
          disabled: Boolean(user.disabled),
        })
        break
      }
      case 'set-password': {
        if (!user) throw new Error(`No account for ${email}. Use create-superadmin to create one.`)
        const hash = await choosePassword()
        await users.updateOne({ _id: user._id }, { $set: { passwordHash: hash, emailVerified: true, updated_at: now } })
        await db.collection('sessions').deleteMany({ userId: user._id })
        console.log(`✓ Password updated for ${user.email}. Other sessions were signed out.`)
        break
      }
      case 'make-superadmin':
      case 'make-admin': {
        if (!user) throw new Error(`No account for ${email}.`)
        const superadmin = command === 'make-superadmin'
        await users.updateOne({ _id: user._id }, { $set: { role: 'admin', superadmin, client_id: null, updated_at: now } })
        console.log(`✓ ${user.email} is now ${superadmin ? 'a SUPER ADMIN' : 'an administrator'}. Two-step verification is required at sign in.`)
        break
      }
      case 'create-superadmin': {
        if (user) throw new Error(`${email} already has an account. Use set-password and make-superadmin instead.`)
        const hash = await choosePassword()
        await users.insertOne({
          _id: crypto.randomUUID(),
          email,
          emailLower: email.toLowerCase(),
          passwordHash: hash,
          emailVerified: true,
          full_name: null,
          role: 'admin',
          superadmin: true,
          client_id: null,
          mfa: [],
          created_at: now,
        })
        console.log(`✓ Super admin account created for ${email}.`)
        break
      }
      case 'reset-2fa': {
        if (!user) throw new Error(`No account for ${email}.`)
        await users.updateOne({ _id: user._id }, { $set: { mfa: [], updated_at: now } })
        await db.collection('sessions').deleteMany({ userId: user._id })
        console.log(`✓ Authenticators removed for ${user.email}. They will set up a new one at next sign in.`)
        break
      }
      default:
        throw new Error(USAGE)
    }
  } finally {
    await client.close()
  }
}

main().catch((err) => {
  console.error(`✗ ${err.message}`)
  process.exit(1)
})
