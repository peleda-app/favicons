---
title: Favicon design that stays readable at 16 px
description: Draw a favicon that reads at 16 px. Pixel grid, stroke width, padding, contrast on light and dark tabs, and a test you can run without a browser.
date: 2026-12-27
banner: A mechanical arm with a giant pencil finishes a tiny square tile in a studio
---

# Favicon design that stays readable at 16 px

Good favicon design starts at 16 × 16 pixels: one solid shape, parts at least 2 px thick, edges on whole pixels, and a tile behind the shape so that it survives light and dark tabs. Draw that version first. A full logo scaled down to 16 px almost always turns into a grey smudge.

![The same cup logo before and after. Before: a thin outline cup in a double ring with a wordmark, unreadable at 16 pixels on a light tab and nearly invisible on a dark one. After: a solid white cup on a rust-red tile, readable on both.](images/favicon-design-16px-before-after.svg)

The cup is invented for this article. The squares are its real pixels, rendered at 16 px with resvg and enlarged.

## Why 16 px still matters on sharp screens

Chrome's source code [fixes the favicon at 16 units on each side](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/ui/gfx/favicon_size.h). Firefox [starts from 16 and multiplies by the screen's pixel ratio, rounded up](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs). On a 2x screen that means 32 real pixels in the same physical space.

So 32 px in a tab makes the icon sharper, but no bigger. Detail that is too small on an ordinary screen is still tiny on a Retina one. Other places use other sizes, listed in [favicon sizes](./favicon-sizes.md).

## Reduce the logo to one shape

Keep the one thing people would describe if you asked them to draw your logo from memory. Then delete, in this order:

1. Taglines and the company name.
2. Rings, frames and shields around the symbol.
3. Shadows, gradients and textures.
4. Every second object. A cup with steam becomes a cup.
5. Outlines. Fill the shape instead.

A filled shape works better than an outline because its inside carries the colour too. An outline spends its few pixels on a line and leaves the middle empty.

Microsoft's icon guide gives similar advice for Windows apps: [a singular element in simple forms, with as few shapes and corners as possible](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-design).

### What to do with a wordmark

Count the pixels. A narrow letter needs about 3 px, plus 1 px of space before the next one. Four letters take 15 px and leave no margin. Five take 19 px and do not fit.

Your options, best first:

- Use the symbol that goes with the wordmark.
- Use one letter, redrawn with heavy stems. Do not shrink it from the logo file.
- Use a distinctive piece of the wordmark, such as an unusual letter join or a coloured dot.

One letter is legible but rarely unique. A distinctive tile colour or an unusual letterform helps. The page title usually sits beside the icon, so the icon does not have to spell the name.

## Align the drawing to the pixel grid

Set the SVG's `viewBox` to `0 0 16 16`. One unit is then one pixel at the smallest size, and you can see the problem in the numbers.

An SVG stroke is centred on its path. A 1 px line at `x = 4` covers half of two pixel columns, so both get half the colour. Move it to `x = 4.5`, or make it 2 px wide.

![Three strokes on a pixel grid. A 1 pixel stroke at x = 4 blurs over two columns at half colour. A 1 pixel stroke at x = 4.5 fills one column. A 2 pixel stroke at x = 4 fills two columns.](images/favicon-design-16px-pixel-grid.svg)

Rules that follow from this:

- Put straight edges on whole numbers.
- Centre strokes of odd width on `.5`, and strokes of even width on whole numbers.
- Use 2 px for lines that matter. One pixel is the minimum for a gap.
- Prefer horizontal, vertical and 45° lines. Shallow angles turn into visible steps.
- Accept soft pixels on curves. Keep the straight parts sharp and the curves still look right.

Whole-number edges stay sharp at 32 and 48 px too, because both are multiples of 16. Fractional scaling is the exception. In Microsoft's table of Windows icon sizes, [16 px becomes 20 px at 125% and 24 px at 150%](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-construction). At 24 px only even coordinates stay sharp, and at 20 px only multiples of 4, so some softness is normal there.

This is the "after" icon from the first picture:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect width="16" height="16" rx="3" fill="#b4431f"/>
  <path fill="#fff" d="M2 2h8v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z"/>
  <path fill="none" stroke="#fff" stroke-width="2"
        d="M10 4h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-2"/>
  <path fill="#fff" d="M2 12h12v2H2z"/>
</svg>
```

## Keep favicon padding small

The browser already leaves space around the icon. Padding inside the file only shrinks your shape: 2 px on every side leaves 12 × 12, which is 56% of the area.

- **No tile:** let the shape touch the edges in its longer direction.
- **With a tile:** fill the whole canvas with the tile, and keep about 2 px between its edge and the shape.
- **Uneven shapes:** a cup with a handle or a play triangle can look off-centre when it is centred by numbers. Move it by a whole pixel, never by half.

Do not reuse an app icon here. Maskable icons need a wide safe zone, which wastes space in a tab. See [web app manifest icons](./web-app-manifest-icons.md).

## Check contrast on light and dark tabs

WCAG asks for [a contrast of at least 3:1 between meaningful graphics and the colours next to them](https://www.w3.org/TR/WCAG22/#non-text-contrast). It covers page content and [exempts logos](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), so it does not strictly bind your favicon. It is still a good yardstick. The same document warns that anti-aliasing draws thin lines much fainter than their nominal colour, which is what happened to the "before" cup.

The tab is not one background but at least four. These are Chrome 159's built-in defaults, read from its source ([which role each tab uses](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/ui/color/material_tab_strip_color_mixer.cc), [how roles map to the palette](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/ui/color/sys_color_mixer.cc), [the palette](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/ui/color/ref_color_mixer.cc)). User themes, hover states and other browsers add more.

![Contrast of three icons on Chrome's four default tab colours. A dark brown cup passes on both light tabs and fails on both dark ones. A mid orange cup fails only on the active dark tab at 2.7 to 1. A white cup on a red tile keeps 5.6 to 1 everywhere.](images/favicon-design-16px-tab-contrast.svg)

**No single colour reaches 3:1 on all four.** To pass on the inactive light tab, a colour needs a relative luminance of at most 0.219. To pass on the active dark tab, it needs at least 0.236. A mid-tone gets close, but something always falls short.

The dark pair is about to change. In the [Chrome 161 beta](https://chromium.googlesource.com/chromium/src/+/refs/tags/161.0.8219.4/ui/base/ui_base_features.cc), a switch for new dark colours (`kChromeDarkNeutrals26`) is on by default on desktop. It makes the active tab `#363840` and the inactive one `#1c1e22`. The orange cup still fails on the active tab, at 2.9:1.

A tile solves this, because the shape is then judged against the tile and not against the tab. WCAG's own explanation uses the same case: [a white phone icon in an orange circle, where the background behind the circle is irrelevant](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html). The outer edge of the tile may fade on some themes, but the shape inside still reads.

To check your own colours, run this with Python:

```python
def luminance(color):
    rgb = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    dark, light = sorted([luminance(a), luminance(b)])
    return (light + 0.05) / (dark + 0.05)


print("shape on tile", contrast("#ffffff", "#b4431f"))
for tab in ["#ffffff", "#d3e3fd", "#3c3c3c", "#1f2020"]:
    print(tab, contrast("#d9532c", tab))
```

### Do not count on the browser to fix it

Chrome has code that recolours low-contrast favicons, but [it applies only to Chrome's own pages](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/favicon/favicon_utils.cc), such as `chrome://` addresses and the new tab page. In Firefox, [a bug about dark favicons on dark tabs](https://bugzilla.mozilla.org/show_bug.cgi?id=1094357) is still open. For Safari, one developer reported in 2023 that version 16.4 [put a white background behind a low-contrast icon](https://paco.me/writing/safari-favicon-showing-white-background). The developer found no official rule for it, and we did not test current versions.

An SVG can also change its colours with the theme. Safari ignores that: [the bug reported against version 26.3](https://bugs.webkit.org/show_bug.cgi?id=309949) was still open on 27 December 2026, so the default colours must work alone. The method is in [SVG favicons and dark mode](./svg-favicon-dark-mode.md).

## Put a separate small drawing in the ICO

One `.ico` file holds several images, and they do not have to be the same drawing. Use the simple one for 16 and 32 px, since both fill the same space in a tab. Bring back detail, such as the steam above the cup, from 48 px. Keep the same silhouette and colours in both, because you do not control which one a program picks.

The script below renders two SVG files with [resvg](https://github.com/linebender/resvg), a command-line SVG renderer, and packs them with Pillow. Save the SVG above as `favicon-small.svg` and your detailed version as `favicon-large.svg`.

```python
import subprocess
from PIL import Image

SOURCES = {16: "favicon-small.svg", 32: "favicon-small.svg", 48: "favicon-large.svg"}
TABS = ["#ffffff", "#d3e3fd", "#3c3c3c", "#1f2020"]

icons = {}
for size, source in SOURCES.items():
    png = f"favicon-{size}.png"
    subprocess.run(["resvg", "-w", str(size), "-h", str(size), source, png], check=True)
    icons[size] = Image.open(png).convert("RGBA")

icons[48].save(
    "favicon.ico",
    sizes=[(size, size) for size in icons],
    append_images=[icons[16], icons[32]],
)

sheet = Image.new("RGB", (4 * 200, 200))
for i, tab in enumerate(TABS):
    sheet.paste(tab, (i * 200, 0, (i + 1) * 200, 200))
    zoomed = icons[16].resize((128, 128), Image.Resampling.NEAREST)
    sheet.paste(zoomed, (i * 200 + 36, 56), zoomed)
    sheet.paste(icons[16], (i * 200 + 60, 20), icons[16])
    sheet.paste(icons[32], (i * 200 + 108, 12), icons[32])
sheet.save("preview.png")
```

`append_images` is the important part. Without it, Pillow [scales the main image down for every size](https://pillow.readthedocs.io/en/stable/handbook/image-file-formats.html#ico), and your 16 px drawing never reaches the file. We read our result back: all three images matched the PNG files exactly.

> [!WARNING]
> If you also link an SVG favicon, Firefox [takes the SVG before any sized icon](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs), even at 16 px. Link the simple drawing as your SVG, not the detailed one. More in [how browsers choose favicons](./how-browsers-choose-favicons.md).

## Test the favicon at 16 and 32 px without a browser

The script also writes `preview.png`: your icon at 16 px, at 32 px and enlarged eight times, on all four tab colours. Open it at 100% zoom. On a 2x screen, an image viewer may show it at half the physical size or smooth it, so trust the enlarged pixels for sharpness.

Then check four things:

1. **Name it.** Show the 16 px version for a second to someone who does not know the logo. If they cannot say what it is, remove something.
2. **Count the soft pixels.** In the enlarged view, straight edges should be one clean step from shape to background.
3. **Remove the colour.** Add `sheet.convert("L").save("grey.png")` to the script. If the shape disappears, it relied on hue and not on contrast.
4. **Put it in a crowd.** Paste it between the icons of sites your users keep open. If it looks like its neighbour, change the silhouette or the tile colour first.

Fix problems in the 16-unit drawing, not in the PNG, and run the script again.
