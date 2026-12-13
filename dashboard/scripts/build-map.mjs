// Construiește harta din map/ (ultima versiune de pe GitHub) în public/harta, ca panoul să o servească el însuși.
// Folderul map/ nu se modifică; cheile publice Supabase vin din dashboard/.env.
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const mapDir = resolve(here, '../../map')
const out = resolve(here, '../public/harta')
const env = Object.fromEntries(
  readFileSync(resolve(here, '../.env'), 'utf8').split(/\r?\n/).filter(l => /^VITE_SUPABASE_(URL|ANON_KEY)=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
if (!env.VITE_SUPABASE_URL) console.warn('dashboard/.env nu are VITE_SUPABASE_URL: harta va arăta date demo')
// pachetele hărții: le reinstalăm exact după lock-ul lui Andrei când acesta e mai nou decât instalarea (npm ci nu schimbă lock-ul)
const installed = resolve(mapDir, 'node_modules/.package-lock.json')
if (!existsSync(installed) || statSync(resolve(mapDir, 'package-lock.json')).mtimeMs > statSync(installed).mtimeMs) execSync('npm ci --no-audit --no-fund', { cwd: mapDir, stdio: 'inherit' })
execSync(`npx vite build --base /harta/ --outDir "${out}" --emptyOutDir`, { cwd: mapDir, stdio: 'inherit', env: { ...process.env, ...env } })
console.log('harta construită în dashboard/public/harta')
