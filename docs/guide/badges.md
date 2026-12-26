---
title: Badges and shapes
description: Server-drawn square, rounded, superellipse and circle badges, and building your own.
---

# Badges and shapes

`/{style}/{domain}/{shape}/{theme}` returns the icon already drawn on its plate.

| Segment | Values |
| ------- | ------ |
| `shape` | `square` (sharp corners), `rounded` (22.5% corner radius), `superellipse` (n = 5, like iOS app icons) or `circle` |
| `theme` | `light`, `dark`, or left out to follow the viewer's scheme |

```html
<img src="https://favicons.page/color/github.com/superellipse/light" width="40" height="40" alt="" />
<img src="https://favicons.page/mono/selfhst/jellyfin/rounded" width="40" height="40" alt="" />
```

The plate takes the theme's `…-Plate` colour, `inset` icons get 18% padding and sit at their [visual centre](../api/palette.md#visual-centre), and `bleed` icons fill the shape and are clipped to it. With `mono` the mask is tinted with `…-Mono` on the `…-Mono-Plate` colour. Catalog icons work the same way.

An icon that is a tile of one colour lends that colour to the plate, so the plate continues the tile instead of framing it. Two more things happen to such icons:

- If the drawing on the tile comes too close to the edge, the icon shrinks, to 75% at most, until the drawing keeps clear of every shape. The plate has the tile's colour, so only the drawing looks smaller.
- If the drawing is cut out of the tile, as in most `mono` tiles, the holes would show a plate of the same colour and disappear. A layer in the contrasting colour sits behind them.

Without a theme the SVG carries both themes' colours and switches them with a `prefers-color-scheme` media query. Details are in [Badge routes](../api/overview.md#badges).

## Your own badge

For any other shape, put the bare icon on a plate of your own and take its colours from the [palette](../api/palette.md):

```jsx
import { badgeStyles } from 'favicons.page'
import { Favicon, useFavicon } from 'favicons.page/react'

function Badge({ domain, radius = 8, size = 40, dark = false }) {
  const { icon } = useFavicon(domain)
  const styles = badgeStyles(icon?.palette, { size, theme: dark ? 'dark' : 'light' })
  return (
    <span style={{ ...styles.plate, borderRadius: radius }}>
      <Favicon domain={domain} size="100%" style={styles.icon} />
    </span>
  )
}
```

[`badgeStyles`](../clients/javascript.md#your-own-badge) only does arithmetic, so the same is easy without the client. Four things make it look right: `overflow: hidden` clips a `bleed` icon to your corners, `inset` icons get about 18% padding, `offset` moves a lopsided logo to its visual centre, and the theme is yours to pick, for example with `matchMedia('(prefers-color-scheme: dark)')`.
