import type { DesktopTool, IconSet } from '../lib/icon-set.ts'

type Rows = readonly (readonly [file: string, note: string])[]

export const setCopy: Readonly<
  Record<
    IconSet,
    {
      label: string
      summary: string
      hint: string
      download: string
      ready: string
      setup: string
      use: string
      contents: Rows
    }
  >
> = {
  website: {
    label: 'Website',
    summary: 'Browsers and home screens',
    hint: 'Phones cut the corners themselves, so their icons always fill the square.',
    download: 'Download website icons (.zip)',
    ready: 'Your website icons are ready',
    setup: 'Your website icons',
    use: 'Add the code',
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
    hint: 'Phones cut the corners themselves, so the shape you picked is not used here.',
    download: 'Download mobile icons (.zip)',
    ready: 'Your mobile icons are ready',
    setup: 'Your mobile icons',
    use: 'Put them into your app',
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
    ready: 'Your desktop icons are ready',
    setup: 'Your desktop icons',
    use: 'Tell your app about them',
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
  exportTitle: 'Export',
  picture: 'Single picture',
  pictureFormats: 'SVG, PNG or WebP',
  edit: 'Open in editor',
  button: (label: string) => `${label} icons`,
  websiteHint: 'Set the name and the folder, then download.',
  folderHint: 'Set the folder, then download.',
  setupHint: 'What is in the archive and where it goes.',
  download: 'Download (.zip)',
  cancel: 'Cancel',
  waiting: 'Finishing the previous download…',
  making: (file: string) => `Making ${file}…`,
  started: (file: string) => `The download of ${file} has started.`,
  unpack: 'Unpack the files',
  unpackHint: 'Put them where your site serves this folder.',
  changed: 'The name or the folder has changed. Download the set again to get the new files.',
  again: 'Download again',
  retry: 'Try again',
  done: 'Done',
  code: 'Code',
  headHint: 'Paste this into the <head> of every page.',
  manifestHint: 'It is in the archive already. Nothing to paste.',
  name: 'Site name',
  folder: 'Folder',
  copy: 'Copy',
  copied: 'Copied',
  failed: 'The download failed. Try again.',
  lost: {
    light: 'Hard to see on a light background. Pick a plate or Mono.',
    dark: 'Hard to see on a dark background. Pick a plate or Mono.',
  },
  lostMono: 'Hard to see on a dark background. Pick a plate.',
  traced: 'This icon was traced from a small picture. Check how it looks at 1024 px.',
  tabs: 'Browser tabs',
  iphone: 'iPhone',
  iphoneDark: 'iPhone, dark',
  android: 'Android',
  androidThemed: 'Android, tint',
  previews: 'Previews',
  desktopBoard: 'Desktop',
  devicesBoard: 'Phones and browser',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
}

export const mobileSteps: Rows = [
  ['iOS', 'Drag ios/AppIcon.appiconset into Assets.xcassets in Xcode, in place of the old one.'],
  ['Android', 'Copy android/res over app/src/main/res.'],
  ['Google Play', 'Upload android/play-store.png as the app icon.'],
]

export const desktopSteps: Rows = [
  ['Another tool', 'macOS takes icon.icns, Windows icon.ico and Linux the PNG files.'],
]

export const desktopToolCopy: Readonly<
  Record<DesktopTool, { label: string; hint: string; file: string }>
> = {
  tauri: { label: 'Tauri', hint: 'Copy icons to src-tauri/icons.', file: 'tauri.conf.json' },
  electron: { label: 'Electron', hint: 'Copy icons to build/icons.', file: 'package.json' },
}
