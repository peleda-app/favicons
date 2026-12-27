import { CircleCheckIcon, DownloadIcon } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

import {
  desktopSteps,
  desktopToolCopy,
  iconSetCopy as copy,
  mobileSteps,
  setCopy,
} from '../content/icon-set.ts'
import {
  desktopConfig,
  desktopTools,
  folderBase,
  headHtml,
  type IconSetInput,
  webManifest,
} from '../lib/icon-set.ts'
import { Button, cn, CopyButton, Dialog, Spinner, TextField } from '../ui/kit.tsx'
import { CodeView } from './code-view.tsx'
import { ChoiceRow, InspectorHint } from './inspector.tsx'

function Step({
  number,
  title,
  className,
  children,
}: {
  number: number
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 px-5 py-4', className)}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
        <span
          aria-hidden="true"
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-raised text-2xs"
        >
          {number}
        </span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function Code({ file, language, code }: { file: string; language: 'html' | 'json'; code: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-h-6 min-w-0 items-center gap-2">
        <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-subtle">
          {file}
        </span>
        <CopyButton text={code} label={`${copy.copy} ${file}`} copiedLabel={copy.copied} />
      </div>
      <CodeView code={code} language={language} label={file} className="flex-1" />
    </div>
  )
}

function Views({ shown, views }: { shown: string; views: Readonly<Record<string, ReactNode>> }) {
  return (
    <div className="grid min-w-0">
      {Object.entries(views).map(([key, view]) => (
        <div
          key={key}
          inert={key !== shown}
          className="flex min-w-0 flex-col gap-3 [grid-area:1/1] inert:[visibility:hidden]"
        >
          {view}
        </div>
      ))}
    </div>
  )
}

function WebsiteCode({ input }: { input: IconSetInput }) {
  const [file, setFile] = useState<'head' | 'manifest'>('head')
  return (
    <>
      <ChoiceRow
        aria-label={copy.code}
        options={[
          { value: 'head', label: 'index.html' },
          { value: 'manifest', label: 'site.webmanifest' },
        ]}
        value={file}
        onValueChange={setFile}
      />
      <Views
        shown={file}
        views={{
          head: (
            <>
              <InspectorHint>{copy.headHint}</InspectorHint>
              <Code file="index.html" language="html" code={headHtml(input)} />
            </>
          ),
          manifest: (
            <>
              <InspectorHint>{copy.manifestHint}</InspectorHint>
              <Code file="site.webmanifest" language="json" code={webManifest(input)} />
            </>
          ),
        }}
      />
    </>
  )
}

function Places({ rows }: { rows: typeof mobileSteps }) {
  return (
    <dl className="flex flex-col gap-3 text-xs">
      {rows.map(([system, step]) => (
        <div key={system} className="flex flex-col gap-0.5">
          <dt className="font-semibold text-fg">{system}</dt>
          <dd className="text-fg-muted">{step}</dd>
        </div>
      ))}
    </dl>
  )
}

function DesktopCode() {
  const [tool, setTool] = useState<(typeof desktopTools)[number]>('tauri')
  return (
    <>
      <ChoiceRow
        aria-label={copy.code}
        options={desktopTools.map((value) => ({ value, label: desktopToolCopy[value].label }))}
        value={tool}
        onValueChange={setTool}
      />
      <Views
        shown={tool}
        views={Object.fromEntries(
          desktopTools.map((value) => [
            value,
            <>
              <InspectorHint>{desktopToolCopy[value].hint}</InspectorHint>
              <Code
                file={desktopToolCopy[value].file}
                language="json"
                code={desktopConfig[value]}
              />
            </>,
          ]),
        )}
      />
      <Places rows={desktopSteps} />
    </>
  )
}

const contentOf = ({ set, name, folder }: IconSetInput) =>
  set === 'website' ? `${name.trim()}\n${folderBase(folder)}` : ''

export interface IconSetDialogProps {
  input: IconSetInput
  picture: ReactNode
  archive: string
  downloaded: IconSetInput | null
  busy: boolean
  other: boolean
  error?: string
  typedName?: string
  onName?: (name: string) => void
  onFolder: (folder: string) => void
  onDownload: () => void
  onClose: () => void
}

export function IconSetDialog({
  input,
  picture,
  archive,
  downloaded,
  busy,
  other,
  error,
  typedName,
  onName,
  onFolder,
  onDownload,
  onClose,
}: IconSetDialogProps) {
  const id = useId()
  const title = useRef<HTMLHeadingElement>(null)
  const { set, folder } = input
  const text = setCopy[set]
  const done = downloaded !== null && !busy && !error
  const changed = done && contentOf(downloaded) !== contentOf(input)

  useEffect(() => title.current?.focus(), [])

  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={`${id}-title`}
      describedBy={`${id}-status`}
      className="max-w-190"
    >
      <header className="flex items-center gap-3.5 border-b border-border py-4 ps-5 pe-14">
        <span aria-hidden="true" className="size-11 shrink-0 overflow-hidden rounded-xl">
          {picture}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            ref={title}
            id={`${id}-title`}
            tabIndex={-1}
            className="text-md font-semibold text-fg outline-none"
          >
            {done ? text.ready : text.setup}
          </h2>
          <div id={`${id}-status`} role="status" className="text-xs text-fg-subtle">
            {busy ? (
              <span className="flex items-center gap-1.5">
                <Spinner size="sm" hidden />
                {other ? copy.waiting : copy.making(archive)}
              </span>
            ) : done ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <CircleCheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-green-soft-fg"
                />
                <span className="min-w-0 truncate">{copy.started(archive)}</span>
              </span>
            ) : (
              !error &&
              (set !== 'website' ? copy.setupHint : onName ? copy.websiteHint : copy.folderHint)
            )}
          </div>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      </header>
      <div className="grid md:grid-cols-[2fr_3fr]">
        <Step number={1} title={copy.unpack}>
          {set === 'website' && (
            <>
              <InspectorHint>{copy.unpackHint}</InspectorHint>
              <div className="flex min-w-0 gap-2">
                {onName && (
                  <TextField
                    id={`${id}-name`}
                    label={copy.name}
                    value={typedName ?? input.name}
                    maxLength={60}
                    onValueChange={onName}
                    className="flex-1"
                  />
                )}
                <TextField
                  id={`${id}-folder`}
                  label={copy.folder}
                  value={folder}
                  dir="ltr"
                  maxLength={200}
                  spellCheck={false}
                  onValueChange={onFolder}
                  className={onName ? 'w-24' : 'flex-1'}
                />
              </div>
            </>
          )}
          <ul className="flex flex-col text-2xs">
            {text.contents.map(([file, note]) => (
              <li key={file} className="flex min-w-0 gap-2 border-border py-1.5 not-first:border-t">
                <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-fg">
                  {file}
                </span>
                <span className="shrink-0 text-fg-subtle">{note}</span>
              </li>
            ))}
          </ul>
        </Step>
        <Step
          number={2}
          title={text.use}
          className="border-t border-border md:border-s md:border-t-0"
        >
          {set === 'website' ? (
            <WebsiteCode input={input} />
          ) : set === 'mobile' ? (
            <Places rows={mobileSteps} />
          ) : (
            <DesktopCode />
          )}
        </Step>
      </div>
      {changed && (
        <p role="status" className="border-t border-border px-5 py-2.5 text-xs text-amber-soft-fg">
          {copy.changed}
        </p>
      )}
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
        <Button variant={done && !changed ? 'primary' : 'secondary'} onClick={onClose}>
          {downloaded ? copy.done : copy.cancel}
        </Button>
        <Button
          variant={done && !changed ? 'secondary' : 'primary'}
          loading={busy}
          onClick={() => {
            title.current?.focus()
            onDownload()
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {error ? copy.retry : downloaded ? copy.again : copy.download}
        </Button>
      </footer>
    </Dialog>
  )
}
