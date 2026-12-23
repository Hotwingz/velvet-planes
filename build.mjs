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
  for (const image of [artwork, editorialImage].filter(Boolean)) {
    assert(nonempty(image.file) && imagePattern.test(image.file) && nonempty(image.alt), slug + ': an image needs a local filename and alt text.')
    assert((await stat(join(root, 'src/media', image.file))).isFile(), slug + ': image missing.')
  }
  bySlug.set(slug, release)
}
assert(bySlug.has(site.latest), 'Set latest to a known release slug.')
assert(bySlug.get(site.featured)?.type === 'Single', 'Set featured to a known single slug.')
releases.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title))
const latest = bySlug.get(site.latest)
const featured = bySlug.get(site.featured)
const routes = new Map()
const releaseRoute = (release) => 'music/' + release.slug + '/'
const absolute = (path) => baseUrl ? new URL(path, baseUrl).href : null
const urlPath = (path) => path ? path : './'

function frame(route, active, title, description, content, image = null, structured = null) {
  const prefix = '../'.repeat(route.split('/').filter(Boolean).length - Number(route.endsWith('.html')))
  const path = (target) => route === '404.html' ? (baseUrl?.pathname ?? '/') + target : urlPath(prefix + target)
  const canonical = route === '404.html' ? null : absolute(route)
  const shareImage = image && absolute('media/' + image.file)
  const fullTitle = title ? title + ' | ' + site.name : site.name + ' | Lyricist & songwriter'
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
    '<link rel="icon" href="' + path('icon.svg') + '" type="image/svg+xml"><link rel="stylesheet" href="' + path('style.css') + '">' + data +
    '</head><body><a class="skip" href="#main">Skip to content</a><header class="masthead wrap">' +
    '<a class="wordmark" href="' + path('') + '"><span class="mark" aria-hidden="true"></span>' + esc(site.name) + '</a>' +
    '<nav aria-label="Main navigation">' + nav + '</nav></header><main id="main" class="wrap">' + content +
    '</main><footer class="footer wrap"><span>' + esc(site.name) + ' <span class="footer-role">· Lyricist &amp; songwriter</span></span>' +
    '<a href="' + path('contact/') + '">Get in touch ' + arrow + '</a></footer></body></html>\n'
}

function picture(release, prefix, variant, eager = false) {
  const image = media(release)
  if (!image) return '<div class="art fallback ' + variant + '" aria-hidden="true"><span>' + esc(release.title) + '</span></div>'
  return '<div class="art ' + variant + (release.artwork ? ' cover' : ' still') + '">' +
    '<img src="' + prefix + 'media/' + esc(image.file) + '" alt="' + esc(image.alt) + '" ' +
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

const artist = { '@context': 'https://schema.org', '@type': 'Person', name: site.name, description: site.description, jobTitle: 'Lyricist and songwriter', url: absolute('') ?? undefined }
const latestIsFeatured = latest === featured
routes.set('', frame('', 'Home', null, site.description,
  '<section class="hero"><div class="hero-copy"><h1>' + esc(site.name) + '</h1>' +
  '<p class="intro">Independent Belgian lyricist<br>and songwriter.</p></div>' +
  '<div class="hero-feature">' + figure(latest, '', 'landscape') +
  '<div class="hero-record"><div><p class="kicker">Latest release' + (latestIsFeatured ? ' / Featured single' : '') + '</p><h2>' + esc(latest.title) +
  '</h2></div><a class="button" href="' + releaseRoute(latest) + '">Explore release ' + arrow + '</a></div></div></section>' +
  (latestIsFeatured ? '' : '<section class="featured"><div><p class="kicker">Featured single</p><h2>' + esc(featured.title) +
    '</h2><a class="text-link" href="' + releaseRoute(featured) + '">Explore single ' + arrow + '</a></div>' + figure(featured, '', 'landscape') + '</section>') +
  '<section class="home-bottom"><div><h2>The discography</h2><a class="text-link" href="music/">Browse the releases ' + arrow +
  '</a></div><div><h2>About Velvet Planes</h2><a class="text-link" href="about/">The words and the process ' + arrow + '</a></div></section>',
  media(latest), artist))

routes.set('music/', frame('music/', 'Music', 'Discography', 'Explore the releases by ' + site.name + '.',
  '<header class="page-heading"><h1>Discography</h1></header><ul class="release-grid">' +
  releases.map((release) => card(release, '../')).join('') + '</ul>', media(latest)))

for (const release of releases) {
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
  const tracklist = tracks.length ? '<section><h2>Tracklist</h2><ol class="tracklist">' +
    tracks.map(({ title, duration }) => '<li><span>' + esc(title) + '</span>' +
      (duration ? '<span class="duration">' + esc(duration) + '</span>' : '') + '</li>').join('') + '</ol></section>' : ''
  const listening = links.length ? '<section><h2>Listen</h2><ul class="listening">' +
    links.map(({ label, url }) => '<li><a class="button" href="' + esc(url) + '" rel="noreferrer">' + esc(label) + ' ' + arrow + '</a></li>').join('') +
    '</ul></section>' : ''
  routes.set(route, frame(route, 'Music', title, summary,
    '<a class="back text-link" href="../"><span aria-hidden="true">←</span> Discography</a>' +
    '<article class="release-detail"><div><header class="detail-heading"><p class="kicker">' +
    esc(release === featured ? 'Featured single' : type) + '</p><h1>' + esc(title) + '</h1>' +
    (date ? '<time datetime="' + esc(date) + '">' + esc(dateLabel(date)) + '</time>' : '') + '</header>' +
    (description.length ? '<div class="prose">' + paragraphs(description) + '</div>' : '') + tracklist + listening + '</div>' +
    figure(release, '../../', 'detail-art') + '</article>', media(release), metadata))
}

routes.set('about/', frame('about/', 'About', 'About', site.description,
  '<article class="editorial"><header><p class="kicker">About</p><h1>' + esc(site.name) + '</h1></header><div class="prose">' +
  paragraphs(site.about) + '<a class="text-link" href="../music/">Explore the discography ' + arrow + '</a></div></article>', null, artist))
routes.set('contact/', frame('contact/', 'Contact', 'Contact', 'Collaborations and commissioned lyrics with ' + site.name + '.',
  '<section class="editorial"><header><h1>Contact</h1></header><div class="prose"><h2>Collaborations &amp; commissioned lyrics</h2>' +
  (site.contactEmail ? '<a class="button" href="mailto:' + esc(site.contactEmail) + '">' + esc(site.contactEmail) + ' ' + arrow + '</a>' :
    '<p>Contact details are currently unavailable.</p>') + '</div></section>'))
routes.set('404.html', frame('404.html', '', 'Page not found', 'This page could not be found.',
  '<section class="editorial"><header><h1>Page not found</h1></header><div class="prose"><a class="text-link" href="' +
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
