const MAX_LENGTH = 1 << 20;
const MAX_DEPTH = 16;
const ROOT = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"';
const LIMITS = { use: 2, g: 1, clipPath: 1 };

const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const HEX = /^#[0-9a-f]{6}$/i;
const NUMBER = /^[-+]?[\d.]{1,48}(?:e[-+]?\d{1,2})?$/i;
const NUMBERS = /^[-+\d.e ]{1,128}$/i;
const PATH = /^[MLHVCSQTAZ\d.\-+e ,]*$/i;
const MATRIX = /^matrix\([-+\d.e ]{1,300}\)$/i;
const GRADIENT_ID = /^g\d{1,4}(?:-[0-9a-f]{6})?$/;
const GRADIENT_REF = /^url\(#g\d{1,4}(?:-[0-9a-f]{6})?\)$/;
const CLASS = /^[pmw]-[0-9a-f]{6}$/;
const STYLE =
  /^(?:\.[pmw]-[0-9a-f]{6}\{fill:#[0-9a-f]{6}\}){1,3}@media \(prefers-color-scheme:dark\)\{(?:\.[pmw]-[0-9a-f]{6}\{fill:#[0-9a-f]{6}\}){1,3}\}$/i;

const only = (...values) => ({ test: (value) => values.includes(value) });
const paint = { test: (value) => HEX.test(value) || GRADIENT_REF.test(value) };

const FILL = { fill: paint, "fill-opacity": NUMBER, "fill-rule": only("evenodd"), class: CLASS };
const BOX = { x: NUMBER, y: NUMBER, width: NUMBER, height: NUMBER };
const GRADIENT = {
  id: GRADIENT_ID,
  gradientUnits: only("userSpaceOnUse"),
  gradientTransform: MATRIX,
  spreadMethod: only("reflect", "repeat"),
};

const ELEMENTS = {
  svg: { in: ["svg", "g"], attributes: { ...BOX, viewBox: NUMBERS } },
  g: { in: ["svg"], attributes: { "clip-path": /^url\(#c-[0-9a-f]{6}\)$/ } },
  defs: { in: ["svg"], attributes: {} },
  style: { in: ["svg"], attributes: {} },
  path: { in: ["svg", "g", "defs", "clipPath"], attributes: { ...FILL, id: /^s-[0-9a-f]{6}$/, d: PATH } },
  rect: { in: ["svg", "g"], attributes: { ...FILL, ...BOX, rx: NUMBER } },
  use: { in: ["svg", "g", "clipPath"], attributes: { ...FILL, href: /^#s-[0-9a-f]{6}$/ } },
  clipPath: { in: ["defs"], attributes: { id: /^c-[0-9a-f]{6}$/ } },
  linearGradient: {
    in: ["defs"],
    attributes: { ...GRADIENT, x1: NUMBER, y1: NUMBER, x2: NUMBER, y2: NUMBER },
  },
  radialGradient: {
    in: ["defs"],
    attributes: { ...GRADIENT, cx: NUMBER, cy: NUMBER, r: NUMBER, fx: NUMBER, fy: NUMBER },
  },
  stop: {
    in: ["linearGradient", "radialGradient"],
    attributes: { offset: NUMBER, "stop-color": HEX, "stop-opacity": NUMBER },
  },
};

function reject(reason) {
  throw new TypeError(`favicons: not a safe SVG: ${reason}`);
}

function attributesOf(source, rules) {
  let out = "";
  const seen = new Set();
  for (const [, name, double, single] of source.matchAll(ATTRIBUTE)) {
    const value = double ?? single;
    if (seen.has(name) || !Object.hasOwn(rules, name) || !rules[name].test(value)) continue;
    seen.add(name);
    out += ` ${name}="${value}"`;
  }
  return out;
}

export function sanitizeSvg(input) {
  const text = String(input).trim();
  if (text.length > MAX_LENGTH) reject("it is too large");
  const open = [];
  const used = { use: 0, g: 0, clipPath: 0 };
  let out = "";
  let at = 0;
  let closed = false;
  while (at < text.length) {
    const next = text.indexOf("<", at);
    const end = next < 0 ? text.length : next;
    const parent = open.at(-1);
    if (end > at) {
      const content = text.slice(at, end);
      if (!parent && content.trim()) reject("text outside of the picture");
      if (parent?.kept && parent.name === "style" && STYLE.test(content)) out += content;
      at = end;
      continue;
    }
    TAG.lastIndex = at;
    const tag = TAG.exec(text);
    if (!tag) reject("unreadable markup");
    at = TAG.lastIndex;
    const [, closing, name, attributes, empty] = tag;
    if (closing) {
      if (parent?.name !== name || attributes || empty) reject("mismatched tags");
      open.pop();
      if (parent.kept) out += `</${name}>`;
      closed = open.length === 0;
      continue;
    }
    if (closed) reject("more than one root");
    const root = open.length === 0;
    if (root && name !== "svg") reject("no svg element");
    if (open.length >= MAX_DEPTH) reject("it is nested too deeply");
    const element = Object.hasOwn(ELEMENTS, name) ? ELEMENTS[name] : undefined;
    const kept = root || Boolean(parent.kept && element?.in.includes(parent.name));
    if (kept && ++used[name] > LIMITS[name]) reject(`more than ${LIMITS[name]} ${name} elements`);
    if (kept) out += `${root ? ROOT : `<${name}${attributesOf(attributes, element.attributes)}`}${empty}>`;
    if (empty) closed = root;
    else open.push({ name, kept });
  }
  if (!closed) reject("it is not complete");
  return out;
}
