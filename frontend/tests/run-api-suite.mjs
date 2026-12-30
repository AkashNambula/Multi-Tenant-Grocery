import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../../backend/', import.meta.url))
const python = backend + (process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
if (!existsSync(python)) throw new Error('Create backend/.venv and install backend/requirements.txt before running browser tests.')
const result = spawnSync(python, ['tests/run_browser.py', '--suite', process.argv[2] ?? 'all'], {
  cwd: backend, stdio: 'inherit', env: process.env,
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
