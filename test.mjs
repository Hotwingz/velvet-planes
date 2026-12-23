import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('builds current content and a future album for a project Pages URL', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'velvet-planes-'))
  t.after(() => rm(project, { recursive: true, force: true }))
  for (const name of ['build.mjs', 'content', 'src']) {
    await cp(new URL('./' + name, import.meta.url), join(project, name), { recursive: true })
  }
  const dist = join(project, 'dist')
  const read = (file) => readFile(join(dist, file), 'utf8')
  const options = {
    cwd: project, env: { ...process.env, SITE_URL: 'https://example.test/records/' }
  }
  const build = () => execFileSync(process.execPath, ['build.mjs'], options)
  build()

  const home = await read('index.html')
  assert.match(home, /href="music\/no-man\/">Explore release/)
  assert.match(home, /https:\/\/example\.test\/records\//)
  const noMan = await read('music/no-man/index.html')
  assert.match(noMan, /<h1>No Man<\/h1>/)
  assert.match(noMan, /Still from the No Man project/)
  assert.doesNotMatch(noMan, /<h2>Listen<\/h2>/)
  assert.doesNotMatch(await read('contact/index.html'), /mailto:/)
  assert.match(await read('404.html'), /href="\/records\/style.css"/)

  const siteFile = join(project, 'content/site.json')
  const site = JSON.parse(await readFile(siteFile, 'utf8'))
  site.latest = 'sample-album'
  site.contactEmail = 'artist@example.test'
  await writeFile(siteFile, JSON.stringify(site))
  const albumFile = join(project, 'content/releases/sample-album.json')
  const album = {
    slug: 'sample-album', title: 'Sample & Album', type: 'Album', date: '2024-02-29',
    description: ['Details <here>.'], artwork: { file: 'no-man-still.jpg', alt: 'Sample cover' },
    tracks: [{ title: 'First track', duration: '3:05' }, { title: 'Second track' }],
    links: [{ label: 'Test platform', url: 'https://example.test/album?a=1&b=2' }]
  }
  await writeFile(albumFile, JSON.stringify(album))
  build()
  const albumPage = await read('music/sample-album/index.html')
  assert.match(albumPage, /<h1>Sample &amp; Album<\/h1>/)
  assert.match(albumPage, /Details &lt;here&gt;\./)
  assert.match(albumPage, /datetime="2024-02-29"/)
  assert.match(albumPage, /First track.*3:05.*Second track/)
  assert.match(albumPage, /href="https:\/\/example\.test\/album\?a=1&amp;b=2"/)
  assert.match(await read('contact/index.html'), /mailto:artist@example\.test/)
  assert.match(await read('index.html'), /Explore single/)
  assert.match(await read('sitemap.xml'), /\/records\/music\/sample-album\//)

  for (const file of ['index.html', 'about/index.html', 'contact/index.html', 'music/index.html', 'music/no-man/index.html', 'music/sample-album/index.html']) {
    for (const [, target] of (await read(file)).matchAll(/(?:href|src)="(?!#|https:|mailto:)([^"]+)"/g)) {
      const local = new URL(target, 'https://example.test/' + file).pathname
      await stat(join(dist, local.endsWith('/') ? local + 'index.html' : local))
    }
  }
  album.links[0].url = 'javascript:void(0)'
  await writeFile(albumFile, JSON.stringify(album))
  const invalid = spawnSync(process.execPath, ['build.mjs'], { ...options, encoding: 'utf8' })
  assert.equal(invalid.status, 1)
  assert.match(invalid.stderr, /use labeled HTTPS listening links/)
  assert.equal(await read('music/sample-album/index.html'), albumPage)
})
