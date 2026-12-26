---
title: The favicon blog
description: "How favicons work: files and sizes, dark mode, search results, APIs that find any site's icon, and the security side of small pictures."
---

# The favicon blog

The articles of [favicons.page/blog](https://favicons.page/blog/). The lists below are the menu of the site.

## Basics

- [The complete favicon guide](favicon-guide.md)
- [Favicon sizes](favicon-sizes.md)
- [Favicon formats](favicon-formats.md)
- [Obsolete favicon tags](obsolete-favicon-tags.md)
- [How browsers choose a favicon](how-browsers-choose-favicons.md)
- [Favicon history](favicon-history.md)

## Make your own

- [SVG favicons and dark mode](svg-favicon-dark-mode.md)
- [Design for 16 pixels](favicon-design-16px.md)
- [Manifest and app icons](web-app-manifest-icons.md)
- [Favicons in frameworks](favicon-frameworks.md)
- [Favicon performance](favicon-performance.md)
- [A favicon that does not update](favicon-not-updating.md)
- [Favicons in Google Search](favicon-google-search.md)

## Get any site's icon

- [Favicon APIs compared](favicon-api-comparison.md)
- [Google's favicon API](google-favicon-api.md)
- [Write a favicon fetcher](build-favicon-fetcher.md)
- [Self-hosted favicon services](self-hosted-favicon-services.md)

## Security and law

- [SVG favicon security](svg-favicon-security.md)
- [SSRF in favicon fetchers](favicon-ssrf.md)
- [Privacy of favicon services](favicon-service-privacy.md)
- [Favicon supercookies](favicon-supercookies.md)
- [Favicon hashes](favicon-hash.md)
- [Favicons in phishing and malware](favicon-phishing-malware.md)
- [Copyright and trademarks](favicon-copyright-trademark.md)

## Write an article

1. Add `<address>.md` with `title` (up to 60 characters), `description` (up to 160), `date`, `banner` (a description of the banner) and, after a later change, `updated`.
2. Add the banner as `images/<address>.jpg` (1200 × 630) and `images/<address>.webp` (480 × 252). [banners/banners.json](banners/banners.json) has the model, the prompt of the style and the scene of every article: add a scene and run `OPENROUTER_API_KEY=... bun banners/generate.ts <address>`, which also compresses them. Other pictures are SVG with `width` and `height`, named `images/<address>-<name>.svg`, and go through `bunx svgo@4.1.0 --multipass -f images`.
3. List the article above.
4. Look at it: check this branch out into `blog/` of a checkout of `main` and run `mise run docs` there.

A push builds the articles, refuses dead links, and publishes the site.

## License

The articles and pictures are licensed under [CC BY 4.0](LICENSE). You may copy, translate and change them, also commercially, if you name favicons.page, link to the article and say what you changed:

> From ["The complete favicon guide"](https://favicons.page/blog/favicon-guide) by favicons.page, CC BY 4.0
