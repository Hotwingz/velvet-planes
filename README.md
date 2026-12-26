# Velvet Planes

A static artist site with plain HTML and CSS output. Node.js 22 or newer builds it without installing dependencies. The site uses local assets and system fonts and makes no third-party requests. All site source and content live in this project. The No Man illustration is track 06. The optional player opens the captioned Lyrical Reel. Original site assets in archive/ stay outside the build.

## Local development

```sh
npm test
npm run build
npm run preview
```

Open [the local preview](http://127.0.0.1:4173/). Rebuild after edits and refresh the browser. The generated site is in `dist/`.

## Add a release

1. Copy `content/releases/no-man.json` to a new file under `content/releases/`. Keep the `slug` unique and stable. It becomes the release URL under `music/`.
2. Set `title` and `type` (`Album`, `EP`, or `Single`). Supply a confirmed date as `YYYY-MM-DD` or leave it `null`.
3. Add approved release notes to `description` as an array of plain-text paragraphs. Add `tracks` in running order with a `title` and optional `duration` such as `3:42`.
4. Put the approved image in `src/media/` and set `artwork` to an object with `file`, descriptive `alt`, and an optional `caption`. Use `editorialImage` for a credited project still when official artwork is unavailable. Use `null` for an unused image field.
5. Add verified platform URLs to `links` as objects containing `label` and `url`. Use an empty array while links are pending.
6. The homepage features No Man. Update the quote, album links and player in build.mjs when changing the featured single. Add verified Instagram or artist links to profiles in content/site.json using label and url.
7. Test and build locally. Wait for artist approval before publishing. A push to `main` triggers the publishing workflow once Pages is enabled.

Edit `content/site.json` to update the About copy or set `contactEmail` to an approved public collaboration address. Once set, the address appears in a copy button with a manual selection fallback. Keep drafts and private contact data outside the public repository.

## Publish on GitHub Pages

1. Push the source to a public GitHub repository on branch `main`.
2. In **Settings → Pages**, choose **GitHub Actions** as the source. Run **Publish to GitHub Pages** from the **Actions** tab if the initial push ran before Pages was enabled.
3. Open the URL reported by the deployment. The GitHub-provided subdomain is free. The workflow supplies the public base URL for canonical URLs, sharing metadata, the sitemap, and custom 404 links.

For another static host, set `SITE_URL` or the `url` field in `content/site.json` to the final HTTPS URL, build, and upload the contents of `dist/`. Configure directory indexes and use `404.html` for missing routes.

[GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
