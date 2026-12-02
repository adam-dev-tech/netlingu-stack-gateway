# Netlingu Stack Gateway

A self-hosted, multi-user study platform for CCNA and MTCNA preparation. It combines
spaced-repetition flashcards, practice checkpoints, a progress dashboard, a lab tracker,
a searchable document library, and private notes in one focused study interface.

Everything runs as a single Node.js service with SQLite — no external database, no build
step, and no frontend framework.

## Features

| Area | What it does |
| --- | --- |
| Flashcards | Decks and cards with simplified SM-2 scheduling (Again / Hard / Good / Easy) |
| Review | A due queue across every deck you can access, keyboard-driven, with a session summary |
| Quizzes | Three seeded practice checkpoints (42 questions total), scored attempts, per-question explanations, attempt history |
| Dashboard | Due count, streak, review activity, quiz averages, lab completion, recent notes |
| Labs | Three-pane workspace with a searchable, topic-grouped catalog; instructions, concept, and command-reference tabs; vendor command copying; progress and per-user notes |
| Network simulators | Browser-only Cisco IOS switch/router practice for VLANs, trunks, static routes, OSPF configuration, and interface checks; MikroTik RouterOS practice for bridges, VLAN interfaces, IP addressing/routes, DNS, DHCP, and firewall rules. Unsupported commands are reported; no packets or device connections are made |
| Appearance | Light, dark, and Auto (system) modes across public pages and the signed-in workspace |
| Library | PDF import with page-level text extraction, full-text search (SQLite FTS5), in-app reader, original file download |
| Notes | Private notebook with topic tagging, edit, and delete |
| Admin | File import, auto-drafting, visibility control, content deletion, user roles, import status |

### Content policy

Imported material is set to `admin` visibility by default. This is deliberate: CCNA,
MTCNA, and Anki exports are usually copyrighted. Nothing imported is visible to normal
users until an admin explicitly changes it to `public`. Auto-drafted cards are created as
`draft` inside an `admin`-only deck and never enter a public review queue.

## Requirements

- Node.js **24 or newer** (the app uses the built-in `node:sqlite` module)
- `pdftotext` from `poppler-utils` for PDF imports
- Podman (or Docker) with a Compose provider for the container route

On Debian/Ubuntu:

```sh
sudo apt-get install -y nodejs poppler-utils
```

Verify the SQLite build supports FTS5 before relying on library search:

```sh
node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(':memory:');d.exec(\"create virtual table t using fts5(x)\");console.log('FTS5 ok')"
```

## Local development

```sh
cp .env.example .env
npm ci
npm start
```

Open <http://localhost:3000/app> to start studying immediately. No account is needed:
public lessons, decks, quizzes, labs, projects, scenarios, and the library load from the
server, while personal progress is saved in the browser (see below).

Open <http://localhost:3000/dev-login> and choose **Continue as Local Admin** when you need
admin tools.

Developer sign-in is enabled by default outside production and can be disabled with
`DEV_LOGIN=false`. It always uses `admin@local.test`; `/dev-login` is unavailable in
production. Never enable passwordless sign-in on a public deployment.

## Open access and local progress

The study lab is usable without signing in. Anonymous visitors get a guest identity
(`id: 0`, `role: "user"`, `guest: true`) that can read public content only; progress
writes are rejected server-side.

In the browser, `public/js/local-api.js` stores guest progress in
`localStorage` under `netlingu.progress.v1`: card schedules and review ratings, quiz
attempts and scores, lab status and notes, study notes, lesson/project/scenario
completion, and the dashboard summary. Quiz scoring happens locally against a
content endpoint (`GET /api/quizzes/:id/study`) that is only used to build the local
attempt.

Signing in switches the same interface back to server-side progress. The two stores are
intentionally separate: guest progress stays in that browser and is not merged into an
account.

## Email and password sign-in

Public accounts can register and sign in without Google:

- **Create account** — `/register` creates a user with a scrypt-hashed password. The very
  first account becomes an admin; any email in `ADMIN_EMAILS` is promoted automatically.
- **Sign in** — `/login` verifies the email and password and starts a fresh session.
- Google OAuth remains available on both pages when it is configured.

Passwords are hashed with `crypto.scryptSync` and a per-user random salt. Password inputs
require at least 8 characters. Sign-in failures use a generic message so the form does not
reveal whether an email is registered.

Both forms include a five-character image challenge. Challenges are rasterised on the
server as PNG, stored with a SHA-256 hash of the answer, expire after 10 minutes, and are
consumed by a single submission attempt. The refresh control requests a new challenge
without reloading the page. Answers are case-insensitive and use an alphabet without
ambiguous characters such as `0/O` or `1/I`.

## Apple-style theme

The UI uses an Apple-inspired layer in `public/theme-apple.css`, loaded after
`public/styles.css`, with Light, Dark, and system-following Auto appearances. Its design
read is ENERGY 1, RHYTHM 2, MOTION 1: a restrained palette and low-motion study interface,
with monospace styling reserved for commands and technical labels. Asset links include a
`?v=` query string from `package.json` so a deploy reliably invalidates cached CSS and JS.

Useful scripts:

```sh
npm run dev    # node --watch
npm test       # node --test
```

The test suite creates its own temporary data directory, so it never touches `./data`.

## Deploy on Render

The repo ships a Render blueprint (`render.yaml`) that builds `Containerfile` and keeps
SQLite, uploads, and the library on a persistent disk mounted at `/var/data`.

1. In the Render dashboard, choose **New → Blueprint** and connect
   `adam-dev-tech/netlingu-stack-gateway`.
2. Apply the blueprint. Render creates the service, sets `DATA_DIR=/var/data`, enables
   trusted proxy and secure cookies, and deploys on every push to `main`.
3. After the first deploy, add values for `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID`, and
   `GOOGLE_CLIENT_SECRET` if you want Google sign-in.
4. Set the Google OAuth redirect URI to
   `https://<service-name>.onrender.com/auth/google/callback`.

`PUBLIC_ORIGIN` is optional on Render: the app falls back to `RENDER_EXTERNAL_URL`.
Persistent disks require a paid instance type (the blueprint uses `starter`); the free
plan does not support them, so SQLite data would reset on each deploy.

`.github/workflows/ci.yml` runs `npm test` on every push and pull request.

## Google sign-in

Public sign-in uses Google OAuth 2.0 with state and PKCE. ID tokens are verified with
`google-auth-library`.

1. Create an **OAuth 2.0 Client ID → Web application** in the Google Cloud console.
2. Add this authorized redirect URI:
   `http://localhost:3000/auth/google/callback`
3. Set the credentials:

```sh
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
PUBLIC_ORIGIN=http://localhost:3000
ADMIN_EMAILS=you@example.com
```

`PUBLIC_ORIGIN` must match the origin users actually visit, because it drives the OAuth
redirect URI, cookie scope, and CSRF origin checks. Behind HTTPS, either serve TLS
directly with `COOKIE_SECURE=true` or set `TRUST_PROXY=true` when a trusted reverse proxy
sets `X-Forwarded-Proto`.

If neither Google, email/password registration, nor `DEV_LOGIN` is configured, the
email/password pages still work; Google is optional.

## Admin and imports

Admins get an **Admin** entry in the sidebar. Tabs:

- **Overview** — platform counts and content-policy reminder.
- **Import** — upload `.pdf`, `.apkg`, or structured `.json`; watch job status.
- **Content** — change visibility (`public` / `private` / `admin`), delete content, and
  auto-draft cards from a document.
- **Users** — promote or demote accounts, inspect activity.

### Import formats

**PDF** — pages are extracted with `pdftotext`, stored per page, and indexed in FTS5.
The original file is kept for download.

**Anki `.apkg`** — supports legacy `collection.anki2` / `collection.anki21` databases.
Newer `collection.anki21b` (zstd-compressed) packages are not supported; re-export from
Anki with *Support older Anki versions* enabled.

**Structured JSON** — one bundle can contain decks, quizzes, and labs:

```json
{
  "decks": [
    {
      "name": "Imported Deck",
      "description": "optional",
      "cards": [{ "front": "Question?", "back": "Answer.", "tags": "ospf" }]
    }
  ],
  "quizzes": [
    {
      "title": "Checkpoint",
      "questions": [
        {
          "prompt": "Which one?",
          "choices": ["A", "B", "C", "D"],
          "correctIndex": 0,
          "explanation": "Why A is right."
        }
      ]
    }
  ],
  "labs": [
    {
      "title": "Lab name",
      "topic": "Routing",
      "difficulty": "intermediate",
      "vendor": "both",
      "estimatedMinutes": 30,
      "objectives": ["..."],
      "steps": ["..."],
      "cli": {
        "cisco": [
          { "label": "R1 — routing", "commands": ["configure terminal", "ip route ..."] }
        ],
        "mikrotik": [
          { "label": "R1 — routing", "commands": ["/ip route add ..."] }
        ]
      },
      "verification": {
        "cisco": ["show ip route"],
        "mikrotik": ["/ip route print"]
      }
    }
  ]
}
```

Lab `vendor` accepts `cisco`, `mikrotik`, or `both`. `cli` groups and
`verification` arrays are keyed by vendor; the importer drops empty groups and caps
oversized payloads.

### Auto-draft

Selecting **Auto-draft** on a library document runs a heuristic definition extractor and
creates up to 200 `draft` cards in a new `admin`-only deck for review. It is a starting
point, not a replacement for editorial review — publish or delete the drafts you keep.

## Podman / Docker

```sh
cp .env.example .env
# edit .env: PUBLIC_ORIGIN, GOOGLE_*, ADMIN_EMAILS
podman compose build
podman compose up -d
```

Open <http://localhost:3000>. Check health:

```sh
curl -fsS http://localhost:3000/health
```

Data (SQLite database, uploads, library files) lives in the `nsg-data` named volume
mounted at `/app/data`. The container starts as root only long enough to fix volume
ownership, then drops to the `node` user with `setpriv`. To run the image directly:

```sh
podman build -t netlingu-stack-gateway .
podman run -d --name nsg \
  -p 3000:3000 \
  -v nsg-data:/app/data \
  --env-file .env \
  netlingu-stack-gateway
```

Updating:

```sh
podman compose build
podman compose up -d
```

The volume survives rebuilds.

## Configuration

All settings come from environment variables (`.env` is loaded automatically when
present). See `.env.example` for the full template.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `PUBLIC_ORIGIN` | `http://localhost:PORT` | Canonical origin for OAuth, cookies, CSRF |
| `DATA_DIR` | `./data` (`/app/data` in the image) | SQLite, uploads, library files |
| `SEED_PUBLIC_CONTENT` | `true` | Seed the public starter deck, quizzes, labs, and document |
| `DEV_LOGIN` | `true` outside production, otherwise `false` | Enable the local-only `/dev-login` page |
| `ADMIN_EMAILS` | empty | Comma-separated emails promoted to admin |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | empty | Google OAuth credentials |
| `GOOGLE_REDIRECT_URI` | `${PUBLIC_ORIGIN}/auth/google/callback` | Override the callback |
| `SESSION_DAYS` | `30` | Session lifetime |
| `COOKIE_SECURE` | `true` if origin is HTTPS | Secure cookie flag |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-*` from a reverse proxy |
| `UPLOAD_LIMIT_MB` | `100` | Maximum import upload size |

## Security notes

- Sessions are stored server-side as hashed tokens in an `HttpOnly`, `SameSite=Lax`
  cookie.
- Every mutating request requires a CSRF token, checked against the session and the
  request origin.
- Sign-in and registration require a server-rendered image challenge. Challenge rows are
  single-use, expire after 10 minutes, and store only the answer hash.
- Helmet sets a strict Content Security Policy (`script-src 'self'`, no inline scripts or
  styles). All dynamic styling goes through CSP-safe classes and
  `ui.applyDynamicStyles`.
- Sign-in is rate-limited; API and form failures return 401/403 rather than redirects.
- Access control is enforced in SQL and middleware, not just in the UI.
- Run behind HTTPS in production, set `PUBLIC_ORIGIN` to the real origin, keep
  `DEV_LOGIN=false`, and back up the data volume.

## Project layout

```
server.js               Process entry, graceful shutdown
src/app.js              Express wiring, CSP, route mounts, error handling
src/config.js           Environment configuration
src/db.js               Schema, FTS5 setup, public seed content
src/auth.js             Sessions, CSRF, Google user upsert, guards
src/captcha.js          Image challenge generation and verification
src/access.js           Visibility rules
src/sm2.js              Simplified SM-2 scheduler
src/import.js           PDF / APKG / JSON import, auto-draft
src/routes/*.js         study, quizzes, labs, library, notes, admin, auth
views/                  EJS landing / auth / app / error shells
public/brand-*.png      Netlingu wordmark and compact monogram
public/favicon.png      Browser and home-screen icons
public/js/              Vanilla ES-module SPA (api, ui, router, views) plus captcha refresh
public/styles.css       Base design system and responsive layout
public/theme-apple.css  Apple-inspired light theme layer
test/                   node:test suites (auth + SM-2 + end-to-end API)
```

## Limitations

- `collection.anki21b` Anki packages are not supported.
- PDF extraction depends on a text layer; scanned PDFs need OCR first.
- Auto-draft uses pattern heuristics; expect to edit its output.
- SQLite runs in WAL mode on a single node. That is sufficient for a study group, but it
  is not a horizontally scaled deployment.
- No email notifications or password reset flow yet. Email/password registration and
  Google OAuth are the current sign-in paths.
