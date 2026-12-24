import { useCallback, useEffect, useRef, useState } from 'react'
import { Soundscape } from './audio/soundscape'
import {
  HeadphoneSwitch,
  HoldSurface,
  PillButton,
  SkyCount,
  Support,
  ThoughtField,
  TitleCard,
} from './components'
import {
  breathIndex,
  type Cue,
  cueFor,
  EMPTY_BREATH,
  GATHER_SECONDS,
  guidedHold,
  isGone,
  SHATTER_SECONDS,
  stepBreath,
} from './lib/breath'
import { orbRadiusPx } from './lib/layout'
import { pickLines } from './lib/lines'
import { needsSupport } from './lib/safety'
import { addStar, loadSky, placeStar, saveSky, type SkyStar } from './lib/sky'
import { themeForVisit } from './lib/themes'
import type { OrbScene } from './scene/scene'

/** intro → gather → write → breathe → shatter → after → (rest) → gather */
type Phase = 'intro' | 'gather' | 'write' | 'support' | 'breathe' | 'shatter' | 'after' | 'rest'

// Chosen once per page load, outside React so re-renders can't change it.
const theme = themeForVisit()
document.documentElement.style.setProperty('--color-accent', theme.accent)

const HEADPHONES_BY_DEFAULT = true

const CUES: Record<Cue, string> = {
  ready: 'Press and hold to breathe in',
  in: 'Breathe in',
  full: 'Now let go',
  out: 'Breathe out, slowly',
}

const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)

export default function App() {
  const [phase, setPhase] = useState<Phase>('intro')
  /** The screen the current gather started from, so its words can fade out. */
  const [startedFrom, setStartedFrom] = useState<Phase>('intro')
  const [thought, setThought] = useState('')
  const [cue, setCue] = useState<Cue>('ready')
  const [line, setLine] = useState('')
  const [guided, setGuided] = useState(false)
  const [muted, setMuted] = useState(false)
  // Never saved: the answer changes with what is plugged in.
  const [headphones, setHeadphones] = useState(HEADPHONES_BY_DEFAULT)
  const [stars, setStars] = useState(loadSky)
  const [radius, setRadius] = useState(() => orbRadiusPx(window.innerWidth, window.innerHeight))
  const [webgl, setWebgl] = useState(true)

  const container = useRef<HTMLDivElement>(null)
  const holdSurface = useRef<HTMLButtonElement>(null)
  const scene = useRef<OrbScene | null>(null)
  const sound = useRef<Soundscape | null>(null)
  // Everything the frame loop reads. Kept out of state so 60fps never re-renders React.
  const live = useRef({
    phase: 'intro' as Phase,
    breath: EMPTY_BREATH,
    holding: false,
    guided: false,
    cue: 'ready' as Cue,
    lines: pickLines(),
    /** Seconds into the current gather or shatter. */
    elapsed: 0,
    stars,
  })

  const goTo = useCallback((next: Phase) => {
    live.current.phase = next
    setPhase(next)
  }, [])

  const updateStars = useCallback((next: SkyStar[]) => {
    live.current.stars = next
    setStars(next)
    saveSky(next)
    scene.current?.setStars(next)
  }, [])

  useEffect(() => {
    const element = container.current!
    const soundscape = new Soundscape(
      HEADPHONES_BY_DEFAULT,
      window.matchMedia('(pointer: coarse)').matches,
    )
    sound.current = soundscape
    let disposed = false
    let frame = 0
    let last = performance.now()

    // Three.js is loaded on its own so the text field is usable straight away.
    import('./scene/scene')
      .then(({ OrbScene }) => {
        if (disposed) return
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const created = new OrbScene(element, reducedMotion, theme)
        created.setStars(live.current.stars)
        // Start may have been pressed while this was still loading.
        const { phase } = live.current
        if (phase === 'gather') created.gather()
        else if (phase !== 'intro') created.reset()
        scene.current = created
      })
      .catch((error: unknown) => {
        console.error('Could not start the 3D scene', error)
        if (!disposed) setWebgl(false)
      })

    const breathe = (dt: number) => {
      const state = live.current
      if (state.guided) state.holding = guidedHold(state.breath, state.holding)
      state.breath = stepBreath(state.breath, dt, state.holding)

      const nextCue = cueFor(state.breath, state.holding)
      if (nextCue !== state.cue) {
        state.cue = nextCue
        setCue(nextCue)
        if (nextCue === 'full') vibrate(12)
        if (nextCue === 'out') setLine(state.lines[breathIndex(state.breath)])
      }
      if (isGone(state.breath)) {
        state.breath = { charge: 0, progress: 1 }
        state.holding = false
        state.elapsed = 0
        scene.current?.shatter()
        updateStars(addStar(state.stars, placeStar()))
        soundscape.shatter()
        vibrate([20, 80, 20])
        goTo('shatter')
      }
    }

    const gather = (dt: number) => {
      const state = live.current
      state.elapsed += dt
      if (state.elapsed >= GATHER_SECONDS) goTo('write')
    }

    const shatter = (dt: number) => {
      const state = live.current
      state.elapsed += dt
      if (state.elapsed < SHATTER_SECONDS) return
      soundscape.stop()
      goTo('after')
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const state = live.current
      if (state.phase === 'breathe') breathe(dt)
      else if (state.phase === 'gather') gather(dt)
      else if (state.phase === 'shatter') shatter(dt)
      soundscape.update(state.breath, state.cue === 'out')
      scene.current?.render(dt, state.breath)
    }
    frame = requestAnimationFrame(tick)

    const observer = new ResizeObserver(() => {
      setRadius(orbRadiusPx(element.clientWidth, element.clientHeight))
      scene.current?.resize()
    })
    observer.observe(element)

    const onPointerMove = (event: PointerEvent) => {
      scene.current?.setPointer(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2,
      )
    }
    const release = () => {
      live.current.holding = false
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('blur', release)

    const onVisibility = () => {
      if (document.hidden) soundscape.pause()
      else soundscape.wake()
    }
    // iPhones may only allow the restart from a touch, so any touch tries again.
    const wake = () => soundscape.wake()
    const prepare = () => soundscape.prepare()
    window.addEventListener('pointerdown', prepare, { once: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pointerup', wake)
    window.addEventListener('keydown', wake)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pointerdown', prepare)
      window.removeEventListener('pointerup', wake)
      window.removeEventListener('keydown', wake)
      scene.current?.dispose()
      scene.current = null
      soundscape.dispose()
    }
  }, [goTo, updateStars])

  const start = () => {
    live.current.breath = EMPTY_BREATH
    live.current.elapsed = 0
    setStartedFrom(phase)
    setThought('')
    scene.current?.gather()
    sound.current?.start()
    goTo('gather')
  }

  const begin = () => {
    const text = thought.trim()
    if (!text) return
    Object.assign(live.current, {
      breath: EMPTY_BREATH,
      holding: false,
      cue: 'ready',
      lines: pickLines(),
    })
    setCue('ready')
    setLine('')
    scene.current?.setThought(text)
    sound.current?.start()
    goTo('breathe')
  }

  const submit = () => {
    if (needsSupport(thought)) goTo('support')
    else begin()
  }

  const startOver = () => {
    live.current.breath = EMPTY_BREATH
    live.current.holding = false
    setThought('')
    scene.current?.reset()
    sound.current?.stop()
    goTo('write')
  }

  const toggleGuided = () => {
    const next = !guided
    live.current.guided = next
    live.current.holding = false
    setGuided(next)
    holdSurface.current?.focus()
  }

  const toggleHeadphones = () => {
    const next = !headphones
    setHeadphones(next)
    sound.current?.setHeadphones(next)
    if (next) sound.current?.previewHeadphones()
  }

  const toggleMuted = () => {
    const next = !muted
    setMuted(next)
    sound.current?.setMuted(next)
  }

  const hold = (holding: boolean) => {
    if (!live.current.guided) live.current.holding = holding
  }

  // Text above and below the orb is pinned to its edge, whatever the screen size.
  const aboveOrb = { bottom: `calc(50% + ${radius * 1.12}px)` }
  const belowOrb = { top: `calc(50% + ${radius * 1.18}px)` }

  return (
    <main className="relative h-dvh overflow-hidden select-none">
      <h1 className="sr-only">Exhale: breathe a thought away</h1>
      <div ref={container} aria-hidden="true" className="absolute inset-0" />

      {(phase === 'intro' || (phase === 'gather' && startedFrom === 'intro')) && (
        <TitleCard
          title="Exhale"
          text="Put a heavy thought down. Breathe until it’s gone."
          action="Start"
          leaving={phase === 'gather'}
          onAction={start}
        >
          <HeadphoneSwitch on={headphones} onToggle={toggleHeadphones} />
        </TitleCard>
      )}

      {phase === 'write' && (
        <>
          <div className="absolute inset-0 grid place-items-center">
            <ThoughtField
              value={thought}
              radius={radius}
              onChange={(value) => {
                setThought(value)
                scene.current?.nudge()
              }}
              onSubmit={submit}
            />
          </div>
          <div className="absolute inset-x-0 flex justify-center px-6 text-center" style={belowOrb}>
            {thought.trim() ? (
              <PillButton onClick={submit}>Let it go</PillButton>
            ) : (
              <p className="py-2.5 text-mist">Your words never leave this device.</p>
            )}
          </div>
        </>
      )}

      {phase === 'support' && <Support onBack={() => goTo('write')} onContinue={begin} />}

      {phase === 'breathe' && (
        <>
          <HoldSurface ref={holdSurface} onHold={hold} />
          {!webgl && (
            <p
              className="pointer-events-none absolute inset-0 grid place-items-center px-10 text-center text-2xl transition-opacity duration-1000"
              style={{ opacity: cue === 'out' ? 0.35 : 1 }}
            >
              {thought}
            </p>
          )}
          <div
            className="pointer-events-none absolute inset-x-0 px-6 text-center"
            style={aboveOrb}
            aria-live="polite"
          >
            <p key={line} className="fade-in text-2xl text-balance sm:text-3xl">
              {line}
            </p>
          </div>
          <p
            className="pointer-events-none absolute inset-x-0 px-6 text-center text-lg text-mist"
            style={belowOrb}
          >
            {guided && cue === 'ready' ? CUES.in : CUES[cue]}
          </p>
        </>
      )}

      {(phase === 'after' || (phase === 'gather' && startedFrom === 'after')) && (
        <TitleCard
          title="It’s lost in space now."
          text="The words are gone. One speck of light stays in your sky."
          action="Start again"
          leaving={phase === 'gather'}
          onAction={start}
        >
          <button type="button" className="quiet-button" onClick={() => goTo('rest')}>
            Just look at the sky
          </button>
          <HeadphoneSwitch on={headphones} onToggle={toggleHeadphones} />
        </TitleCard>
      )}

      {phase === 'rest' && (
        <button
          type="button"
          autoFocus
          aria-label="Start again"
          className="absolute inset-0 cursor-pointer outline-none"
          onClick={start}
        />
      )}

      {phase !== 'rest' && phase !== 'support' && (
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-mist *:pointer-events-auto">
          {phase === 'breathe' ? (
            <div className="flex">
              <button type="button" className="quiet-button" onClick={startOver}>
                Start over
              </button>
              <button type="button" className="quiet-button" onClick={toggleGuided}>
                {guided ? 'Let me hold' : 'Just watch'}
              </button>
            </div>
          ) : (
            <SkyCount key={stars.length} count={stars.length} onClear={() => updateStars([])} />
          )}
          <button
            type="button"
            className="quiet-button ml-auto"
            aria-pressed={!muted}
            onClick={toggleMuted}
          >
            Sound {muted ? 'off' : 'on'}
          </button>
        </footer>
      )}
    </main>
  )
}
