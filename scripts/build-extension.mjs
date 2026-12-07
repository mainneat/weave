import { build } from 'esbuild'
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
await build({ entryPoints: ['src/extension/worker.ts'], bundle: true, format: 'esm', platform: 'browser', target: 'chrome120', outfile: 'dist/worker.js', legalComments: 'none' })
await build({ entryPoints: ['src/extension/native-chart.ts'], bundle: true, format: 'iife', platform: 'browser', target: 'chrome120', outfile: 'dist/native-chart.js', legalComments: 'none' })
await copyFile('src/extension/content.js', 'dist/content.js')
await copyFile('manifest.json', 'dist/manifest.json')
await mkdir('dist/fonts', { recursive: true })
await copyFile('src/ui/fonts/Geist-Variable.woff2', 'dist/fonts/Geist-Variable.woff2')
await copyFile('src/ui/fonts/GeistMono-Variable.woff2', 'dist/fonts/GeistMono-Variable.woff2')
await copyFile('src/ui/fonts/Fredoka-Variable.woff2', 'dist/fonts/Fredoka-Variable.woff2')
await copyFile('src/ui/fonts/Nunito-Variable.woff2', 'dist/fonts/Nunito-Variable.woff2')
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
await mkdir('dist/licenses', { recursive: true })
await copyFile('src/ui/fonts/OFL.txt', 'dist/licenses/Geist-OFL.txt')
await copyFile('src/ui/fonts/Fredoka-OFL.txt', 'dist/licenses/Fredoka-OFL.txt')
await copyFile('src/ui/fonts/Nunito-OFL.txt', 'dist/licenses/Nunito-OFL.txt')
for (const [path, meta] of Object.entries(lock.packages)) {
  if (!path.startsWith('node_modules/') || meta.dev) continue
  const files = await readdir(path).catch(() => [])
  const license = files.find(file => /^(LICENSE|LICENCE|COPYING)(\.|$)/i.test(file))
  if (license) await copyFile(join(path, license), join('dist/licenses', `${path.slice('node_modules/'.length).replaceAll('/', '__')}-${license}`))
}
