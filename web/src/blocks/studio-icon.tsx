import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from 'react'

import { cn, Spinner } from '../ui/kit.tsx'

export function maskStyle(src: string, color: string): CSSProperties {
  const value = `url("${src.replace(/["\\\n]/g, encodeURIComponent)}") center / contain no-repeat`
  return { backgroundColor: color, mask: value, WebkitMask: value }
}

export type StudioIconProps = Omit<ComponentProps<'span'>, 'children'> & {
  src?: string
  ink?: string
  label?: string
  busy?: boolean
  loadingLabel?: string
}

export function StudioIcon({
  src,
  ink,
  label,
  busy = false,
  loadingLabel = 'Loading',
  className,
  ...props
}: StudioIconProps) {
  const image = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState<string>()
  useEffect(() => {
    if (src && image.current?.complete) setLoaded(src)
  }, [src])
  const waiting = busy || (src !== undefined && !src.startsWith('data:') && loaded !== src)
  const settle = () => setLoaded(src)
  return (
    <span
      data-slot="studio-icon"
      data-busy={waiting || undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      aria-busy={waiting || undefined}
      className={cn(
        'relative inline-flex size-24 shrink-0 items-center justify-center overflow-hidden',
        className,
      )}
      {...props}
    >
      {src && ink && (
        <span
          className={cn('block size-full', waiting && 'opacity-0')}
          style={maskStyle(src, ink)}
        />
      )}
      {src && (
        <img
          ref={image}
          src={src}
          alt=""
          draggable={false}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={settle}
          onError={settle}
          className={cn(
            'size-full object-contain',
            waiting && 'opacity-0',
            ink ? 'hidden' : 'block',
          )}
        />
      )}
      {waiting && (
        <Spinner
          size="lg"
          label={loadingLabel}
          className="absolute inset-0 m-auto text-fg-subtle"
        />
      )}
    </span>
  )
}
