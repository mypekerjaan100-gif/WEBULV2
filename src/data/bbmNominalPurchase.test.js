import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { nominalLiters, purchaseTotal, validateBbm } from './bbmDomain.js'

assert.equal(nominalLiters(500000, 13000), 38.462)
assert.equal(nominalLiters(500000, 10000), 50)
assert.equal(nominalLiters('', 10000), null)
assert.equal(purchaseTotal({ input_mode: 'nominal', amount: 500000, liters: 38.462, price: 13000 }), 500000)
assert.equal(purchaseTotal({ input_mode: 'liter', liters: 38.462, price: 13000 }), 500006)
assert.equal(purchaseTotal({ liters: 50, price: 10000 }), 500000, 'Transaksi lama tetap dianggap mode per liter')

const row = {
  date: '2026-12-01',
  end: 101,
  photo: 'vehicle/2026-12-01/odometer/photo.jpg',
  purchases: [{
    input_mode: 'nominal',
    amount: 500000,
    price: 13000,
    liters: 38.462,
    fuel: 'Pertalite',
    place: 'SPBU',
    photo: 'vehicle/2026-12-01/receipt/photo.jpg',
  }],
}
assert.doesNotThrow(() => validateBbm([row], 100, null, '2026-12-01'))
assert.throws(
  () => validateBbm([{ ...row, purchases: [{ ...row.purchases[0], amount: '' }] }], 100, null, '2026-12-01'),
  /nominal/,
)
const migration = readFileSync(fileURLToPath(new URL('../../supabase/migrations/20261214120000_bbm_nominal_purchase_mode.sql', import.meta.url)), 'utf8')
assert(migration.includes("liters:=round(amount/price,3)"), 'Database harus menghitung ulang liter mode nominal')
assert(migration.includes("'input_mode','nominal'"), 'Database harus menyimpan penanda mode nominal')
assert(migration.includes("b:=(b-'amount')"), 'Mode liter lama tidak boleh membawa nominal tersisa')

console.log('BBM nominal purchase: calculation, legacy compatibility, and validation passed.')
