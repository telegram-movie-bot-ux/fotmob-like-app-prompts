# Pitchside for Wear OS

A standalone watch app: live scores, with your chosen team first. It reads Pitchside's public API
(no sign-in on the watch) and refreshes every 30 seconds while open.

Build in Android Studio (Ladybug or later) with the Wear OS emulator, or:

```bash
PITCHSIDE_API_URL=https://your-api.example.com ./gradlew :app:assembleRelease
```

It uses the phone app's package name (`app.pitchside.mobile`) so Google Play can list both under one app.
Generate the Gradle wrapper once with `gradle wrapper` (not committed).
