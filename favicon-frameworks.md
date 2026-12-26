---
title: Favicons in Next.js, Vite, Astro, WordPress and others
description: Where favicon files go and who writes the tags in Next.js, Vite, Astro, Nuxt, SvelteKit, WordPress, Rails, Django and more, with the trap in each one.
date: 2026-12-27
banner: An open rusty toolbox in a garage with a glowing orange tile among the tools
---

# Favicons in Next.js, Vite, Astro, WordPress and others

To add a favicon in most frameworks, put the files in `public/` or `static/` and write the `<link>` tags in the base template. Next.js and WordPress write the tags for you. The usual trap is a site in a subfolder such as `example.com/app/`: many frameworks leave the icon address without the `/app`, and the icon disappears.

## Favicon setup by framework

| Framework | Files go in | Tags are written | Subfolder in the address |
| --- | --- | --- | --- |
| [Next.js 16.5](#nextjs) | `app/` | By Next.js | Added, with a bug |
| [Vite 8.4](#vite) | `public/` | In `index.html` | Added |
| [Astro 7.5](#astro) | `public/` | In your layout | **You add it** |
| [Nuxt 4.7](#nuxt) | `public/` | In `app.vue` | **You add it** |
| [SvelteKit 3.7](#sveltekit) | `static/` | In `app.html` | Added by a placeholder |
| [React Router 8.5](#react-router-and-remix) | `public/` | In `root.tsx` | **You add it** |
| [Angular 22.3](#angular) | `public/` | In `index.html` | Added by `<base>` |
| [WordPress 7.2](#wordpress) | Media library | By WordPress | Added |
| [Docusaurus 3.10](#docusaurus) | `static/` | By the `favicon` option | Added for that option only |
| [VitePress 1.6](#vitepress) | `public/` in the docs folder | In the config | **You add it** |
| [Hugo 0.173](#hugo) | `static/` | In your template | Added by `relURL` |
| [Rails 8.1](#rails) | `app/assets/images/` | In the layout | Added by a helper |
| [Django 6.1](#django) | `static/` | In the base template | Added by `{% static %}` |

We built a small project with each of these versions on 27 December 2026 and read the HTML that came out. We tested each one in a subfolder too.

The examples use `favicon.ico`, `icon.svg` and `apple-touch-icon.png`. The [favicon guide](./favicon-guide.md) explains why these three are enough, how to make them, and why the SVG tag needs `sizes="any"`. Most starter projects ship the framework's own logo as the favicon, so replace every icon file you find. A default icon also [tells scanners which software you run](./favicon-hash.md).

## Why the favicon is missing in a subfolder

![A page at example.com/app/ asks for two addresses. /favicon.ico leaves the app folder and gets a 404, which happens by default in Astro, Nuxt, React Router and VitePress. /app/favicon.ico is found, which Vite, Docusaurus and Next.js image files do for you.](images/favicon-frameworks-subpath.svg)

An address that starts with `/` begins at the domain, not at your app. If the app lives in `/app/`, then `/favicon.ico` belongs to whatever runs at the root. It works on your machine, where the app is usually at the root, and breaks after the deploy.

## Next.js

With the App Router, write no tags. Next.js makes them from [files in `app/` with fixed names](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons):

```text
app/
  favicon.ico
  icon.svg
  apple-icon.png
  layout.tsx
```

The Apple file is `apple-icon.png` here, not `apple-touch-icon.png`. Next.js adds a hash to each address, as in `/icon.svg?icon.3ycij….svg`, so a changed icon gets a new URL.

To draw the icon in code, replace `icon.svg` with `app/icon.tsx`:

```ts
import { ImageResponse } from 'next/og'

export const size = { width: 32, height: 32 }
export const contentType = 'image/png'

export default function Icon() {
  const style = {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#e8613c',
    color: 'white',
    fontSize: 24,
  }
  return new ImageResponse(<div style={style}>A</div>, size)
}
```

Four traps:

- **`icon.tsx` with `basePath`.** Built with Turbopack, the default, the tag says `/icon` instead of `/app/icon` and gives a 404. The [bug is open](https://github.com/vercel/next.js/issues/87422). Use `icon.svg` or `icon.png`, or build with `next build --webpack`. With image files Turbopack got the folder right in our build. But next to an `icon` file it left out the tag for `favicon.ico`.
- **`icon.tsx` with `output: 'export'`.** The build stops until you add [`export const dynamic = 'force-static'`](https://nextjs.org/docs/app/guides/static-exports) to the file.
- **`metadata.icons` in the layout.** In our build it removed the tags for `icon.svg` and `apple-icon.png`, and its own address did not get the `basePath`. Use the files or the option, not both.
- **A login check in `proxy.ts`.** The [matcher in the documentation](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) skips `favicon.ico` but not the other icons, so they redirect to the login page. Add them:

```ts
export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|icon|apple-icon|sitemap.xml|robots.txt).*)',
  ],
}
```

Keep the pattern in one string, or the build fails. It also skips every page whose path starts with `/icon`.

With the older Pages Router, put the files in `public/` and write the tags in `pages/_document.tsx`. Next.js does not add the `basePath` to those, so write it yourself.

## Vite

Put the files in [`public/`](https://vite.dev/guide/assets#the-public-directory) and the tags in `index.html`. This covers plain React, Vue and Svelte apps too:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

Leave the subfolder out. Vite [adds `base` to addresses in HTML files](https://vite.dev/guide/build#public-base-path) during the build.

**The trap:** tags created in JavaScript are plain strings, and Vite does not touch them. Start those with `import.meta.env.BASE_URL`. A tag in `index.html` also stays without the folder if its file is not in `public/`, so check the name.

Keep `favicon.ico` in `public/`. If you link it from `src/`, it becomes something like `/assets/favicon-DFJtf77j.ico`, and programs that ask for `/favicon.ico` directly find nothing.

## Astro

Put the files in [`public/`](https://docs.astro.build/en/basics/project-structure/#public) and the tags in the layout that every page uses. Astro runs on Vite, but it does not change these addresses. [Its documentation](https://docs.astro.build/en/reference/configuration-reference/#base) asks you to add `base` yourself:

```html
---
const base = import.meta.env.BASE_URL.replace(/\/$/, '')
---
<link rel="icon" href={`${base}/favicon.ico`} sizes="32x32" />
<link rel="icon" href={`${base}/icon.svg`} type="image/svg+xml" sizes="any" />
<link rel="apple-touch-icon" href={`${base}/apple-touch-icon.png`} />
```

**The trap:** `BASE_URL` may or may not end with a slash, depending on your settings. Without the `replace`, we got `/appfavicon.ico` with one setting and `/app//favicon.ico` with another.

## Nuxt

Put the files in `public/`. The Nuxt documentation shows a link in `nuxt.config.ts`, which is fine at the root of a domain. It also says that such a link is [a literal path](https://nuxt.com/docs/4.x/getting-started/seo-meta). In our build it did not get the `app.baseURL`. This version in `app/app.vue` works in both cases:

```ts
// inside <script setup lang="ts">
const { baseURL } = useRuntimeConfig().app

useHead({
  link: [
    { rel: 'icon', href: `${baseURL}favicon.ico`, sizes: '32x32' },
    { rel: 'icon', href: `${baseURL}icon.svg`, type: 'image/svg+xml', sizes: 'any' },
    { rel: 'apple-touch-icon', href: `${baseURL}apple-touch-icon.png` },
  ],
})
```

**The trap:** if you set `app.cdnURL`, files from `public/` are served from the CDN. Use `cdnURL || baseURL` then, as the same page shows.

## SvelteKit

Put the files in `static/` and the tags in `src/app.html`. The [`%sveltekit.assets%` placeholder](https://svelte.dev/docs/kit/project-structure#Project-files-src) becomes the right path, with or without a subfolder:

```html
<link rel="icon" href="%sveltekit.assets%/favicon.ico" sizes="32x32">
<link rel="icon" href="%sveltekit.assets%/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="%sveltekit.assets%/apple-touch-icon.png">
```

**The trap:** a new project already imports a Svelte logo in `src/routes/+layout.svelte`. Delete that import and its `<link>`, or you will have two icons. An imported file under [4 KB](https://vite.dev/config/build-options#build-assetsinlinelimit) is also copied into the HTML of every page as a `data:` address.

## React Router and Remix

Put the files in `public/` and add them to the [`links` function](https://reactrouter.com/start/framework/route-module#links) in `app/root.tsx`:

```ts
const base = import.meta.env.BASE_URL

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: `${base}favicon.ico`, sizes: '32x32' },
  { rel: 'icon', href: `${base}icon.svg`, type: 'image/svg+xml', sizes: 'any' },
  { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` },
]
```

**The trap:** the starter has a `favicon.ico` but no tag for it. It works only because browsers try `/favicon.ico` on their own, and that stops in a subfolder. `BASE_URL` comes from `base` in `vite.config.ts`, so set it together with `basename`.

Remix 2 has [the same `links` function](https://v2.remix.run/docs/route/links/). Remix 3 is a different framework, and we did not test it.

## Angular

Put the files in [`public/`](https://angular.dev/reference/configs/file-structure) and the tags in `src/index.html`, without a slash at the start:

```html
<base href="/">
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
```

Relative addresses are right here because [`<base>`](https://angular.dev/guide/routing/router-reference#base-href) sets where they start. `ng build --base-href=/app/` changes that one tag, and the icons follow.

**The trap:** a slash. `href="/favicon.ico"` ignores the folder in `<base>`.

## WordPress

Open Settings, then General, then Site Icon, and choose a [square image of at least 512 px](https://wordpress.org/documentation/article/create-a-favicon/), best as PNG. WordPress cuts the smaller sizes and writes the tags. Before version 6.5 the setting was in Appearance, Customize, Site Identity.

The traps:

- **No SVG.** WordPress does not accept SVG uploads by default, so the icon is a bitmap.
- **`/favicon.ico` without a site icon.** WordPress [redirects it to its own logo](https://github.com/WordPress/WordPress/blob/7.2-branch/wp-includes/functions.php), so visitors may see a W. With a site icon set, the redirect goes to your 32 px file.
- **WordPress in `/blog/`.** That redirect exists [only at the root of a domain](https://github.com/WordPress/WordPress/blob/7.2-branch/wp-includes/class-wp-rewrite.php). Put a real `favicon.ico` in the domain's root folder.
- **Two sets of tags.** A theme or plugin may [change these tags](https://developer.wordpress.org/reference/hooks/site_icon_meta_tags/) or print its own. Search the page source for `rel="icon"` and keep one set.

## Docusaurus

Put the files in `static/img/`. The [`favicon` option](https://docusaurus.io/docs/api/docusaurus-config#favicon) takes one file. Use [`headTags`](https://docusaurus.io/docs/api/docusaurus-config#headTags) for the rest. These are the lines to add to your config:

```ts
export default {
  baseUrl: '/app/',
  favicon: 'img/favicon.ico',
  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'icon',
        href: '/app/img/icon.svg',
        type: 'image/svg+xml',
        sizes: 'any',
      },
    },
  ],
}
```

**The trap:** `favicon` gets the `baseUrl`, and `headTags` does not. Write the folder there yourself, as above.

The option also [writes its tag without `sizes`](https://github.com/facebook/docusaurus/blob/v3.10.0/packages/docusaurus/src/client/SiteMetadataDefaults.tsx), so desktop Chrome can show the ICO instead of the SVG. To avoid that, leave `favicon` out and add the ICO to `headTags` as well, with `sizes: '32x32'`.

## VitePress

Put the files in `docs/public/` and the tags in `.vitepress/config.mts`:

```ts
const base = '/app/'

export default {
  base,
  head: [
    ['link', { rel: 'icon', href: `${base}favicon.ico`, sizes: '32x32' }],
    ['link', {
      rel: 'icon',
      href: `${base}icon.svg`,
      type: 'image/svg+xml',
      sizes: 'any',
    }],
  ],
}
```

**The trap:** images in Markdown get the `base`, but `head` does not. The [documentation says so](https://vitepress.dev/reference/site-config#example-adding-a-favicon) in a code comment. The 2.0 alpha behaves the same.

## Hugo

Put the files in [`static/`](https://gohugo.io/getting-started/directory-structure/) and the tags in the template that prints your `<head>`:

```html
<link rel="icon" href="{{ "favicon.ico" | relURL }}" sizes="32x32">
<link rel="icon" href="{{ "icon.svg" | relURL }}" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="{{ "apple-touch-icon.png" | relURL }}">
```

**The trap:** a slash again. `"/favicon.ico" | relURL` [ignores the folder in `baseURL`](https://gohugo.io/functions/urls/relurl/). A theme may print icon tags of its own, so look at the theme's head template first.

## Rails

A new app has `public/icon.png` and `public/icon.svg`, with plain tags in the layout. It has no `favicon.ico`, so add one to `public/`.

**The trap:** if Rails serves `public/` itself, the browser keeps those icons for a year. The [production config](https://github.com/rails/rails/blob/v8.1.4.1/railties/lib/rails/generators/rails/app/templates/config/environments/production.rb.tt) sets that time for the whole folder, and the names carry no hash. To get hashed names, move the icons to `app/assets/images/` and use [`favicon_link_tag`](https://api.rubyonrails.org/classes/ActionView/Helpers/AssetTagHelper.html#method-i-favicon_link_tag):

```html
<%= favicon_link_tag "favicon.ico", sizes: "32x32" %>
<%= favicon_link_tag "icon.svg", type: "image/svg+xml", sizes: "any" %>
<%= favicon_link_tag "apple-touch-icon.png",
      rel: "apple-touch-icon", type: "image/png" %>
```

Keep a copy of `favicon.ico` in `public/` for programs that ask for it directly.

## Django

Put the files in a [static folder](https://docs.djangoproject.com/en/6.1/howto/static-files/) and the tags in the base template:

```html
{% load static %}
<link rel="icon" href="{% static 'favicon.ico' %}" sizes="32x32">
<link rel="icon" href="{% static 'icon.svg' %}" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="{% static 'apple-touch-icon.png' %}">
```

**The trap:** these files live under `/static/`, so `/favicon.ico` is a 404. A redirect in `urls.py` fixes it:

```python
from django.shortcuts import redirect
from django.templatetags.static import static
from django.urls import path

urlpatterns = [
    path("favicon.ico", lambda request: redirect(static("favicon.ico"))),
]
```

It also works with [`ManifestStaticFilesStorage`](https://docs.djangoproject.com/en/6.1/ref/contrib/staticfiles/#django.contrib.staticfiles.storage.ManifestStaticFilesStorage), which puts a hash in each file name.

## Static hosting without a framework

Put `favicon.ico` at the root and use the same tags as for [Vite](#vite). Then check two things about the host:

- **GitHub Pages:** a project site lives at [`<owner>.github.io/<repository>/`](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), which is a subfolder. Write the repository name into the address, or use a custom domain.
- **Cloudflare Pages:** without a `404.html` at the top level, a missing file [returns `index.html`](https://developers.cloudflare.com/pages/configuration/serving-pages/). A lost icon then looks like a success. Your own server does the same if it sends every unknown path to `index.html`.

## Check the favicon after the deploy

Run this against the live address, with the subfolder if there is one:

```bash
page=https://example.com/app/

curl -sL "$page" | grep -oiE '<link[^>]+icon[^>]*>'
curl -sL -o /dev/null -D - "${page}favicon.ico" |
  grep -iE '^(HTTP|content-type|cache-control)'
```

Every `href` should include the subfolder or be relative to it, and the last type should start with `image/`. `text/html` means you got a page instead of the icon. Do not shorten the second command to `curl -I`: WordPress [answers such requests](https://github.com/WordPress/WordPress/blob/7.2-branch/wp-includes/template-loader.php) before it gets to the icon.

Look at `cache-control` as well. A long time is good for a name with a hash and bad for a plain `favicon.ico`. If the old icon stays, see [why a favicon does not update](./favicon-not-updating.md).
