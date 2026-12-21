# Module: game development

- Set a frame budget per target platform in PROJECT.md (e.g. 16.6 ms for 60 fps, 11.1 ms
  for 90 fps VR) and profile against it on the lowest target hardware, not the dev machine.
- No allocations, file I/O or blocking calls in per-frame code; pool frequently spawned
  objects; stream or load assets asynchronously.
- Gameplay logic stays separate from rendering and input, so it can be unit-tested and,
  for multiplayer or replays, run deterministically (fixed timestep, seeded randomness).
- Multiplayer: the server is authoritative; never trust client-reported state, positions
  or currency; rate-limit and validate every client message.
- Large binary assets go through Git LFS (or the engine's VCS); commit engine metadata
  files with their assets. Never hand-edit generated engine files.
- Save files carry a version number and migrate forward; a corrupt save never crashes
  the game, and writes are atomic.
- Accessibility: remappable controls, subtitles, colorblind-safe cues, adjustable text
  size, and options to reduce motion and flashing.
- Keep platform certification requirements (console TRCs, store rules) in PROJECT.md;
  submission and store builds are gates.
- Crash reporting and basic telemetry follow the privacy rules; ask consent where the law
  requires it, especially for children.
