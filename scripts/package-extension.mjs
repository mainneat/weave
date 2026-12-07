// Refreshes the committed, ready-to-load build so an update is `git pull` and a reload in chrome://extensions.
// `extension/` is the folder to select with Load unpacked; WEAVE-load-unpacked.zip holds the same files.
import { cpSync, existsSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

if (!existsSync('dist/manifest.json')) throw new Error('Run npm run build first')
rmSync('extension', { recursive: true, force: true })
cpSync('dist', 'extension', { recursive: true })
rmSync('WEAVE-load-unpacked.zip', { force: true })
execFileSync('zip', ['-qr', '../WEAVE-load-unpacked.zip', '.'], { cwd: 'extension' })
console.log('extension/ and WEAVE-load-unpacked.zip are up to date')
