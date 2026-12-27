import type { UploadProblem } from '../data/create.ts'
import { docsUrl } from './studio.ts'

export const modes = [
  { value: 'sites', label: 'Website icons' },
  { value: 'create', label: 'Create icon' },
] as const
export type Mode = (typeof modes)[number]['value']

export const createCopy = {
  mode: 'Studio mode',
  title: 'Create icon',
  loading: 'Loading',
  serverFailed: 'The server did not answer.',
  retry: 'Try again',
  name: 'Name',
  panel: 'Icon source',
  tabs: 'Editor section',
  source: 'Source',
  edit: 'Edit',
  export: 'Export',
  sets: 'Icon sets',
  upload: 'Upload',
  search: 'Search icons',
  iconStyle: 'Icon style',
  icons: 'Icons',
  noSets: 'This server has no icon sets. You can still upload your own file.',
  setsFailed: 'Could not load the icons.',
  noIcons: 'Nothing found.',
  more: 'Show more',
  empty: 'Upload a file to start.',
  noIcon: 'Pick an icon or upload a file.',
  iconFailed: 'Could not load this icon.',
  drop: 'Drop a file or browse',
  dropHint: 'SVG, PNG, JPEG, WebP or ICO',
  sending: 'Cleaning the file…',
  yourFile: 'Your file',
  result: 'Result',
  traced: 'Traced into a vector. An SVG gives sharper edges, so upload one if you have it.',
  lastFile: 'Last upload',
  reuse: 'Use again',
  replace: 'Replace',
  remove: 'Remove',
  private: 'The server cleans the file in memory and does not store it.',
  notKept: 'This file is too big for the browser to remember. Download the icon before you leave.',
  safeZone: 'Safe zone',
  undo: 'Undo',
  redo: 'Redo',
  tabsCard: 'Browser tab',
  sizesCard: 'Small sizes',
  theme: 'Theme',
  themeSame: 'Dark uses the same colors until you change it.',
  themeReset: 'Same as light',
  icon: 'Icon',
  from: (site: string) => `From ${site}`,
  fromCatalog: (name: string) => `From the ${name} catalog`,
  owner: 'This logo belongs to its owner. Check that you may use it.',
  onlySites: 'Icon sets and uploads are turned off on this server.',
  turnOn: 'How to turn them on',
  fixed: 'This icon fills its background, so its size, angle and place are fixed.',
  covered: 'The icon covers its background. Make it smaller to see it.',
  original: 'Original',
  oneColor: 'One color',
  color: 'Color',
  size: 'Size',
  moveX: 'Move X',
  moveY: 'Move Y',
  rotate: 'Rotate',
  resetPlace: 'Reset',
  background: 'Background',
  none: 'None',
  solid: 'Solid',
  gradient: 'Gradient',
  fill: 'Fill',
  shape: 'Shape',
  noPlate:
    'The icon fills the whole picture. Phones and macOS still get the last background you picked.',
  picture: 'Single picture',
  lost: 'Hard to see on some backgrounds. Pick a background.',
  downloadFailed: 'The download failed. Try again.',
} as const

export const uploadProblems: Readonly<
  Record<Exclude<UploadProblem, 'off'>, (limit: string) => string>
> = {
  unreadable: () =>
    'We could not use this file. Take a simple SVG, PNG, JPEG, WebP or ICO, no wider or taller than 4:1.',
  large: (limit) => `This file is too big. The limit is ${limit}.`,
  busy: () => 'The server is busy. Try again in a few seconds.',
  failed: () => 'The upload failed. Try again.',
}

export const offCopy = {
  title: 'Creating icons is turned off',
  text: 'Make an icon for your site or app from a ready set or your own file. One setting on the server turns it on.',
  how: 'How to set it',
  restart: 'Then restart the server.',
  safe: 'Uploaded files are cleaned in the sandbox and never stored.',
  docs: 'Read the guide',
  docsHref: `${docsUrl}guide/create-icon`,
  back: 'Back to website icons',
  copy: 'Copy the setting',
  copied: 'Copied',
}

export const offRecipes = [
  {
    value: 'compose',
    label: 'Docker Compose',
    before: ['services:', '  favicons:', '    environment:'],
    added: ['      FAVICONS_CREATE__ENABLED: "true"'],
  },
  {
    value: 'env',
    label: 'Environment',
    before: [],
    added: ['FAVICONS_CREATE__ENABLED=true'],
  },
  { value: 'toml', label: 'config.toml', before: [], added: ['[create]', 'enabled = true'] },
] as const
