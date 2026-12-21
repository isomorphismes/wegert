# Wegert 0.2.0 build review

The 15 December 2026 check covers version code 101 for `org.isomorphisms.wegert`. The [source](https://github.com/isomorphismes/wegert/commit/ab10a9e163b4be1250cc369d98901c9cc48a6501), [F-Droid build](https://github.com/isomorphismes/wegert/actions/runs/39354940984) and [Android build and emulator tests](https://github.com/isomorphismes/wegert/actions/runs/39354940971) all refer to the same revision.

The two unsigned APKs matched byte for byte. The test-signed candidate matched the October 21 C67 file and contained armeabi-v7a, arm64-v8a and x86_64 code. The evidence contains no F-Droid signature or acceptance on a physical phone. The tag workflow still required GitHub downloads at the time of review.

The [four original Actions archives](archives.tsv) matched GitHub’s SHA-256 values at retrieval. Their recorded expiry dates apply to the download links. The [APK digests](apks.tsv) identify the three payloads independently of the archives. All four saved archives and all three APKs were checked again against these tables when the review was published. The production log records a deferred update check.
