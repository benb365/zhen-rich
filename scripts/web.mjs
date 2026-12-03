import { createRsbuild } from '@rsbuild/core'
import { cp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const runtime = dirname(require.resolve('@lynx-js/web-core/package.json'))

const dev = process.argv.includes('--dev')
const output = dev ? 'dist/.dev' : 'dist/web'

if (dev) {
  const { createRspeedy, loadConfig } = await import('@lynx-js/rspeedy')
  const { content } = await loadConfig({ configPath: './lynx.config.ts' })
  content.mode = 'development'
  content.dev = { hmr: false, liveReload: false }
  content.environments.web.output.distPath.root = join(output, 'bundle')
  const lynx = await createRspeedy({ rspeedyConfig: content, environment: ['web'] })
  await lynx.build({ watch: true })
}
await cp(join(runtime, 'dist/client_prod'), join(output, 'runtime'), { recursive: true })

const builder = await createRsbuild({ rsbuildConfig: {
  source: { entry: { index: './web/host.js' } },
  server: { host: '127.0.0.1', publicDir: dev ? [
    { name: resolve(output), copyOnBuild: false },
    { name: resolve(output, 'bundle'), copyOnBuild: false },
  ] : false },
  dev: { watchFiles: { paths: join(output, 'bundle/main.web.bundle') } },
  html: { template: './web/index.html', title: '朕的钱' },
  output: {
    distPath: { root: output },
    cleanDistPath: false,
    assetPrefix: './',
    copy: [
      { from: './web/ledger-module.js', to: 'ledger-module.js' },
      { from: './web/navigation-module.js', to: 'navigation-module.js' },
      { from: './docs/ledger-reference.jsonc', to: 'ledger-reference.jsonc' },
      { from: './assets/brand/favicon-32.png', to: 'icons/favicon-32.png' },
      { from: './assets/brand/touch-icon.png', to: 'icons/touch-icon.png' },
    ],
  },
} })
if (dev) await builder.startDevServer()
else await builder.build()
