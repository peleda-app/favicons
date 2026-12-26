import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { badgeStyles, createFavicons, FaviconsError, sanitizeSvg } from "../index.js";

const icons = JSON.parse(readFileSync(new URL("./icons.json", import.meta.url), "utf8"));
const NS = 'xmlns="http://www.w3.org/2000/svg"';
const SHAPE = '<path fill="#112233" d="M0 0h1"/>';
const svg = (body, attributes = "") =>
  `<svg ${NS} width="128" height="128" viewBox="0 0 128 128"${attributes}>${body}</svg>`;

test("icons of the server pass unchanged", () => {
  assert.equal(Object.keys(icons).length, 4);
  for (const [name, icon] of Object.entries(icons)) assert.equal(sanitizeSvg(icon), icon, name);
});

test("removes everything that can run, load or link", () => {
  for (const body of [
    "<script>alert(1)</script>",
    '<script href="https://evil.example/x.js"/>',
    "<SCRIPT>alert(1)</SCRIPT>",
    '<foreignObject><iframe src="https://evil.example"></iframe></foreignObject>',
    '<image href="https://evil.example/pixel.png"/>',
    '<a href="javascript:alert(1)"><path d="M0 0h1"/></a>',
    '<animate attributeName="href" values="javascript:alert(1)"/>',
    '<set attributeName="onclick" to="alert(1)"/>',
    '<filter id="f"><feImage href="https://evil.example"/></filter>',
    '<text>Your session has expired</text>',
    "<style>@import url(https://evil.example/x.css);</style>",
    "<style>body{display:none}</style>",
    "<style>.p-abcdef{fill:url(https://evil.example)}</style>",
    '<style media="all" onload="alert(1)"></style>',
    "<title>x</title>",
    "text",
  ]) {
    const out = sanitizeSvg(svg(body + SHAPE));
    assert.equal(out.replace("<style></style>", ""), svg(SHAPE), body);
  }
});

test("removes attributes and values an icon never has", () => {
  for (const attribute of [
    'onclick="alert(1)"',
    'onload = "alert(1)"',
    "onmouseover='alert(1)'",
    'style="background:url(https://evil.example)"',
    'fill="url(https://evil.example#g)"',
    'fill="javascript:alert(1)"',
    'id="config"',
    'class="fixed inset-0"',
    'transform="scale(999)"',
    'xlink:href="https://evil.example"',
    'filter="url(#x)"',
    'd="M0 0&quot;"',
  ]) {
    assert.equal(sanitizeSvg(svg(`<path ${attribute}/>`)), svg("<path/>"), attribute);
  }
  assert.equal(sanitizeSvg(svg(SHAPE, ' onload="alert(1)" style="position:fixed"')), svg(SHAPE));
  assert.equal(
    sanitizeSvg(`<svg width="99999" height="99999">${SHAPE}</svg>`),
    svg(SHAPE),
  );
  assert.equal(sanitizeSvg(`<svg viewBox="0 0 1 100000">${SHAPE}</svg>`), svg(SHAPE));
  assert.equal(sanitizeSvg(svg('<use href="https://evil.example/x.svg#a"/>')), svg("<use/>"));
  assert.equal(sanitizeSvg(svg('<path d="M0 0" d="M1 1"/>')), svg('<path d="M0 0"/>'));
});

test("long numbers of the server pass", () => {
  const long = `-${"9".repeat(39)}`;
  const icon = svg(
    `<defs><linearGradient id="g0-abcdef" x1="${long}" gradientTransform="matrix(${Array(6).fill(long).join(" ")})"></linearGradient></defs>`,
  );
  assert.equal(sanitizeSvg(icon), icon);
});

test("refuses pictures that multiply the work of drawing", () => {
  const use = '<use href="#s-abcdef"/>';
  const group = '<g clip-path="url(#c-abcdef)"></g>';
  assert.equal(sanitizeSvg(svg(use + use + group)), svg(use + use + group));
  assert.throws(() => sanitizeSvg(svg(use.repeat(3))), TypeError);
  assert.throws(() => sanitizeSvg(svg(group.repeat(2))), TypeError);
  assert.throws(
    () => sanitizeSvg(svg(`<defs>${'<clipPath id="c-abcdef"></clipPath>'.repeat(2)}</defs>`)),
    TypeError,
  );
});

test("refuses what it cannot read instead of guessing", () => {
  for (const bad of [
    "",
    "<html></html>",
    "not found",
    svg("<!-- x -->"),
    svg("<![CDATA[<script>alert(1)</script>]]>"),
    svg("<path onclick=alert(1) />"),
    svg('<path d="M0 0<script>"/>'),
    svg("<g><path/></svg></g>"),
    svg("</svg><script>alert(1)</script>"),
    `<!DOCTYPE svg [<!ENTITY x "y">]>${svg(SHAPE)}`,
    `<?xml version="1.0"?>${svg(SHAPE)}`,
    `${svg(SHAPE)}<img src=x onerror=alert(1)>`,
    svg(SHAPE) + svg(SHAPE),
    `<svg ${NS}><path/>`,
    "<svg>".repeat(17) + "</svg>".repeat(17),
    svg(SHAPE.repeat(40_000)),
  ]) {
    assert.throws(() => sanitizeSvg(bad), TypeError, bad.slice(0, 80));
  }
});

test("hostile input costs linear time", () => {
  const started = performance.now();
  for (const bad of [`<svg ${" ".repeat(900_000)}`, `<svg ${"a".repeat(900_000)}`, `<svg ${'a="" '.repeat(180_000)}`]) {
    assert.throws(() => sanitizeSvg(bad), TypeError);
  }
  assert.ok(performance.now() - started < 2_000);
});

function client(body, headers = {}) {
  return createFavicons({ retries: 0, fetch: async () => new Response(body, { headers }) });
}

test("get returns the filtered svg and says so", async () => {
  const clean = await client(`${icons.mono}\n`).get("github.com");
  assert.equal(clean.svg, icons.mono);
  assert.equal(clean.filtered, false);
  const hacked = await client(svg(`<script>alert(1)</script>${SHAPE}`)).get("github.com");
  assert.equal(hacked.svg, svg(SHAPE));
  assert.equal(hacked.filtered, true);
  await assert.rejects(client("<h1>hacked</h1>").get("github.com"), (error) => {
    assert.ok(error instanceof FaviconsError);
    assert.equal(error.status, 200);
    return true;
  });
});

test("colours from headers are colours", async () => {
  const headers = {
    "x-icon-light-plate": "#ebecfa",
    "x-icon-light-text": "url(https://evil.example)",
    "x-icon-dark-plate": "#181b3f",
    "x-icon-accent": "red;position:fixed",
  };
  const { palette } = await client(icons.mono, headers).get("github.com");
  assert.equal(palette.light.plate, "#ebecfa");
  assert.equal(palette.light.text, undefined);
  assert.equal(palette.accent, undefined);
});

test("badge styles pad, colour and centre the icon", () => {
  const palette = {
    fill: "inset",
    offset: { x: -2.3, y: 1.3 },
    monoOffset: { x: 0, y: 0 },
    light: { plate: "#f4f8ef", mono: "#609926", monoPlate: "#f2f8ed" },
    dark: { plate: "#242e19" },
  };
  const { plate, icon } = badgeStyles(palette);
  assert.equal(plate.width, "40px");
  assert.equal(plate.padding, "7.2px");
  assert.equal(plate.background, "#f4f8ef");
  assert.equal(icon.translate, "-2.3% 1.3%");
  assert.equal(badgeStyles(palette, { theme: "dark" }).plate.background, "#242e19");
  const mono = badgeStyles(palette, { style: "mono", size: 50 });
  assert.equal(mono.plate.background, "#f2f8ed");
  assert.equal(mono.plate.color, "#609926");
  assert.equal(mono.plate.padding, "9px");
  assert.equal(mono.icon.translate, undefined);
  const bleed = badgeStyles({ ...palette, fill: "bleed" });
  assert.equal(bleed.plate.padding, "0");
  assert.equal(bleed.icon.translate, undefined);
  const bleedMono = badgeStyles(
    { ...palette, fill: "bleed", monoOffset: { x: 1.5, y: 0 } },
    { style: "mono" },
  );
  assert.equal(bleedMono.plate.padding, "7.2px");
  assert.equal(bleedMono.icon.translate, "1.5% 0%");
  assert.equal(badgeStyles(undefined).plate.background, undefined);
});
