import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const json = async (file) => JSON.parse(await readFile(join(root, 'content', file), 'utf8'))
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char])
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const imagePattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*\.(?:webp|avif|png|jpe?g)$/i
const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
const https = (value) => {
  const parsed = URL.parse(value)
  return parsed?.protocol === 'https:' && !parsed.username && !parsed.password ? parsed : null
}
const paragraphs = (values) => values.map((value) => '<p>' + esc(value) + '</p>').join('')
const arrow = '<span aria-hidden="true">↗</span>'
const dateLabel = (date) => new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
const media = (release) => release.artwork ?? release.editorialImage

const site = await json('site.json')
const releaseFiles = (await readdir(join(root, 'content/releases'))).filter((file) => file.endsWith('.json')).sort()
const releases = await Promise.all(releaseFiles.map((file) => json('releases/' + file)))
const bySlug = new Map()
const siteUrl = process.env.SITE_URL || site.url
const baseUrl = siteUrl ? https(siteUrl) : null
assert(!siteUrl || (baseUrl && !baseUrl.search && !baseUrl.hash), 'Set url to the public HTTPS site URL without a query or fragment.')
if (baseUrl && !baseUrl.pathname.endsWith('/')) baseUrl.pathname += '/'
assert(nonempty(site.name) && nonempty(site.description), 'Set the artist name and description.')
assert(Array.isArray(site.about) && site.about.length && site.about.every(nonempty), 'Set the About paragraphs.')
assert(!site.contactEmail || emailPattern.test(site.contactEmail), 'Set a valid contactEmail.')

for (const release of releases) {
  const { slug, title, type, date, description, artwork, editorialImage, tracks, links } = release
  assert(nonempty(slug) && slugPattern.test(slug) && !bySlug.has(slug), 'Invalid or duplicate release slug: ' + slug)
  assert(nonempty(title) && ['Album', 'EP', 'Single'].includes(type), slug + ': set a title and valid release type.')
  if (date) {
    const parsedDate = new Date(date)
    assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+parsedDate) && parsedDate.toISOString().slice(0, 10) === date, slug + ': invalid release date.')
  }
  assert(Array.isArray(description) && description.every(nonempty), slug + ': description must contain paragraphs.')
  assert(Array.isArray(tracks) && tracks.every((track) => nonempty(track?.title) && (!track.duration || /^\d+:[0-5]\d$/.test(track.duration))), slug + ': invalid tracklist.')
  assert(Array.isArray(links) && links.every((link) => nonempty(link?.label) && nonempty(link.url) && https(link.url)), slug + ': use labeled HTTPS listening links.')
  for (const image of [artwork, editorialImage, ...tracks.map(t => t.artwork)].filter(Boolean)) {
    assert(nonempty(image.file) && imagePattern.test(image.file) && nonempty(image.alt), slug + ': an image needs a local filename and alt text.')
    assert((await stat(join(root, 'src/media', image.file))).isFile(), slug + ': image missing.')
    if (image.small) assert(imagePattern.test(image.small) && (await stat(join(root, 'src/media', image.small))).isFile(), 'Invalid small image')
  }
  bySlug.set(slug, release)
}
assert(bySlug.get(site.featured)?.type === 'Single', 'Set featured to a known single slug.')
releases.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title))
const portrait = { file: 'portrait.jpg', small: 'portrait-small.jpg', alt: 'The tousle-haired Velvet Planes character in blue halftone print.' }
assert(site.profiles.every(link => nonempty(link.label) && https(link.url)), 'Invalid profile')
const featured = bySlug.get(site.featured)
const routes = new Map()
const releaseRoute = (release) => 'music/' + release.slug + '/'
const absolute = (path) => baseUrl ? new URL(path, baseUrl).href : null
const urlPath = (path) => path ? path : './'

function frame(route, active, title, description, content, image = portrait, structured = null) {
  const prefix = '../'.repeat(route.split('/').filter(Boolean).length - Number(route.endsWith('.html')))
  const path = (target) => route === '404.html' ? (baseUrl?.pathname ?? '/') + target : urlPath(prefix + target)
  const canonical = route === '404.html' ? null : absolute(route)
  const shareImage = image && absolute('media/' + image.file)
  const fullTitle = title ? title + ' | ' + site.name : site.name + ' | No Man'
  const nav = [['Home', ''], ['Music', 'music/'], ['About', 'about/'], ['Contact', 'contact/']]
    .map(([label, target]) => '<a href="' + path(target) + '"' +
      (active === label ? ' class="selected"' : '') + (route === target ? ' aria-current="page"' : '') + '>' + label + '</a>').join('')
  const data = structured ? '<script type="application/ld+json">' + JSON.stringify(structured).replace(/</g, '\\u003c') + '</script>' : ''
  return '<!doctype html>\n' +
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="theme-color" content="#141819"><title>' + esc(fullTitle) + '</title><meta name="description" content="' + esc(description) + '">' +
    (route === '404.html' ? '<meta name="robots" content="noindex">' : '') +
    (canonical ? '<link rel="canonical" href="' + esc(canonical) + '"><meta property="og:url" content="' + esc(canonical) + '">' : '') +
    '<meta property="og:type" content="website"><meta property="og:title" content="' + esc(fullTitle) + '">' +
    '<meta property="og:description" content="' + esc(description) + '">' +
    (shareImage ? '<meta property="og:image" content="' + esc(shareImage) + '"><meta property="og:image:alt" content="' + esc(image.alt) + '">' : '') +
    '<link rel="icon" href="' + path('media/icon.png') + '" type="image/png"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="' + path('style.css') + '">' + data +
    '</head><body><a class="skip" href="#main">Skip to content</a><header class="masthead wrap">' +
    '<a class="wordmark" href="' + path('') + '"><span class="mark" aria-hidden="true"></span>' + esc(site.name) + '</a>' +
    '<nav aria-label="Main navigation">' + nav + '</nav></header><main id="main" class="wrap">' + content +
    '</main><footer class="footer wrap"><span>' + esc(site.name) + ' <span class="footer-role">· Belgium</span></span>' +
    '<a href="' + path('contact/') + '">Get in touch ' + arrow + '</a></footer></body></html>\n'
}

function picture(release, prefix, variant, eager = false) {
  const image = media(release)
  if (!image) return '<div class="art fallback ' + variant + '" aria-hidden="true"><span>' + esc(release.title) + '</span></div>'
  return '<div class="art ' + variant + (release.artwork ? ' cover' : ' still') + '">' +
    '<img src="' + prefix + 'media/' + esc(image.file) + '" alt="' + esc(image.alt) + '" ' +
    (image.small ? 'srcset="' + prefix + 'media/' + image.small + ' 600w, ' + prefix + 'media/' + image.file + ' 1200w" sizes="(max-width: 768px) 91vw, (max-width: 1300px) 44vw, 600px" ' : '') +
    (eager ? 'fetchpriority="high"' : 'loading="lazy"') + ' decoding="async"></div>'
}

function figure(release, prefix, variant) {
  const image = media(release)
  return '<figure>' + picture(release, prefix, variant, true) +
    (image?.caption ? '<figcaption>' + esc(image.caption) + '</figcaption>' : '') + '</figure>'
}

function card(release, prefix) {
  return '<li><a class="release-card" href="' + prefix + releaseRoute(release) + '">' +
    picture(release, prefix, 'thumbnail') + '<div class="card-info"><div><span class="kicker">' + esc(release.type) +
    '</span><h2>' + esc(release.title) + '</h2></div>' + arrow + '</div></a></li>'
}

const artist = { '@context': 'https://schema.org', '@type': 'Person', name: site.name, description: site.description, jobTitle: 'Lyricist and writer', url: absolute('') ?? undefined }
function reel(prefix) {
  return `<a class="button" data-play href="${prefix}media/no-man.mp4"><span aria-hidden="true">▶</span> Play reel · 0:21</a>
    <dialog aria-label="No Man reel"><form method="dialog"><button>Close ×</button></form>
    <video controls playsinline preload="none" aria-label="No Man — a face splits into panels revealing a moonlit city">
    <track kind="captions" label="English" srclang="en" src="${prefix}media/no-man.vtt"></video></dialog>
    <script defer src="${prefix}player.js"></script>`
}
const albums = releases.filter(r => r.type === 'Album').sort((a,b) => Number(b.slug === 'velvet-chains') - Number(a.slug === 'velvet-chains'))
const albumGrid = prefix => '<ul class="release-grid">' + albums.map(r => card(r,prefix)).join('') + '</ul>'
routes.set('', frame('', 'Home', null, site.description,
  `<section class="hero"><div class="hero-copy"><p class="kicker">Velvet Chains &nbsp; / &nbsp; 06</p>
  <h1>${esc(featured.title)}</h1><blockquote>“Called God this morning.”</blockquote>
  <div class="actions">${reel('')}<a class="text-link" href="${releaseRoute(featured)}">Explore single ${arrow}</a></div></div>
  ${figure(featured,'','detail-art')}</section>
  <section class="shelf"><h2>Albums</h2>${albumGrid('')}</section>`, media(featured), artist))
routes.set('music/', frame('music/', 'Music', 'Discography', 'Velvet Chains and Cirque Cosmique by Velvet Planes.',
  '<header class="page-heading"><h1>Discography</h1></header>' + albumGrid('../') +
  '<a class="text-link single" href="no-man/">Featured single · No Man ' + arrow + '</a>', albums.length ? media(albums[0]) : portrait))

const chains = bySlug.get('velvet-chains')
const songs = chains.tracks
const songPaths = new Set()
for (const [index, song] of songs.entries()) {
  const { title, slug, artwork } = song
  assert(slugPattern.test(slug) && !songPaths.has(slug) && (!bySlug.has(slug) || slug === featured.slug), 'Invalid track route')
  songPaths.add(slug)
  assert(!/[\\/]/.test(title), 'Invalid lyric filename')
  const lyrics = await readFile(join(root, 'content/lyrics', title + '.txt'), 'utf8')
  assert(nonempty(lyrics) && !lyrics.includes('\uFFFD'), 'Check lyrics for ' + title)
  const neighbor = (offset, label) => {
    const target = songs[(index + offset + songs.length) % songs.length]
    return `<a href="../${target.slug}/"><span class="kicker">${label}</span>${esc(target.title)}</a>`
  }
  const route = releaseRoute(song)
  const summary = `Official lyrics for ${title} by Velvet Planes, track ${index+1} on Velvet Chains.`
  const single = slug === featured.slug
  const links = single ? featured.links.map(link => `<a class="text-link" href="${esc(link.url)}">${esc(link.label)}</a>`).join('') : ''
  routes.set(route, frame(route, 'Music', title, summary,
    `<a class="back text-link" href="../velvet-chains/">← Velvet Chains</a>
    <article class="booklet">
      <header><p class="kicker">Track ${String(index+1).padStart(2,'0')} &nbsp; / &nbsp; Lyrics</p><h1>${esc(title)}</h1></header>
      <aside aria-label="Track artwork${single ? ' and reel' : ''}">
        <a href="../../media/${artwork.file}">${figure(song, '../../', 'detail-art')}</a>
        ${single ? '<div class="actions">' + reel('../../') + links + '</div>' : ''}
      </aside>
      <div class="lyrics">${esc(lyrics)}</div>
    </article>
    <nav class="turn" aria-label="Album tracks">${neighbor(-1,'← Previous')}${neighbor(1,'Next →')}</nav>`,
    artwork, { '@context':'https://schema.org', '@type':'MusicRecording', name:title, url:absolute(route),
      image:absolute('media/'+artwork.file), byArtist:{'@type':'MusicGroup',name:site.name},
      inAlbum:{'@type':'MusicAlbum',name:chains.title,url:absolute(releaseRoute(chains))} }))
}


for (const release of releases) {
  if (songPaths.has(release.slug)) continue
  const { title, type, date, description, tracks, links } = release
  const route = releaseRoute(release)
  const summary = description[0] ?? (title + ', a ' + type.toLowerCase() + ' by ' + site.name + '.')
  const recording = (track) => ({ '@type': 'MusicRecording', name: track.title })
  const metadata = {
    '@context': 'https://schema.org', '@type': type === 'Single' && tracks.length <= 1 ? 'MusicRecording' : 'MusicAlbum',
    name: title, byArtist: { '@type': 'Person', name: site.name }, description: summary,
    url: absolute(route) ?? undefined, datePublished: date || undefined,
    image: release.artwork ? absolute('media/' + release.artwork.file) ?? undefined : undefined,
    sameAs: links.length ? links.map((link) => link.url) : undefined
  }
  if (metadata['@type'] === 'MusicAlbum' && tracks.length) metadata.track = tracks.map(recording)
  const tracklist = tracks.length && type !== 'Single' ? '<section><h2>' + (release === chains ? 'Tracks &amp; lyrics' : 'Tracklist') + '</h2><ol class="tracklist">' +
    tracks.map(({ title, duration, artwork }, i) => '<li>' +
      (artwork ? '<a href="' + (release === chains ? '../' + tracks[i].slug + '/' : '../../media/' + artwork.file) + '">' +
        picture({ artwork }, '../../', 'thumbnail') + '<span class="kicker">0' + (i+1) + '</span> ' + esc(title) + ' ' + arrow + '</a>' : '<span>' + esc(title) + '</span>') +
      (duration ? '<span class="duration">' + esc(duration) + '</span>' : '') + '</li>').join('') + '</ol></section>' : ''
  const listening = links.length ? '<section><h2>Listen</h2><ul class="listening">' +
    links.map(({ label, url }) => '<li><a class="button" href="' + esc(url) + '" rel="noreferrer">' + esc(label) + ' ' + arrow + '</a></li>').join('') +
    '</ul></section>' : ''
  routes.set(route, frame(route, 'Music', title, summary,
    '<a class="back text-link" href="../"><span aria-hidden="true">←</span> Discography</a>' +
    '<article class="release-detail"><div><header class="detail-heading"><p class="kicker">' +
    esc(release === featured ? 'Featured single' : type) + '</p><h1>' + esc(title) + '</h1>' +
    (date ? '<time datetime="' + esc(date) + '">' + esc(dateLabel(date)) + '</time>' : '') + '</header>' +
    (description.length ? '<div class="prose">' + paragraphs(description) + '</div>' : '') +
    listening + '</div>' +
    figure(release, '../../', 'detail-art') + '</article>' + tracklist, media(release), metadata))
}

routes.set('about/', frame('about/', 'About', 'About', site.description,
  '<article class="release-detail bio"><div><p class="kicker">About</p><h1>Velvet Planes</h1><div class="prose">' +
  paragraphs(site.about) + '<a class="text-link" href="../music/">Discography ' + arrow + '</a></div></div>' +
  figure({ artwork: portrait }, '../', 'detail-art') + '</article>', portrait, artist))
routes.set('contact/', frame('contact/', 'Contact', 'Contact', 'Independent radio, features, collaborations and commissioned lyrics.',
  '<section class="editorial"><h1>Contact</h1><div class="prose"><p>For collaborations, songwriting, commissioned lyrics, radio enquiries or simply to get in touch:</p>' +
  (site.contactEmail ? `<div class="contact-copy">
    <button hidden type="button" class="copy-email" aria-label="Copy email address ${esc(site.contactEmail)}">
      <span>${esc(site.contactEmail)}</span>
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
        <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>
      </svg>
    </button>
    <input readonly aria-label="Email address for manual copying" value="${esc(site.contactEmail)}">
    <p role="status"></p>
    <script defer src="../copy-email.js"></script>
  </div>` : '') +
  site.profiles.map(link => '<a class="text-link" href="' + esc(link.url) + '">' + esc(link.label) + ' ' + arrow + '</a>').join(' ') +
  (!site.contactEmail && !site.profiles.length ? '<p>Contact details are currently unavailable.</p>' : '<p>Belgium</p>') + '</div></section>'))
routes.set('404.html', frame('404.html', '', 'Page not found', 'This page could not be found.',
  '<section class="editorial"><header><p class="kicker">404</p><h1>Page not found</h1></header><div class="prose"><a class="text-link" href="' +
  esc(baseUrl?.pathname ?? '/') + '">Return home ' + arrow + '</a></div></section>'))

const output = join(root, 'dist')
const staging = await mkdtemp(join(root, '.build-'))
try {
  await cp(join(root, 'src'), staging, { recursive: true })
  for (const [route, html] of routes) {
    if (!route.endsWith('.html')) await mkdir(join(staging, route), { recursive: true })
    await writeFile(join(staging, route.endsWith('.html') ? route : route + 'index.html'), html)
  }
  if (baseUrl) {
    const sitemap = [...routes.keys()].filter((route) => route !== '404.html')
      .map((route) => '<url><loc>' + esc(absolute(route)) + '</loc></url>').join('')
    await writeFile(join(staging, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + sitemap + '</urlset>\n')
  }
  await writeFile(join(staging, '.nojekyll'), '')
  await rm(output, { recursive: true, force: true })
  await rename(staging, output)
} finally {
  await rm(staging, { recursive: true, force: true })
}
console.log('Built ' + routes.size + ' pages in dist/.')
