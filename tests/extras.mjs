import assert from 'node:assert/strict'
import { seconds, decodeBackup } from '../mobile/src/extras.ts'
import { DatabaseSync } from 'node:sqlite'
import { schema, fresh } from '../mobile/src/core.ts'
import { unlinkSync } from 'node:fs'
const x = fresh('notes', 'one', 'Original')
assert.deepEqual(decodeBackup(JSON.stringify({ format: 'streaknote-1', items: [x] })), [x])
assert.throws(() => decodeBackup(JSON.stringify([x, x])))
assert.throws(() => decodeBackup(JSON.stringify([{ ...x, due: '2026-02-31' }])))
const path = 'tests/' + crypto.randomUUID() + '.db'
let db = new DatabaseSync(path)
db.exec(schema)
db.prepare('INSERT INTO device VALUES(?,?,?)').run('a', 'step', '3')
db.prepare('INSERT INTO device VALUES(?,?,?)').run('a', 'focus', JSON.stringify({ end: 61000 }))
db.close()
db = new DatabaseSync(path)
const get = (k) => db.prepare("SELECT value FROM device WHERE owner='a' AND key=?").get(k).value
assert.equal(get('step'), '3')
assert.equal(seconds(JSON.parse(get('focus')), 11000), 50)
assert.equal(seconds({ left: 25 }, 90000), 25)
assert.equal(seconds({ end: 500 }, 600), 0)
db.close()
unlinkSync(path)
console.log('Restore validation, profile resume and focus restart passed')
