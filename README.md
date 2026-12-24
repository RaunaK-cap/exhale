# Exhale

Put a heavy thought into a glowing orb and breathe it away in about a minute.
Press start and drifting dust gathers into the orb. Hold to breathe in, let go to breathe out. Each exhale turns part of the thought
to dust and wears holes in the orb. On the last one the orb shatters and scatters
across the page, leaving one star in your sky, and drifts there until you start again.

The words are never stored or sent anywhere. Only star positions, the sound
setting and the last colour theme are kept, in `localStorage`.

```sh
bun install
bun dev        # start the dev server
bun run test   # logic tests
bun run build  # type-check and build to dist/
```

| Path | What it holds |
| --- | --- |
| `src/App.tsx` | Phases of a session and the frame loop |
| `src/components.tsx` | Text field, hold surface, support screen |
| `src/lib/` | Breath timing, copy, colour themes, layout, star storage, safety check |
| `src/scene/` | Three.js scene, shaders, text-to-dust |
| `src/audio/` | Generated drone, breath and chime |
