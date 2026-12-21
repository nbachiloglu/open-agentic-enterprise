# Module: embedded and firmware
Standards: MISRA C/C++ or SEI CERT C (record which in PROJECT.md), IEC 62443 / ETSI EN
303 645 for connected devices where they apply.

- Follow the coding standard in PROJECT.md; run its static analyzer (e.g. cppcheck with
  the MISRA addon, clang-tidy, PC-lint) in CI with zero new findings.
- Compile with all warnings as errors; enable stack protection and other hardening the
  toolchain supports.
- No dynamic memory allocation after initialization; fixed-size buffers with bounds
  checks. Track RAM, flash and stack budgets per build and fail the build over budget.
- Interrupt handlers are short: set a flag or queue data; shared data uses atomics,
  critical sections or RTOS primitives. Document every shared variable's owner.
- A watchdog is enabled in release builds and fed only from the main loop's health check.
- Every hardware access goes through a small hardware-abstraction layer, so logic is
  unit-tested on the host; hardware-in-the-loop tests cover drivers and timing.
- Define behavior for brown-out, power loss during writes (atomic or journaled storage)
  and peripheral failure; the device reaches a safe state.
- Firmware updates: signed images, verified by the bootloader, with A/B slots or
  rollback; never brick on a failed update. Secure boot where the hardware supports it.
- No default or shared credentials across devices; unique per-device keys in protected
  storage. Debug ports (JTAG/SWD, UART consoles) are locked in production builds.
- Flashing real hardware, changing fuses/option bytes or production keys is a gate.
