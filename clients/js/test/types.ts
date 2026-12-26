import { createElement } from "react";
import favicons, { badgeStyles, createFavicons, iconUrl, sanitizeSvg, type Icon, type Palette } from "favicons.page";

const own = createFavicons({ baseUrl: "https://icons.example.com", retries: 0, private: true });
const hidden: boolean = own.private;
const a: string = iconUrl("github.com", { style: "mono", shape: "superellipse", theme: "dark" });
const b: string = own.url({ catalog: "selfhst", slug: "jellyfin" });
const c: string = favicons.mask("github.com", { shape: "square" }, { size: "80%" });

async function use(): Promise<string | undefined> {
  const icon: Icon = await own.get("github.com");
  const p: Palette | undefined = icon.palette;
  const reason = icon.fallback?.reason;
  if (reason === "queued" || reason === "not-cached") return undefined;
  const clean: string = icon.filtered ? sanitizeSvg(icon.svg) : icon.svg;
  const badge = createElement("span", { style: badgeStyles(p, { size: 40, theme: "dark", style: "mono" }).plate });
  const items = (await own.catalog("selfhst")).items.map((i) => i.slug);
  return `${a}${b}${c}${clean}${badge.type}${p?.dark.plate}${items[0]}`;
}

void use;

import { Favicon as ReactFavicon, FaviconsProvider, useFavicon } from "favicons.page/react";
import { Favicon as VueFavicon, FaviconsPlugin, useFaviconUrl } from "favicons.page/vue";
import { favicon } from "favicons.page/svelte";
import { defineFaviconElement } from "favicons.page/element";

const tree = createElement(
  FaviconsProvider,
  { baseUrl: "https://icons.example.com", private: true },
  createElement(ReactFavicon, { domain: "github.com", shape: "superellipse", size: 40, className: "x", private: false }),
);
function Hooked(): null {
  const { icon, loading } = useFavicon("github.com", { retries: 1 });
  void icon?.palette?.light.plate;
  void loading;
  return null;
}
const vueUrl: string = useFaviconUrl(() => "github.com", { style: "mono" }).value;
declare const node: HTMLElement;
favicon(node, { domain: "github.com", mono: true }).update({ catalog: "selfhst", slug: "jellyfin" });
const ctor: CustomElementConstructor | undefined = defineFaviconElement("site-icon", { baseUrl: "https://icons.example.com" });
void [tree, Hooked, VueFavicon, FaviconsPlugin, vueUrl, ctor, hidden];
