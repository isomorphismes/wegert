# Paired A1/C67 non-Gradle qualification

This candidate produces separately installable APKs from one exact Wegert
revision for MIRO A1 (armeabi-v7a) and C67 (arm64-v8a), preserving
org.isomorphisms.wegert, versionCode, test certificate, icons and the visible
name zero & infinity. Cat Food supplies the companion plan, ai-ci the accepted
signer registry, and android-NDK the direct NativeActivity packager.

The source-built AArch64 ICK complex-math object remains selected for the
C67 library. Both A1 and C67 now compile every other maintained C unit with
the qualified ICK division frontend through the shared CMake interface.
NDK compiles its unchanged NativeActivity glue, assembles the ICK output and
links the libraries. Three restored compiler stages and the pinned shared
interface are required as described in `../icky/README.md`. This producer
qualification does not establish either physical device's runtime behavior.

A candidate policy checkout is not publication authority. Physical install/
update/render behavior and F-Droid rebuilding need independent exact receipts.

## Grease inputs for the APK job

The [host setup](../../../.github/actions/grease-host/action.yml) checks the
[release tar and portable launcher](grease-launcher.tsv) before FastChat
restores or rebuilds the Linux host executable from pinned Grease and Oils
sources. Only the launcher comes from the portable package. Wegert rechecks
the staged [archive](grease-host.sha256) and [runtime](grease-runtime.sha256)
before putting Grease on the command path.

The [original 404 for artifact 12192502970](https://github.com/isomorphismes/wegert/actions/runs/52610028180/job/162798469899)
and [successful source route](https://github.com/isomorphismes/wegert/actions/runs/52613988664/job/162812113248)
are separate results. The APK job no longer requests the historical ZIP.
The [ARMv7 numerical check](../../../.github/workflows/ick-source.yml)
depends only on the ICK compiler job and can run even if Grease is unavailable.
