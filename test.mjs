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
  assert.match(home, /href="music\/no-man\/">Explore single/)
  assert.match(home, /https:\/\/example\.test\/records\//)
  const noMan = await read('music/no-man/index.html')
  assert.match(noMan, /<h1>No Man<\/h1>/)
  assert.match(noMan, /no-man.mp4/)
  assert.doesNotMatch(noMan, /<h2>Listen<\/h2>/)
  const contact = await read('contact/index.html')
  assert.doesNotMatch(contact, /mailto:/i)
  assert.match(contact, /Copy email address VelvetPlanes@gmail\.com/)
  assert.match(contact, /readonly .*value="VelvetPlanes@gmail\.com"/)
  assert.match(await read('404.html'), /href="\/records\/style.css"/)

  const chains = await read('music/velvet-chains/index.html')
  assert.equal(chains.match(/<li>/g).length, 8)
  assert.doesNotMatch(await read('music/cirque-cosmique/index.html'), /Tracklist|datetime=/)
  assert.match(home, /preload="none"/)
  const { tracks } = JSON.parse(await readFile(join(project, 'content/releases/velvet-chains.json'), 'utf8'))
  for (const [i, track] of tracks.entries()) {
    const page = await read('music/' + track.slug + '/index.html')
    const source = await readFile(join(project, 'content/lyrics', track.title + '.txt'), 'utf8')
    const text = page.match(/<div class="lyrics">([\s\S]*?)<\/div>/)[1]
      .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
    assert.equal(text, source)
    for (const offset of [-1, 1]) {
      const neighbor = tracks[(i + offset + tracks.length) % tracks.length]
      assert.ok(page.includes('href="../' + neighbor.slug + '/"'))
    }
    assert.ok(chains.includes('href="../' + track.slug + '/"'))
  }

  const siteFile = join(project, 'content/site.json')
  const site = JSON.parse(await readFile(siteFile, 'utf8'))
  site.contactEmail = 'artist@example.test'
  await writeFile(siteFile, JSON.stringify(site))
  const albumFile = join(project, 'content/releases/sample-album.json')
  const album = {
    slug: 'sample-album', title: 'Sample & Album', type: 'Album', date: '2024-02-29',
    description: ['Details <here>.'], artwork: { file: 'portrait.jpg', alt: 'Sample cover' },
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
  assert.match(await read('contact/index.html'), /Copy email address artist@example\.test/)
  assert.match(await read('index.html'), /Explore single/)
  assert.match(await read('sitemap.xml'), /\/records\/music\/sample-album\//)

  for (const file of ['index.html', 'about/index.html', 'contact/index.html', 'music/index.html', 'music/no-man/index.html', 'music/cirque-cosmique/index.html', 'music/velvet-chains/index.html', 'music/sample-album/index.html']) {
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
