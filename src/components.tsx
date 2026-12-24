import { type ReactNode, type Ref, useLayoutEffect, useRef, useState } from 'react'
import { fontScale, LINE_HEIGHT, MAX_THOUGHT, TEXT_WIDTH } from './lib/layout'

type ThoughtFieldProps = {
  value: string
  radius: number
  onChange: (value: string) => void
  onSubmit: () => void
}

/** The text field sits directly on the orb, set to match the grains it becomes. */
export function ThoughtField({ value, radius, onChange, onSubmit }: ThoughtFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const fontSize = Math.max(16, fontScale(value.trim().length) * radius)

  useLayoutEffect(() => {
    const element = field.current
    if (!element) return
    element.style.height = '0'
    element.style.height = `${element.scrollHeight}px`
  }, [value, fontSize, radius])

  return (
    <textarea
      ref={field}
      autoFocus
      rows={1}
      value={value}
      maxLength={MAX_THOUGHT}
      enterKeyHint="done"
      aria-label="What’s weighing on you?"
      placeholder="What’s weighing on you?"
      className="fade-in block resize-none overflow-hidden bg-transparent text-center text-cream caret-accent outline-none placeholder:text-cream/60"
      style={{ width: radius * TEXT_WIDTH, fontSize, lineHeight: LINE_HEIGHT }}
      onChange={(event) => onChange(event.target.value.replace(/\n/g, ' '))}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
        event.preventDefault()
        onSubmit()
      }}
    />
  )
}

type HoldSurfaceProps = {
  ref?: Ref<HTMLButtonElement>
  onHold: (holding: boolean) => void
}

/** Covers the screen: press anywhere, or hold Space, to breathe in. */
export function HoldSurface({ ref, onHold }: HoldSurfaceProps) {
  const isHoldKey = (key: string) => key === ' ' || key === 'Enter'
  return (
    <button
      ref={ref}
      type="button"
      autoFocus
      aria-label="Hold to breathe in, let go to breathe out"
      className="absolute inset-0 cursor-pointer touch-none select-none outline-none"
      style={{ WebkitTouchCallout: 'none' }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        onHold(true)
      }}
      onPointerUp={() => onHold(false)}
      onPointerCancel={() => onHold(false)}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isHoldKey(event.key)) return
        event.preventDefault()
        if (!event.repeat) onHold(true)
      }}
      onKeyUp={(event) => {
        if (isHoldKey(event.key)) onHold(false)
      }}
      onBlur={() => onHold(false)}
    />
  )
}

const HELPLINES = [
  { place: 'India', name: 'Tele-MANAS', number: '14416' },
  { place: 'US and Canada', name: '988 Lifeline', number: '988' },
  { place: 'UK and Ireland', name: 'Samaritans', number: '116123' },
]

export function Support({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  return (
    <section
      aria-labelledby="support-title"
      className="fade-in absolute inset-0 z-10 flex overflow-y-auto bg-ink/85 p-6"
    >
      <div className="m-auto max-w-md">
        <h2 id="support-title" className="text-3xl leading-tight text-balance">
          That sounds really painful. You deserve a person for this.
        </h2>
        <p className="mt-4 text-lg text-mist">
          You can talk to someone now, for free. If you’re in immediate danger, call your local
          emergency number.
        </p>
        <ul className="mt-6 text-lg">
          {HELPLINES.map(({ place, name, number }) => (
            <li key={number} className="flex justify-between gap-4 border-b border-white/10 py-3">
              <span>
                {name} <span className="text-mist">({place})</span>
              </span>
              <a className="text-accent underline underline-offset-4" href={`tel:${number}`}>
                {number}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-lg">
          <a
            className="text-accent underline underline-offset-4"
            href="https://findahelpline.com"
            target="_blank"
            rel="noreferrer"
          >
            Find a helpline in another country
          </a>
        </p>
        <div className="mt-8 -ml-3 flex flex-wrap gap-2 text-lg">
          <button type="button" autoFocus className="quiet-button" onClick={onBack}>
            Go back
          </button>
          <button type="button" className="quiet-button" onClick={onContinue}>
            Breathe for a minute anyway
          </button>
        </div>
      </div>
    </section>
  )
}

export function SkyCount({ count, onClear }: { count: number; onClear: () => void }) {
  const [confirming, setConfirming] = useState(false)
  if (count === 0) return null
  if (confirming) {
    return (
      <div className="flex items-center">
        <span>Clear your sky?</span>
        <button type="button" className="quiet-button" onClick={onClear}>
          Clear
        </button>
        <button type="button" className="quiet-button" onClick={() => setConfirming(false)}>
          Keep
        </button>
      </div>
    )
  }
  return (
    <button type="button" className="quiet-button" onClick={() => setConfirming(true)}>
      {count} {count === 1 ? 'star' : 'stars'} in your sky
    </button>
  )
}

type TitleCardProps = {
  title: string
  text: string
  action: string
  /** Fades out while the dust gathers, instead of vanishing on click. */
  leaving: boolean
  onAction: () => void
  children?: ReactNode
}

/** Words and a button floating over the drifting dust. Opens and closes a session. */
export function TitleCard({ title, text, action, leaving, onAction, children }: TitleCardProps) {
  return (
    <div
      inert={leaving}
      className="absolute inset-0 grid place-items-center px-6 text-center transition-opacity duration-700"
      style={{ opacity: leaving ? 0 : 1 }}
    >
      <div className="fade-in dust-shade px-6 py-16 sm:px-20">
        <p className="text-5xl text-balance sm:text-6xl">{title}</p>
        <p className="mt-4 text-lg text-balance text-mist sm:text-xl">{text}</p>
        <div className="mt-9 flex flex-col items-center gap-3 text-lg">
          <PillButton onClick={onAction}>{action}</PillButton>
          {children}
        </div>
      </div>
    </div>
  )
}

export function PillButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="fade-in cursor-pointer rounded-full border border-accent/50 px-7 py-2.5 text-lg transition-colors hover:bg-accent/15"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/**
 * Browsers only reveal which audio device is in use after granting microphone
 * access, so headphones can't be detected quietly. Stereo starts on, and anyone
 * on speakers can turn it off.
 */
export function HeadphoneSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className="quiet-button flex items-center gap-2 text-base aria-pressed:text-accent"
      onClick={onToggle}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-4.5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
        <rect x="3" y="14" width="4" height="6" rx="1.5" />
        <rect x="17" y="14" width="4" height="6" rx="1.5" />
      </svg>
      Use headphones · Stereo {on ? 'on' : 'off'}
    </button>
  )
}
