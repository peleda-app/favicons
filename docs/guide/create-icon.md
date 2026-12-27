---
title: Favicon and app icon generator
description: Make a favicon.ico, an SVG icon and icons for iOS, Android and desktop apps from an open icon set or your own file. Free and open source.
---

# Create a favicon or app icon

"Create icon" in the header of the Studio makes an icon for your own site or app. Try it on [favicons.page](https://favicons.page/#/create), or [turn it on](../self-hosting/configuration.md#creating-icons) on your server, where it is off by default.

![The icon editor: icons on the left, the picture under its previews in the middle, colours and download on the right](../brand/create-icon.png)

1. **Pick an icon** from a set, such as Phosphor, Lucide or Fluent Emoji, or upload your own.
2. **Change it**: colour, size, place, angle, a plain or gradient background and its shape. Dark can have colours of its own.
3. **Download** an icon set for a website, for iOS and Android, or for macOS, Windows and Linux. Each has a row under "Export", which opens a window that shows the files and where they go, with the code to paste where there is any. Start the download there.

## What you download

| Set | Files |
| --- | ----- |
| Website | `favicon.ico` with 16, 32 and 48 px, `icon.svg`, `apple-touch-icon.png`, PNG of 192 and 512 px, a maskable icon, `site.webmanifest` and the HTML for your `<head>` |
| Mobile | An Xcode icon set with light, dark and tinted looks, Android adaptive and themed icons, the picture for Google Play |
| Desktop | `icon.icns`, `icon.ico` and PNG from 16 to 512 px, with the settings for Tauri and Electron |

"Single picture" is the last row under "Export": SVG, PNG or WebP in the sizes you pick.

"Safe zone" shows the circle that Android never cuts. It is on when you open the page. Keep the important parts inside it.

## The icon of your website

Already have a site? Find its icon in the Studio and press "Open in editor". It opens as it looked there, and you can change its colours, size, angle and background. This also works on servers where creating icons is off.

Logos belong to their owners. Check that you may use one before you put it into your project.

## Your own file

SVG, PNG, JPEG, WebP and ICO work, and so does anything else your browser can show. A plain SVG keeps its exact shapes. One with live text, filters, masks or over 256 KiB is traced like a picture. A picture is traced into a vector, so a large and simple one gives the best result; photos lose their detail. Very detailed drawings and files wider or taller than 4:1 are refused.

The server cleans the file in memory and sends it back. It does not store it. Your browser remembers the result on this device until you replace or remove it, even when you pick an icon from a set in between.

## Share and undo

The address holds the whole icon when it comes from a set, so a link opens the same one. An uploaded icon is not in the address. [This one](https://favicons.page/#/create/phosphor/rocket-launch-fill?name=Orbit&shape=superellipse&light=ffffff,6366f1,ec4899,135) is a white rocket on a gradient:

```
https://favicons.page/#/create/phosphor/rocket-launch-fill?name=Orbit&shape=superellipse&light=ffffff,6366f1,ec4899,135
```

Ctrl+Z or ⌘Z takes a change back, and adding Shift repeats it.

The blog explains [which files and tags a site needs](https://favicons.page/blog/favicon-guide) and [how to draw an icon that reads at 16 px](https://favicons.page/blog/favicon-design-16px).

## Ask an AI assistant

[`/llms.txt`](https://favicons.page/llms.txt) teaches assistants to do this. Give yours the address and say what you build, for example: "Read https://favicons.page/llms.txt and make an icon for my recipe app, warm colours." It answers with a link like the one above, and you change the rest by hand. An agent with a browser can also [work in the editor itself](./agents.md).

## Licenses

Every icon set allows commercial use. Its license is under the list of icons and in `LICENSE.md` inside the download.
