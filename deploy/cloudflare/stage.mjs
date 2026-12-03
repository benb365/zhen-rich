import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = import.meta.dirname
const repo = fileURLToPath(new URL('../../', import.meta.url))
const dist = join(repo, 'dist')
const output = join(dist, 'cloudflare')
const apkPartSize = 24 * 1024 * 1024

const intro = await readFile(join(repo, 'site/index.html'), 'utf8')
const web = await readFile(join(dist, 'web/index.html'), 'utf8')
if (!/<head\b[^>]*>/i.test(web) || /<base\b/i.test(web)) {
  throw new Error('Expected a <head> without <base> in dist/web/index.html')
}
const apk = await readFile(join(dist, 'raise-up-android.apk'))
if (!apk.length) throw new Error('dist/raise-up-android.apk is empty')
const apkDigest = createHash('sha256').update(apk).digest('hex')

const stage = await mkdtemp(join(dist, '.cloudflare-'))
try {
  const assets = join(stage, 'assets')
  const app = join(assets, 'index')
  const downloads = join(assets, 'downloads')
  const apkParts = join(assets, 'apk-parts', apkDigest)
  await Promise.all([app, downloads, apkParts].map(path => mkdir(path, { recursive: true })))

  for (const name of ['style.css', 'media']) {
    await cp(join(repo, 'site', name), join(assets, name), { recursive: true })
  }
  for (const name of ['icons', 'ledger-module.js', 'ledger-reference.jsonc', 'main.web.bundle',
    'navigation-module.js', 'runtime', 'static']) {
    await cp(join(dist, 'web', name), join(app, name), { recursive: true })
  }
  for (const name of ['worker.mjs', 'wrangler.jsonc']) {
    await cp(join(source, name), join(stage, name))
  }
  await cp(join(dist, 'raise-up-web.zip'), join(downloads, 'raise-up-web.zip'))
  await writeFile(join(assets, 'index.html'), intro.replaceAll('href="app/"', 'href="/index"'))
  await writeFile(join(app, 'index.html'), web.replace(/<head\b[^>]*>/i, '$&<base href="/index/">'))
  await writeFile(join(assets, '404.html'), `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>页面不存在 · 朕的钱</title>
<h1>页面不存在</h1>
<p><a href="/">返回首页</a></p>
</html>
`)
  await writeFile(join(assets, '_redirects'), [
    '/ /index.html 200',
    '/index /index/index.html 200',
    '/index/ /index/index.html 200',
    '',
  ].join('\n'))
  await writeFile(join(assets, '_headers'), `/*
  X-Content-Type-Options: nosniff
/downloads/raise-up-web.zip
  Content-Disposition: attachment; filename="raise-up-web.zip"
  Content-Type: application/zip
/index/main.web.bundle
  Content-Type: application/octet-stream
/index/ledger-reference.jsonc
  Content-Type: application/jsonc; charset=utf-8
`)

  for (let start = 0; start < apk.length; start += apkPartSize) {
    await writeFile(join(apkParts, `${start / apkPartSize}.bin`), apk.subarray(start, start + apkPartSize))
  }
  await writeFile(join(stage, 'release.mjs'), `export const apkDigest = "${apkDigest}"
export const apkSize = ${apk.length}
export const apkPartSize = ${apkPartSize}
`)

  await rm(output, { force: true, recursive: true })
  await rename(stage, output)
  console.log(output)
} finally {
  await rm(stage, { force: true, recursive: true })
}
