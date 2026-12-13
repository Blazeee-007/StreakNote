import { readFileSync, unlinkSync } from 'node:fs'
const mail = 'tests/' + crypto.randomUUID() + '.mail'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
const host = 'http://127.0.0.1:51872'
const server = spawn('dotnet', ['api/bin/Integration/net8.0/StreakNote.dll'], {
  windowsHide: true,
  env: {
    TEST_MAIL: mail,
    ...process.env,
    ASPNETCORE_URLS: host,
    JWT_KEY: randomBytes(32).toString('base64'),
  },
})
server.stdout.resume()
server.stderr.pipe(process.stderr)
async function request(path, expected, body, token) {
  const result = await fetch(host + '/v1/' + path, {
    method: path === 'account/delete' ? 'POST' : body ? (token ? 'PUT' : 'POST') : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  assert.equal(result.status, expected, path + ' returned ' + result.status)
  return expected === 200 ? result.json() : null
}
try {
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) throw Error('Startup failed')
    if (
      await fetch(host + '/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await new Promise((r) => setTimeout(r, 200))
  }
  await request('sync', 401)
  const creds = { email: 'first@example.org', password: randomBytes(20).toString('hex') + '!Ab9' }
  async function register(v) {
    await request('auth/register', 202, v)
    const code = readFileSync(mail, 'utf8')
    unlinkSync(mail)
    return request('auth/verify', 200, { ...v, code })
  }
  await request('auth/verify', 400, { ...creds, code: 'invalid' })
  const first = await register(creds)
  assert.ok(first.setup)
  const second = await register({ ...creds, email: 'second@example.org' })
  const login = await request('auth/login', 200, creds)
  assert.equal(login.owner, first.owner)
  await request('auth/login', 401, { ...creds, password: 'invalid' })
  const now = new Date().toISOString()
  const note = { id: 'one', kind: 'notes', created: now, updated: now, title: 'initial' }
  const change = { id: 'one', version: 0, data: JSON.stringify(note) }
  const profile = {
    ...note,
    id: 'prefs',
    kind: 'settings',
    theme: 'Dark',
    configured: true,
    interests: ['Study'],
  }
  await request(
    'settings/prefs',
    200,
    { id: 'prefs', version: 0, data: JSON.stringify(profile) },
    second.token,
  )
  assert.equal((await request('settings/prefs', 200, undefined, second.token)).version, 1)
  const saved = await request('notes/one', 200, change, first.token)
  assert.equal(saved.version, 1)
  assert.deepEqual(await request('notes/one', 200, change, login.token), saved)
  assert.deepEqual(
    (await request('sync', 200, undefined, second.token)).map((x) => x.id),
    ['prefs'],
  )
  assert.deepEqual(await request('sync', 200, undefined, login.token), [saved])
  const deleted = JSON.stringify({ ...note, deleted: true })
  await request('notes/one', 409, { ...change, data: deleted }, login.token)
  await request('notes/one', 200, { ...saved, data: deleted }, login.token)
  assert.equal((await request('sync', 200, undefined, first.token))[0].version, 2)
  await request('account/delete', 200, {}, second.token)
  await request('sync', 401, undefined, second.token)
  await request('auth/recover', 202, { email: creds.email })
  const code = readFileSync(mail, 'utf8')
  unlinkSync(mail)
  const replacement = { ...creds, password: creds.password + 'A' }
  await request('auth/reset', 200, { ...replacement, code })
  await request('sync', 401, undefined, first.token)
  await request('auth/login', 200, replacement)
  console.log('Registration verification, reset and deletion passed')
  console.log('Identity, JWT, isolation, replay, conflicts and tombstones passed')
} finally {
  server.kill()
}
