---
title: Control the Studio from JavaScript
description: window.favicons lets AI agents, browser extensions and tests use the Studio without screenshots and clicks.
---

# Control the Studio from JavaScript

An AI agent with a browser can use the [Studio](https://favicons.page) without looking at it. The page has an object for that, `window.favicons`: it opens icons, edits them, and returns code and files as data. You see every change on the page and can go on by hand.

Tell your agent: "Read https://favicons.page/llms.txt and use `window.favicons` in the browser." It is there on [your own server](../self-hosting/install.md) too. Try it in the console of the browser:

```js
await favicons.open({ icon: "github.com", style: "mono", shape: "circle" });
const [{ code }] = await favicons.code("react");
```

```js
await favicons.edit({ icon: "phosphor/rocket-launch-fill", name: "Orbit", light: "ffffff,6366f1,ec4899,135" });
await favicons.edit({ rotate: 15 });
const { files, html } = await favicons.iconSet("website");
```

| Call | What it does |
| ---- | ------------ |
| `state()` | What is open, with an `address` that opens the same thing (`null` for an uploaded logo) |
| `search(set, text)` | Up to 40 icons of a catalog; without arguments, the catalogs |
| `open({ icon, style, shape, theme })` | Opens the icon of a website or a catalog |
| `code(target, { source, mode })` | The code from "Export": `html`, `css`, `markdown`, `react`, `vue`, `svelte`, `element`, `js` or `curl` |
| `edit({ icon, name, style, shape, plate, size, move, rotate, light, dark })` | Opens the editor or changes what is in it |
| `upload(content, name)` | Puts your own logo into the editor: SVG text, a `data:` URL or a `Blob` |
| `picture({ format, size, theme })` | One picture: SVG as text, PNG and WebP as base64 |
| `iconSet(set, { name, folder, data })` | The files of the `website`, `mobile` or `desktop` set; `data: true` includes the pictures |
| `download(what, options)` | Saves a set or a picture with the browser |

- Every call returns a promise of plain JSON. A wrong value rejects with a message that lists the allowed ones and changes nothing on the page.
- The values of `edit` are those of [the address](./create-icon.md#share-and-undo). It changes only what you name, and `null` brings a default back. A new icon also starts straight and in the middle; the icon of a website starts with its own colours. "Undo" takes a change back like any other.
- An icon of the editor has no address on the server, so `code` gives only the HTML for its files.
- The object can do what a person can do on the page and nothing more. It gives no access to other websites, and an uploaded file is [cleaned](../security/abuse.md#uploaded-files) in the same way.
- `favicons.version` is `1`. It changes when a call stops working as before.
