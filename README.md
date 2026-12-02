# Netlingu Stack Gateway

An open CCNA and MTCNA study platform. It combines guided lessons, spaced-repetition
flashcards, practice checkpoints, timed exams, labs, break-fix scenarios, network
simulators, a searchable library, and notes in one focused interface.

Everything runs as a single Node.js service with no external database, no accounts, and
no build step. Curriculum content is seeded into process memory on boot, and every
visitor's progress is saved in their own browser.

## Features

| Area | What it does |
| --- | --- |
| Flashcards | Decks and cards with simplified SM-2 scheduling (Again / Hard / Good / Easy) |
| Review | A due queue across every deck, keyboard-driven, with a session summary |
| Quizzes | Seeded practice checkpoints with explanations, local scoring, and attempt history |
| Exams | Timed 30-question practice exams with overtime detection |
| Dashboard | Due count, streak, review activity, quiz averages, lab completion, recent notes |
| Lessons | Ordered CCNA, MTCNA, and security paths rendered from Markdown with progress |
| Labs | Searchable, topic-grouped catalog with instructions, concepts, commands, and verification |
| Simulators | Browser-only Cisco IOS and MikroTik RouterOS practice; no packets or real devices |
| Projects & scenarios | Open build briefs and break-fix drills with local checklists and outcomes |
| Library | Seeded documents with page-level text and in-app reading |
| Notes | Notebook with tags, edit, and delete, stored in this browser |
| Appearance | Light, dark, and Auto (system) modes, plus English and Indonesian |

## Open access, no database

- There are no login, registration, or admin pages. `/login` and `/register` redirect to
  `/app`, and `/dev-login` is not available.
- No SQLite file, external SQL server, or persistent database is used. Content is seeded
  into process memory at startup, so a restart reloads the bundled curriculum.
- Progress is stored in `localStorage` under `netlingu.progress.v1` by
  `public/js/local-api.js`: card schedules and ratings, quiz and exam attempts, lab
  status and notes, study notes, lesson/project/scenario completion, and the dashboard
  summary.
- Progress never leaves the browser and is not merged across devices. Clearing site data
  starts a fresh record.

## Requirements

- Node.js **24 or newer** (the app uses the built-in `node:sqlite` module for its
  in-memory store)
- Podman (or Docker) with a Compose provider for the container route

## Local development

```sh
npm ci
npm start
```

Open <http://localhost:3000/app> to start studying. Personal progress is saved in the
browser.

Useful scripts:

```sh
npm run dev    # node --watch
npm test       # node --test
```

The test suite uses an in-memory database and temporary data directory, so it never
touches `./data`.

## Apple-style theme

The UI uses an Apple-inspired layer in `public/theme-apple.css`, loaded after
`public/styles.css`, with Light, Dark, and system-following Auto appearances. Its design
read is ENERGY 1, RHYTHM 2, MOTION 1: a restrained palette and low-motion study interface,
with monospace styling reserved for commands and technical labels. Asset links include a
`?v=` query string derived from file metadata so a deploy reliably invalidates cached CSS
and JS.

## Deploy on Render

The repo ships a Render blueprint (`render.yaml`) that builds `Containerfile` and deploys
on every push to `main`.

1. In the Render dashboard, choose **New → Blueprint** and connect
   `adam-dev-tech/netlingu-stack-gateway`.
2. Apply the blueprint. It creates a free web service with trusted proxy and secure
   cookies enabled.
3. No database or disk is needed. The service re-seeds content on boot and visitors keep
   progress in their browser.

`PUBLIC_ORIGIN` is optional on Render: the app falls back to `RENDER_EXTERNAL_URL`.

`.github/workflows/ci.yml` runs `npm test` on every push and pull request.

## Podman / Docker

```sh
cp .env.example .env
podman compose build
podman compose up -d
```

Open <http://localhost:3000>. Check health:

```sh
curl -fsS http://localhost:3000/health
```

The container starts as root only long enough to prepare `DATA_DIR`, then drops to the
`node` user with `setpriv`. `DATA_DIR` now holds only ephemeral derived files such as the
seeded library text; there is no database file to back up.

## Configuration

All settings come from environment variables (`.env` is loaded automatically when
present). See `.env.example` for the template.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `PUBLIC_ORIGIN` | `RENDER_EXTERNAL_URL` or `http://localhost:PORT` | Canonical origin for cookies and CSRF |
| `DATA_DIR` | `./data` (`/app/data` in the image) | Ephemeral working directory for seeded files |
| `MEMORY_DB` | `true` | Keep content in process memory instead of a database file |
| `SEED_PUBLIC_CONTENT` | `true` | Seed the bundled decks, quizzes, labs, paths, and document |
| `COOKIE_SECURE` | `true` if origin is HTTPS | Secure cookie flag |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-*` from a reverse proxy |

## Security notes

- No accounts, passwords, sessions, or study records are stored on the server.
- Helmet sets a strict Content Security Policy (`script-src 'self'`, no inline scripts or
  styles). All dynamic styling goes through CSP-safe classes and
  `ui.applyDynamicStyles`.
- Pages and APIs are rate-limited; static assets and health checks are excluded.
- Account-only and admin endpoints return `401`/`404`, and the admin API is not mounted
  outside the test harness.
- Run behind HTTPS in production, set `PUBLIC_ORIGIN` to the real origin, and keep
  `TRUST_PROXY=true` when a trusted reverse proxy terminates TLS.

## Project layout

```
server.js               Process entry, graceful shutdown
src/app.js              Express wiring, CSP, route mounts, error handling
src/config.js           Environment configuration
src/db.js               In-memory schema and public seed content
src/content.js          Markdown lesson and path loading
src/lab-content.js      Seeded lab curriculum
src/exam-content.js     Seeded practice exam banks
src/access.js           Visibility rules for public content
src/sm2.js              Simplified SM-2 scheduler
src/routes/*.js         study, quizzes, labs, library, notes, learn
views/                  EJS landing, pricing, legal, app, and error shells
public/brand-*.png      Netlingu wordmark and compact monogram
public/favicon.png      Browser and home-screen icons
public/js/              Vanilla ES-module SPA and local progress adapter
public/styles.css       Base design system and responsive layout
public/theme-apple.css  Apple-inspired theme layer
test/                   node:test suites (API, content, simulators, SM-2)
```

## Limitations

- Progress is per browser. There is no account sync, cloud backup, or cross-device merge.
- No admin authoring, PDF/APKG import, or upload surface in the open edition.
- Library search covers the seeded document only.
- `collection.anki21b` Anki packages are not supported.
- The service keeps content in memory, so every restart re-seeds the bundled curriculum.
