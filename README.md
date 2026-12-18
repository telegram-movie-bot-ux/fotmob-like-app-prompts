# Pitchside

An original football live-score and stats app with its own brand (deep green + electric lime). It runs on iOS, Android and the web.

**Status: Phases 1–4 of 5 done.** That covers the architecture, data ingest, live updates, the app shell, the full Match Center, league, team and player pages with search and comparison, and now accounts, onboarding, the Following feed, push notifications, news and transfers, and calendar export.

![Matches, dark](docs/screenshots/1-matches-dark.png)

## What's in the repo

```
apps/
  api/      NestJS + Prisma (PostgreSQL) + Redis + Socket.IO
  mobile/   Expo (React Native, expo-router) for iOS / Android / web
  web/      Next.js
packages/
  core/     Shared TypeScript: domain types, live protocol, diffing, brand tokens, feature flags, formatters
```

### How live data flows

```
API-Football ──► ingest worker ──► PostgreSQL (normalized schema)
 (or mock)          │
                    ├─ diff vs last snapshot (Redis)
                    └─ publish only changes ──► Redis pub/sub ──► Socket.IO gateway ──► apps
```

* **Provider layer** (`apps/api/src/providers`): every provider implements `FootballProvider` and returns Pitchside's own types. `ExternalRef` maps provider ids to our ids, so a second provider (for example the Sportmonks xG add-on) can be linked to the same teams later.
* **API-Football v3** adapter: sends the key header, batches 20 fixture ids per call, follows pagination, and enforces a per-minute and per-day **rate limiter** that also trusts the API's `x-ratelimit-*` headers.
* **Mock provider**: a deterministic simulator with fictional leagues and clubs. Matches are spread around server start, so there are always live games. You can run everything without a key.
* **Ingest worker**:
  * polls live matches every `LIVE_POLL_SECONDS` (15 s by default), and slows down automatically when the remaining daily budget can't keep that pace
  * skips the provider entirely when nothing is live or about to start
  * finalizes matches that just ended
  * refreshes lineups and stats every minute for live matches and matches starting within the hour
  * syncs today's schedule hourly and the other days every 6 h; standings every 6 h
* **WebSocket rooms**: `live:all`, `fixture:<id>`, `team:<id>`, `competition:<id>`. Events are `fixture:patch` (changed fields only), `fixture:events` and `fixture:goal`.
* **The API key never leaves the server.** The apps only talk to the Pitchside API.
* **Feature flags** (`GET /v1/config`): xG, shot map and momentum are **off**, because API-Football doesn't supply that data.

### REST endpoints

| Endpoint | Description |
|---|---|
| `GET /health` | DB/Redis status, provider, remaining API budget |
| `GET /v1/config` | Feature flags |
| `GET /v1/fixtures?date=YYYY-MM-DD&tz=Area/City` | One local day's fixtures, grouped by competition, top competitions first |
| `GET /v1/fixtures/live` | Live matches |
| `GET /v1/fixtures/:id` | Fixture, events, lineups, stats, venue, Player of the Match. Fetches lineups/stats once on demand if they aren't stored yet |
| `GET /v1/fixtures/:id/preview` | Last-5 form for both teams and their head-to-head before this match (provider history cached 6 h) |
| `GET /v1/competitions[?q=]` | Competitions |
| `GET /v1/competitions/:id` | One competition |
| `GET /v1/competitions/:id/standings?view=all\|home\|away` | Current table; `home`/`away` are computed from this season's results |
| `GET /v1/competitions/:id/fixtures` | The season's fixtures grouped by round |
| `GET /v1/competitions/:id/leaders` | Top players for goals, assists, goals + assists, rating, clean sheets, yellow cards |
| `GET /v1/competitions/:id/team-of-the-week` | Best-rated starters of the last 7 days in a 4-3-3 |
| `GET /v1/teams/:id` | Overview: next match, form, league position, season record, venue, coach, squad by position |
| `GET /v1/teams/:id/fixtures` · `/transfers` · `/injuries` | Results and upcoming, transfers in and out, injuries and suspensions |
| `GET /v1/players/:id` | Profile, season totals, per-90 percentiles vs. same-position peers, match ratings, career, transfers, trophies, injuries |
| `GET /v1/players/compare?ids=a,b[,c]` | Side-by-side per-90 values and percentiles for 2–3 players |
| `GET /v1/search?q=` | Fuzzy search across teams, players, competitions and coaches (Postgres `pg_trgm`, accent-insensitive) |

**Accounts, follows, alerts, news (Phase 4).** Endpoints marked 🔒 need `Authorization: Bearer <token>`.

| Endpoint | Description |
|---|---|
| `GET /v1/auth/providers` | Which sign-in methods are configured (email always; Apple/Google when their client ids are set) |
| `POST /v1/auth/anonymous` | Creates a guest account for a new install and returns its token |
| `POST /v1/auth/register` · `/login` | Email and password. Registering upgrades the current guest in place; signing in merges the guest's follows and devices into the account |
| `POST /v1/auth/apple` · `/google` | Sign in with an Apple or Google ID token (verified against their public keys) |
| 🔒 `POST /v1/auth/logout` · `POST /v1/auth/password` · `DELETE /v1/auth/account` | Sign out, change password, delete the account and everything tied to it |
| 🔒 `GET/PATCH /v1/me` | Profile, language, time zone and notification preferences |
| 🔒 `GET/POST /v1/me/follows` · `PUT/DELETE /v1/me/follows/:kind/:id` | Follow teams, competitions, players and single matches, with optional per-follow alert switches |
| 🔒 `POST/DELETE /v1/me/devices` | Register an FCM or APNs push token for this device |
| 🔒 `GET /v1/me/notifications` · `POST /v1/me/notifications/read` | Notification history |
| 🔒 `GET /v1/me/feed` | Live, upcoming and recent matches, players' last ratings and news for everything followed |
| 🔒 `GET /v1/me/calendar` · `POST /v1/me/calendar/rotate` | Private calendar link, and a way to turn the old one off |
| `GET /v1/calendar/:token.ics` · `GET /v1/teams/:id/calendar.ics` | Calendar feeds (yours, or any team's) |
| `GET /v1/onboarding?country=` | Suggested leagues, teams and players, local ones first |
| `GET /v1/news` · `/v1/news/:id` | News with `scope=following\|all`, `lang`, team/player/competition filters and paging |
| `GET /v1/transfers?status=rumour\|confirmed` | Transfer centre: confirmed moves from data plus rumour and confirmation stories, each with a reliability label |

Team, league and player data is fetched from the provider on first view and then cached (profiles 12–24 h, injuries and fixtures 6 h). League player stats are paged and stop early when the daily request budget falls below 40%.

## Run it

Requirements: Node 22+, pnpm 10, Docker (or a local PostgreSQL 16 and Redis 7).

```bash
pnpm install
pnpm db:up                                # Postgres + Redis in Docker
cp apps/api/.env.example apps/api/.env    # DATA_PROVIDER=mock works with no key
pnpm --filter @pitchside/core build
pnpm --filter @pitchside/api build
pnpm db:migrate
pnpm db:seed
pnpm dev:api                              # http://localhost:4000
```

Then, in other terminals:

```bash
pnpm dev:web          # http://localhost:3000
pnpm dev:mobile       # Expo: press i / a / w, or scan the QR code with Expo Go
```

On a real phone, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to your computer's LAN IP (for example `http://192.168.1.20:4000`).

**Faster demo:** `MOCK_SPEED=20 LIVE_POLL_SECONDS=5 pnpm dev:api` plays a whole match in about 5 minutes.

### Accounts, push notifications and news (Phase 4)

Everything works without any of this: guests are created automatically, email sign-in always works, push messages go to the API log, and the simulator writes its own news. Set these in `apps/api/.env` for the real thing (all are documented in `.env.example`):

* **Sign in with Apple:** `APPLE_CLIENT_IDS` = your app's bundle id (and your Services ID for the web), comma-separated. The iOS app already has the Apple sign-in capability in `app.json`.
* **Sign in with Google:** `GOOGLE_CLIENT_IDS` on the API, and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `apps/mobile/.env`. The Google button stays hidden until these are set.
* **Android push (FCM):** create a Firebase project, download a service-account key and set `FCM_SERVICE_ACCOUNT` (a file path, the JSON itself, or `base64:` + the JSON). Add your app's `google-services.json` to `apps/mobile/` and point `android.googleServicesFile` at it in `app.json`.
* **iOS push (APNs):** create an APNs auth key (.p8) in your Apple developer account and set `APNS_KEY` (path or contents), `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, and `APNS_PRODUCTION=true` for App Store and TestFlight builds.
* **Push needs a development build** (`npx expo run:ios` / `run:android`, or an EAS build). It does not work in Expo Go or in a browser.
* With no push credentials, `PUSH_LOG_ONLY` is on and every alert is written to the API log as `[Push] → …`, so you can watch them during development.
* **News feeds:** `NEWS_FEEDS` is a JSON list of RSS/Atom feeds you are licensed to use, e.g. `[{"url":"https://example.com/football.rss","name":"Example Sport","lang":"en","tier":"high"}]`. `tier` (`official`, `high`, `medium`, `low`) sets the reliability label shown on transfer stories. Only the headline, a short excerpt (up to 280 characters) and the link are stored; readers open the full story at the publisher. `NEWS_MOCK=false` turns the simulator's stories off.
* **`PUBLIC_URL`** is the API's public address; calendar links are built from it.
* **`TRUST_PROXY`**: sign-in attempts are limited per visitor IP (10 per 10 minutes). The web app signs people in from its server and passes the visitor's IP on, so list your web server and any load balancer here (default: `loopback`, i.e. the same machine).

How alerts are decided (`packages/core/src/notifications.ts`): each alert type has a default per follow kind (a followed team gets every match alert, a followed league gets none until you switch them on, a followed match gets all), each follow can override those, and account-wide switches can turn a type off everywhere. **Quiet hours drop alerts rather than delaying them**, so you don't wake up to a pile of stale goal alerts. Spoiler-free mode keeps scores out of alert text. Each user gets each alert once, even across restarts.

The web app stores the session in an httpOnly cookie (`ps_token`), so the browser's JavaScript never sees the token. Apple and Google sign-in are mobile-only for now.

### Switch to real data (API-Football)

1. Get a key at api-football.com (dashboard.api-football.com).
2. Set these in `apps/api/.env`:
   ```
   DATA_PROVIDER=api-football
   API_FOOTBALL_KEY=your-key
   API_FOOTBALL_MAX_PER_MINUTE=10      # your plan's limits
   API_FOOTBALL_MAX_PER_DAY=100
   API_FOOTBALL_LEAGUES=39,140,135,78,61,2,3   # optional: limit to these leagues
   ```
3. Run `pnpm db:seed`, then `pnpm dev:api`.

The free plan (100 requests a day) is enough to try the app, but not for 15-second live polling. The worker stretches the interval to fit the budget (about every 15–20 minutes), and keeps 20% spare. Real-time live scores need a paid plan.

## Tests

```bash
pnpm --filter @pitchside/core build && node --test packages/core/dist/*.test.js
pnpm --filter @pitchside/api build && cd apps/api && node --test dist/**/*.test.js dist/*/*/*.test.js
```

These cover:
* diffing and the match clock
* pitch layout, Player of the Match, stats comparison, form and head-to-head
* time-zone day ranges, including a DST change
* per-90 metrics, percentiles, stat leaders, Team of the Week, home/away tables, name normalisation
* the API-Football mapping (status codes, events, stable event ids, stats, standings)
* the rate limiter
* the HTTP client against a fake server
* alert decisions (defaults, per-follow overrides, quiet hours across midnight, time zones), alert text in English and Spanish, spoiler-free text
* transfer rumour/confirmed classification, news tagging, RSS/Atom/RDF parsing, calendar (.ics) escaping and line folding
* password hashing, Apple/Google ID-token checks against a local key set
* FCM and APNs senders against fake servers, including dead-token handling

## Roadmap

1. ✅ Architecture, schema, ingest, live WebSockets, app shell (tabs, themes, i18n en/es, offline cache, skeletons, accessibility labels)
2. ✅ Match Center on mobile and web, with five tabs:
   * **Facts:** Player of the Match, timeline with running score and half-time/full-time dividers, match info (kick-off, venue, capacity, referee)
   * **Lineups:** both teams on one pitch with formations, 0–10 ratings, goals, cards and substitution markers, plus bench and coaches
   * **Stats:** comparison bars
   * **H2H:** recent form and head-to-head record
   * **Table:** with both teams highlighted; hidden when the competition has no table

   Also: live refresh of the open match, and a ★ Following filter on the Matches tab (teams followed on this device)
3. ✅ Leagues, teams, players, search and comparison on mobile and web:
   * **League:** table (all / home / away), matches by round, player stat leaders, Team of the Week on a pitch
   * **Team:** overview, squad by position, results and fixtures, transfers in and out, injuries; follow star
   * **Player:** bio, season stats, percentile radar and bars vs. same-position players (min. 450 minutes), match-by-match rating chart, career, transfers, trophies, injury history
   * **Compare:** 2–3 players on one radar with a table of values and percentiles
   * **Search:** fuzzy and typo-tolerant ("harbr city" finds Harbor City), recent searches on mobile, header search button

   Every team, player and league name in the Match Center, tables and lists now links to its page. The typed API client now lives in `@pitchside/core` and is shared by both apps.
4. ✅ Accounts, personalization, notifications and news on mobile and web:
   * **Accounts:** every install starts as a guest, so nothing is lost before sign-up. Email/password, Sign in with Apple, and Google sign-in; signing in merges the guest's follows. Sign out and account deletion.
   * **Onboarding:** pick leagues, teams and players (local ones first, from the device's country), then turn on push
   * **Following tab:** live, upcoming and recent matches, your players' latest ratings, and news about your picks
   * **Follow anything:** star teams, leagues and players, and a bell on a single match. Each has its own alert switches.
   * **Push notifications** through FCM and APNs: match reminder, kick-off, lineups, goals (with scorer and assist), red cards, VAR, missed penalties, half-time, full-time, followed player scores/assists/comes on, confirmed transfers, breaking news. Quiet hours, spoiler-free mode, notification history, tap to open the match.
   * **News and transfer centre:** licensed RSS/Atom feeds, tagged with teams, players and leagues, filtered to your follows, English or Spanish; rumours vs. confirmed with a reliability label
   * **Calendar:** subscribe to your followed teams' fixtures in any calendar app; the link can be reset
   * **Web:** sign in and create an account, Following page, News and Transfers, follow buttons on team, league and player pages, calendar link
5. AI insights, win probability, spoiler-free mode, Live Activities and widgets, social, fantasy, watch apps, Pro subscription, store builds

## Known gaps

* The web and mobile apps share types, logic and brand tokens through `@pitchside/core`, but **not UI components** yet. Sharing components through react-native-web comes in a later phase.
* Competition type and gender for API-Football are guessed from league names. Syncing `/leagues` would give exact values.
* **Not available from API-Football:** squad market values, a club's trophy history and an xG table. These need another source (the xG table can use the Sportmonks add-on).
* **Search needs the `pg_trgm` extension.** The migration creates it, which needs a database role allowed to create extensions (managed Postgres services usually allow `pg_trgm`).
* **Simulator caveat:** the mock plays every club every day, so a team's all-competitions season record (e.g. 28 played) doesn't match its league table, and match-by-match ratings don't add up exactly to the season rating. Real data doesn't have this problem.
* On the free API-Football plan, a big league's player stats take many requests, so the first view of a league's leaders may be partial until the next day's budget.
* **Push isn't tested on a real phone yet.** The FCM and APNs senders are tested against fake servers that follow their protocols, and the mobile app registers native device tokens, but a real delivery needs your Firebase and Apple keys and a development build.
* **Simulator news** is written by the simulator (match reports, one confirmed transfer, a few rumours a day). Real news needs feeds you are licensed to use.
* Web sign-in is email only; Apple and Google sign-in are in the mobile app.
* Notification settings and per-follow alerts are managed in the mobile app; the web shows the feed and follows.
* **Not built yet: predicted lineups, weather and TV listings.** API-Football has no data for them, so each needs another source:
  * weather: a weather API, using the venue's location
  * TV listings: a licensed TV-guide feed
  * predicted lineups: a provider that publishes them
* **Shot map, momentum graph and xG rows** are built behind flags that are off. They need a provider with shot-level data, such as Sportmonks with its xG add-on.
* **Aggregate scores** for two-legged ties are in the schema but not filled from API-Football yet.
* For multiple API instances, add the Socket.IO Redis adapter. A single instance doesn't need it.
