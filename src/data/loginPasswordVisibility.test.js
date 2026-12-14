import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const auth = read('../lib/AppAuth.jsx')
const styles = read('../styles/index.css')

assert(auth.includes('const [passwordVisible, setPasswordVisible] = useState(false)'), 'Password harus tersembunyi secara default')
assert(auth.includes("type={passwordVisible ? 'text' : 'password'}"), 'Tipe input password harus dapat diubah')
assert(auth.includes('setPasswordVisible((visible) => !visible)'), 'Tombol harus mengubah visibilitas password')
assert(auth.includes("'Sembunyikan password'") && auth.includes("'Tampilkan password'"), 'Label aksesibilitas toggle password hilang')
assert(auth.includes('aria-pressed={passwordVisible}'), 'Status toggle harus tersedia bagi pembaca layar')
assert(auth.includes('autoComplete="current-password"'), 'Autocomplete password login harus dipertahankan')
assert(styles.includes('.auth-password-control') && styles.includes('.auth-password-toggle'), 'Tata letak tombol password hilang')

console.log('Login password visibility toggle passed.')
