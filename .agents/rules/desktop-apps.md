# Module: desktop apps
Standards: Electron security checklist, Tauri 2 security model (capabilities, CSP).

## Electron
- Every window: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`
  (current defaults; never turn them off). Never load remote content in a window that
  has your preload.
- Expose a minimal API through `contextBridge`: one function per action, no raw
  `ipcRenderer`, filesystem, shell or process access. Validate the sender and arguments
  of every IPC message in the main process.
- Strict CSP; no `file://` for app content (use a custom protocol); limit navigation and
  new windows; never pass untrusted URLs to `shell.openExternal`.
- Review Electron fuses before release and turn off what the app doesn't use. Stay on a
  supported Electron version.

## Tauri
- Grant the fewest capabilities per window; scope filesystem, shell and HTTP permissions
  to exact paths and hosts. Keep a strict CSP (never `null` in production).

## Both
- Treat the UI layer as untrusted: privileged work happens in the main/Rust side after
  validation, the same as a server endpoint.
- Sign and notarize builds (Windows Authenticode, macOS notarization). Auto-updates come
  over HTTPS and are signature-verified; a failed update keeps the old version working.
- Secrets never ship in the app; store user tokens in the OS keychain/credential store.
- Store user data in the OS's per-user app data folder; migrate settings between versions.
- Test on every target OS (Windows, macOS, Linux) in CI; check installer, first run and
  upgrade from the previous version.
- Accessibility: keyboard use, screen-reader labels, system font scaling, high contrast.
  Before a release, run `.agents/playbooks/accessibility-audit.md`.
