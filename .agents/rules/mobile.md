# Module: mobile apps
Standard: OWASP MASVS (storage, crypto, auth, network, platform, code, privacy).

- Check that each API you use exists on the minimum OS version in PROJECT.md.
- Tokens only in Keychain or Keystore (or a wrapper such as flutter_secure_storage),
  never in plain preferences, files, logs or backups.
- No real secrets in the binary; it can be decompiled. Secret keys stay on the server.
- TLS only; no cleartext exceptions in App Transport Security or the Android network
  security config. Certificate pinning only with a key-rotation plan.
- Validate every deep link, intent and URL scheme input; WebViews load only trusted
  content and expose no native bridge to untrusted pages.
- Hide sensitive screens from app-switcher snapshots and screenshots where the platform
  allows.
- Handle offline use, slow networks and process death with state restore. Every network
  call has a timeout and an error UI.
- Ask for permissions when needed, with a reason, and handle refusal.
- Store privacy declarations (Apple privacy manifest, Google Play Data safety) match what
  the app actually collects.
- Accessibility: screen-reader labels, dynamic type, touch targets of at least 44pt/48dp.
  Before a release, run `.agents/playbooks/accessibility-audit.md`.
- Check small and large screens, light and dark mode, with screenshots as the check.
- Release builds: minified/obfuscated, crash reporting on, debug logging off.
- The API keeps working for older app versions still in use.
- Never commit signing keys, keystores or provisioning profiles. Store submission and
  signing are gates.
