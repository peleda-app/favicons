import type { DesktopTool, IconSet } from '../lib/icon-set.ts'

type Rows = readonly (readonly [file: string, note: string])[]

export const setCopy: Readonly<
  Record<
    IconSet,
    { label: string; summary: string; hint: string; download: string; contents: Rows }
  >
> = {
  website: {
    label: 'Website',
    summary: '7 files',
    hint: 'Phones cut the corners themselves, so their icons always fill the square.',
    download: 'Download website icons (.zip)',
    contents: [
      ['favicon.ico', '16, 32, 48 px'],
      ['icon.svg', 'light and dark tabs'],
      ['apple-touch-icon.png', '180 px, iPhone'],
      ['icon-192.png', 'Android, PWA'],
      ['icon-512.png', 'splash screen'],
      ['icon-maskable-512.png', 'Android'],
      ['site.webmanifest', 'name and colors'],
    ],
  },
  mobile: {
    label: 'Mobile',
    summary: 'iOS, Android',
    hint: 'Phones cut the corners themselves, so the shape above is not used here.',
    download: 'Download mobile icons (.zip)',
    contents: [
      ['ios/AppIcon.appiconset', 'light, dark, tinted'],
      ['android/res', 'adaptive and themed'],
      ['android/play-store.png', '512 px'],
    ],
  },
  desktop: {
    label: 'Desktop',
    summary: 'macOS, Windows, Linux',
    hint: 'macOS always gets its own shape. Windows and Linux get the one you picked.',
    download: 'Download desktop icons (.zip)',
    contents: [
      ['icons/icon.icns', 'macOS, 32 to 1024 px'],
      ['icons/icon.ico', 'Windows, 16 to 256 px'],
      ['icons/*.png', 'Linux, 16 to 512 px'],
      ['icon.svg', 'any size'],
    ],
  },
}

export const iconSetCopy = {
  title: 'Icon set',
  code: 'Code',
  head: 'HTML',
  manifest: 'Manifest',
  name: 'Site name',
  folder: 'Folder',
  contents: 'What is in the set',
  copy: 'Copy',
  copied: 'Copied',
  waiting: 'The code appears when the icon is here.',
  failed: 'The download failed. Try again.',
  lost: {
    light: 'Hard to see on a light background. Pick a plate or Mono.',
    dark: 'Hard to see on a dark background. Pick a plate or Mono.',
  },
  lostMono: 'Hard to see on a dark background. Pick a plate.',
  traced: 'This icon was traced from a small picture. Check how it looks at 1024 px.',
  lightTab: 'Light tab',
  darkTab: 'Dark tab',
  iphone: 'iPhone',
  iphoneDark: 'iPhone, dark',
  android: 'Android',
  androidThemed: 'Android, themed',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
}

export const mobileSteps: Rows = [
  ['iOS', 'Drag AppIcon.appiconset into Assets.xcassets in Xcode.'],
  ['Android', 'Copy res over app/src/main/res.'],
]

export const desktopToolCopy: Readonly<
  Record<DesktopTool, { label: string; hint: string; file: string }>
> = {
  tauri: { label: 'Tauri', hint: 'Copy icons to src-tauri/icons.', file: 'tauri.conf.json' },
  electron: { label: 'Electron', hint: 'Copy icons to build/icons.', file: 'package.json' },
}
