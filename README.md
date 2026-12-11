# OpenProjectPlan

A web app where neighbors draft, improve, and rally support for community
infrastructure and business plans. It works like GitHub, but for civic plans
instead of code:

- **Projects**: public or private plans, each with a guided template (need, solution, site, budget, policy, timeline, team, how to help).
- **Versioned plans**: every save is a version. Nothing is lost, and every change is visible.
- **Proposals**: anyone with an account can propose an amendment. Owners see tracked changes, then merge it, edit and merge it, or decline it with a note.
- **Support**: anyone, even without an account, can upvote, comment, and pledge money, time, or in-kind help. Pledges are promises; no money moves yet.
- **Roadmap and policy tracker**: milestones, tasks, and the laws, permits, and decisions a project depends on.
- **Documents and images**: renderings, photos, budgets, letters, and studies, in private object storage (Cloudflare R2 or any S3-compatible service). Photos lose their EXIF/location data, PDFs and Word files are searchable, and neighbors' uploads wait for a maintainer. Images lead the project's overview page.
- **MCP server**: people connect their AI assistant (Claude, ChatGPT, Cursor, Claude Code, etc.) to read projects and files, pull numbers for reports and dashboards, write funding requests, and file proposals and documents. Agents never change a plan or share a file directly, and everything they write is labeled as AI-made.
- **AI-agent controls per project**: owners choose "read and suggest", "read only", or "no AI agents". "No AI agents" hides the project from the MCP connector and turns away AI crawlers that identify themselves (pages also send `noai` and robots.txt lists them).
- **English and Spanish**: the whole interface is translated, and an AI agent keeps a Spanish (or English) copy of each plan after every change, cached per section so only what changed is re-translated. Translations are labeled, with a link to the original.
- **Get involved**: visitors share their name, email or phone, and how they'd like to help with a project's organizers. Visitors without an account can also leave a name, email, or phone number when they pledge or support a project. Only the team sees it (never AI agents), in a contacts inbox that shows each person's pledges and support, with status, notes, and CSV download.
- **Accounts**: profile, language, email and password, devices you're signed in on, connected AI apps (disconnect any time), a download of your data, and closing the account.
- **Organizations**: neighborhood associations, nonprofits, businesses, and city teams run projects together, with owner/admin/member roles, invitation links, default policies for new projects (visibility, AI-agent access), and their own lists.
- **Codified project details**: categories, stages, neighborhoods, and extra detail fields (like council district or parcel number) are lists people can add to while creating or editing a project (owners can move a project to another neighborhood from its page). New names work right away on that project and join everyone's list once a site admin (or the organization's admins, for its own lists) approves them.
- **Enterprise basics**: an activity log for every project and organization (CSV download), full JSON exports, project transfers, and a site admin console (`/admin`) for shared lists, organizations, people, site-wide activity, and translations.
- **Share and embed**: every public project has a share page with its link and copy-paste code that puts a live project card on another website, like a neighborhood association's site, a news story, or a city page. The card shows the stage, support, and progress in English or Spanish, sizes itself to fit, and links back. Owners can limit it to certain websites or turn it off, and see which sites show it. Editors that support oEmbed (like WordPress) turn a pasted project link into the card, and there's a public JSON summary for sites that build their own display.

> Branding, region, neighborhoods, and welcome greetings are configured in one place: `src/lib/site.ts`.

## Prerequisites

- **Node.js 22.19 or newer** (Node 24 LTS recommended)
- **npm**
- **Google Chrome** (optional — only needed to run Playwright E2E tests via `npm run test:e2e`; override the binary path with `CHROME_PATH`)

## Run it locally

```bash
git clone https://github.com/JonathanCokely/OpenProjectPlan.git
cd OpenProjectPlan
npm install
cp .env.example .env.local   # optional locally
npm run dev                  # http://localhost:3000
```

No database or external storage setup is required for local development. When `DATABASE_URL` is unset, the app uses an embedded Postgres database (PGlite) stored in `.data/pglite` and applies pending migrations automatically on startup. Uploaded files are stored locally in `.data/uploads`.

If `.env.local` sets `DATABASE_URL` (for example, Neon's snippet copied from Vercel), then `npm run dev`, `npm run db:migrate`, `npm run seed`, and the end-to-end tests all use that database instead. Point it at a Neon development branch, not the production database.

### Sample data

To load a sample project with documents and images (including two waiting for review), stop the dev server first so PGlite is not locked, then run:

```bash
npm run seed
```

Sign in with either sample account using password `sample-password-123`:

- `organizer@example.com` (project owner, and owner of the sample organization)
- `neighbor@example.com` (community contributor, and a member of the organization)

To try the site admin console at `/admin`, add `SITE_ADMIN_EMAILS=organizer@example.com` to `.env.local`. With `ANTHROPIC_API_KEY` set, the seed also translates the sample projects into Spanish.

Re-running `npm run seed` is safe and adds sample files if they are missing.

Because that password is published here, `npm run seed` only seeds the embedded database or a Postgres on your own machine, and refuses hosted ones such as Neon. A live site doesn't need sample data. (For a throwaway Neon branch, `SEED_ALLOW_REMOTE=true npm run seed` overrides this.)

## Environment variables

All environment variables are optional in local development. See `.env.example` for defaults and comments.

| Variable | Required in prod | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string (use the **pooled** URL on Neon; connecting Neon through Vercel sets it). Unset uses embedded PGlite at `.data/pglite`. |
| `PGLITE_DIR` | No | Custom directory for embedded PGlite (default: `.data/pglite`). |
| `MIGRATE_ON_BUILD` | No | `npm run build` applies pending migrations on Vercel production builds only. `true` also migrates other builds (for example previews with their own Neon branch); `false` never migrates during a build. |
| `AUTO_MIGRATE` | No | Set `true` to run pending migrations on startup when using `DATABASE_URL`. Not needed on Vercel, where production builds migrate first. |
| `BETTER_AUTH_SECRET` | Yes | Auth signing secret. Generate with `npx auth secret`. |
| `BETTER_AUTH_URL` | Recommended | Public URL of the app, scheme and host only (e.g. `https://openprojectplan.org`). Used for auth, links, and as the MCP OAuth resource ID. On Vercel, unset means the production domain (previews use their own address). Not Neon Auth's URL: the `NEON_AUTH_*` variables the Neon integration adds are for Neon's hosted auth, which this app doesn't use. A value with a path or a Neon host is ignored, with an error in the logs. |
| `R2_ACCOUNT_ID` | For uploads | Cloudflare account ID shortcut for R2 (or set `S3_ENDPOINT` directly for any S3-compatible service). |
| `S3_ENDPOINT` | For non-R2 S3 | Full S3-compatible endpoint URL (e.g. Backblaze B2, AWS S3, MinIO). |
| `S3_BUCKET` | For uploads | Private bucket name (e.g. `openprojectplan-files`). |
| `S3_ACCESS_KEY_ID` | For uploads | Storage API access key ID. |
| `S3_SECRET_ACCESS_KEY` | For uploads | Storage API secret access key. |
| `S3_REGION` | No | Storage region (default: `auto`, which works for Cloudflare R2). |
| `S3_FORCE_PATH_STYLE` | No | Path-style URLs (`true` by default). Set `false` for virtual-hosted bucket URLs. |
| `STORAGE_DRIVER` | No | `s3`, `local`, or `none`. Auto-detected from `S3_BUCKET` (defaults to `local` in dev, `none` in prod). |
| `LOCAL_STORAGE_DIR` | No | Local upload folder when using `local` storage (default: `.data/uploads`). |
| `UPLOAD_MAX_MB` | No | Max single file size in MB (default: `25`). |
| `PROJECT_STORAGE_QUOTA_MB` | No | Max total storage per project in MB (default: `500`). |
| `CRON_SECRET` | Recommended | Bearer token for the daily jobs in `vercel.json`: `/api/cron/cleanup-uploads` (unfinished uploads) and `/api/cron/translations` (finishes translations cut short). Generate with `openssl rand -hex 32`. |
| `SITE_ADMIN_EMAILS` | Recommended | Comma-separated sign-in emails of site admins, who get `/admin` and approve new categories, stages, neighborhoods, and detail fields. |
| `ANTHROPIC_API_KEY` | For translation | Turns on the AI translation of plans (English ⇄ Spanish). Without it, plans are shown as written. |
| `TRANSLATION_MODEL` | No | Claude model for translation (default: `claude-sonnet-5-5`). |
| `TRANSLATION_EFFORT` | No | Effort for translation: `low` (default), `medium`, or `high`. |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Next.js development server on `http://localhost:3000` |
| `npm run build` / `npm start` | Create and serve a production build. On Vercel production builds, `build` first applies pending database migrations |
| `npm test` | Run Vitest unit and integration tests (uses in-memory PGlite and in-memory storage) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run Playwright browser tests for the core flow, uploads/review, MCP OAuth flow, and phone layout (uses local Chrome; set `E2E_BASE_URL` to target a running server) |
| `npm run typecheck` | Run Next.js typegen and TypeScript typechecking |
| `npm run lint` | Run ESLint |
| `npm run db:generate` | Generate a Drizzle migration after editing `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply SQL migrations in `drizzle/` to the app's database: `DATABASE_URL` from the shell, `.env.local`, or `.env`, otherwise the embedded one. Prints which database first |
| `npm run db:studio` | Open Drizzle Studio to browse the database |
| `npm run auth:generate` | Regenerate Better Auth schema (`src/server/db/auth-schema.ts`) after changing auth plugins |
| `npm run seed` | Load the sample project, organization, accounts, and files (local databases only) |
| `npm run i18n:check` | List interface text that has no Spanish translation yet (`-- --unused` also lists leftovers) |

## How it's built

One TypeScript app with three front doors (public pages, the signed-in app, and
the MCP endpoint) that all call one shared domain layer. That layer is the only
code that touches the database, so permissions and validation are identical
whether a person clicks a button or an AI agent calls a tool.

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Cache Components) on Vercel |
| Database | Neon Postgres in production; embedded PGlite locally and in tests |
| Data access | Drizzle ORM 0.45 with SQL migrations in `drizzle/` |
| Auth | Better Auth: email + password, guest sessions, OAuth 2.1 server for MCP clients |
| MCP | MCP TypeScript SDK v2 (2026-07-28 spec, stateless) at `/api/mcp` |
| Files | Cloudflare R2 / S3 API (private bucket, signed links), local disk in development; `sharp`, `unpdf`, `mammoth` |
| Editor | Tiptap with Markdown in and out; plans are stored as Markdown sections |
| UI | Tailwind CSS 4, shadcn-style components, Overpass font |
| Validation | Zod 4, shared by forms, Server Actions, and MCP tools |
| Tests | Vitest (unit + integration) and Playwright (end-to-end) |

```
src/
  app/[lang]/          pages and layouts, once per language (en, es); src/proxy.ts picks the language
  app/                 route handlers (/api/auth, /api/mcp, /api/cron, /api/export, /api/storage, /files), robots.txt
  app/embed/, embed.js the embeddable project card, its click-through links, and the loader script
  app/api/oembed/      oEmbed for project links; app/api/public/ holds the public JSON summary
  components/          UI (plan editor, diff view, forms, badges, brand components)
  lib/                 shared helpers; lib/sections.ts holds diff, merge, and patch logic; lib/site.ts holds site config
  lib/i18n/            interface languages: locales, the translator, and the Spanish catalog (messages/es.ts)
  lib/embed.ts         embed options, allowed-website rules, and the copy-paste code
  server/
    domain/            the shared domain layer: projects, plan, proposals, support, roadmap, files, metrics,
                       organizations, lists (taxonomy), contacts, translations, accounts, exports, audit log
    translation/       the AI translator for plans (Claude Messages API with structured output)
    embed/             the embedded card's HTML and styles (no React) and its security headers
    actions/           Server Actions: thin wrappers around the domain layer
    mcp/               MCP tools, prompts, and resources: thin wrappers around the domain layer
    storage/           private object storage (S3/R2, local disk, in-memory for tests)
    files/             upload validation: file type detection, EXIF stripping, previews, text extraction
    db/                Drizzle schema and connection
    auth.ts            Better Auth configuration
scripts/               database seeding and sample file generation
drizzle/               SQL migrations
tests/                 Vitest unit and integration tests
e2e/                   Playwright end-to-end tests
```

## Connect an AI assistant (MCP)

The MCP server lives at `<your URL>/api/mcp`. Clients sign in with OAuth 2.1 using
the app's own sign-in and consent pages, receiving an access token bound to that URL.

- **Claude Code (local)**:
  ```bash
  claude mcp add --transport http openprojectplan http://localhost:3000/api/mcp
  ```
- **Claude, ChatGPT, and other hosted apps**: require a public HTTPS URL. Deploy first, then add `https://<your-domain>/api/mcp` as a custom connector.
- **MCP Inspector (manual testing)**: `npx @modelcontextprotocol/inspector`

Visit `/connect-ai` in the running app for the full list of available tools, ready-made prompts, and safety guarantees.

## Embed a project on another website

Every public project has a **Share** page (`/p/<slug>/share`, or the Share button on the project) with its link and the code to show it on another site. Pick the style (full card or compact), the language, and the parts to show; the preview is the real card.

The recommended code is a tag plus a small script that turns it into the card and keeps it sized to fit:

```html
<openprojectplan-project project="maple-street-pocket-park" lang="es" layout="compact">
  <a href="https://<your-domain>/p/maple-street-pocket-park">Maple Street Pocket Park on OpenProjectPlan</a>
</openprojectplan-project>
<script src="https://<your-domain>/embed.js" async></script>
```

Attributes: `project` (a slug or a project link), `lang` (`en` or `es`; without it, the card follows the visitor's browser), `layout` (`card` or `compact`), and `hide` (comma-separated: `image`, `summary`, `stats`, `roadmap`, `actions`). The link inside the tag is what shows if the script can't run. Sites that don't allow scripts can paste the plain `<iframe>` code from the share page instead.

- **The card** lives at `/embed/p/<slug>` (the same options as query parameters). It's plain HTML with no cookies or trackers, shows only what anyone can already see, and opens the project in a new tab.
- **oEmbed**: project pages advertise `/api/oembed?url=<project link>`, so editors that support oEmbed show the card when someone pastes a project link.
- **JSON**: `/api/public/projects/<slug>` returns the same public summary (title, stage, support, roadmap progress, and the embed code) for sites that build their own display. Add `?lang=es` (or send `Accept-Language`) for Spanish.
- **Owner controls**, in Settings → Sharing and embeds: turn embedding off, or list the websites allowed to show the card (`example.org`, or `*.example.org` for its subdomains). Browsers enforce the list through the card's `Content-Security-Policy: frame-ancestors` header, and browsers on other sites can't read the JSON summary. The same page counts views and clicks by website for the last 30 days, recording only the website's name.

Private projects and projects with embedding turned off never appear in a card, oEmbed, or the JSON summary, and projects closed to AI agents are hidden from AI crawlers there too.

## Deploy (Vercel + Neon + Cloudflare R2)

1. **Database (Neon)**: Connect a Neon database to the project in Vercel (Storage), which sets `DATABASE_URL` for you, or create one at neon.tech and copy the **pooled** connection string.
2. **Auth secret**: Generate a secret with `npx auth secret`.
3. **File storage (Cloudflare R2)**:
   - Create a private R2 bucket (e.g. `openprojectplan-files`) with public access disabled.
   - Add a bucket CORS policy allowing `PUT`, `GET`, and `HEAD` from your production domain (and `http://localhost:3000` if testing locally) with allowed headers `content-type`, `content-disposition`, `cache-control` and exposed header `ETag`.
   - Create an Account API token with **Object Read & Write** scoped to the bucket and copy the Access Key ID and Secret Access Key.
4. **Configure Vercel**: Import `https://github.com/JonathanCokely/OpenProjectPlan.git` in Vercel and set:
   - `DATABASE_URL` (already there if you connected Neon through Vercel)
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL` (your production URL with no path, e.g. `https://openprojectplan.org`; not the Neon Auth URL)
   - `R2_ACCOUNT_ID`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
   - `CRON_SECRET` (`openssl rand -hex 32`)
   - `SITE_ADMIN_EMAILS` (your own sign-in email, at least)
   - `ANTHROPIC_API_KEY` (optional, for Spanish/English translations of plans)
5. **Deploy**: Every production build applies pending migrations in `drizzle/` before the new code goes live (`scripts/migrate.ts`, through `npm run build`). A new database gets its tables on the first deploy, and later schema changes ship with the commit that adds them. If a migration fails, the build stops and Vercel keeps serving the last successful deployment. Vercel's free Hobby plan is for non-commercial use; move to Pro once running commercially.

Preview deployments skip migrations, because they share the production database unless Neon gives each preview its own branch. If you turn that on, set `MIGRATE_ON_BUILD=true` for the Preview environment (along with `BETTER_AUTH_SECRET`, which previews also need). To migrate by hand, run `DATABASE_URL="<neon url>" npm run db:migrate`.

## Languages

The interface is written in English in the code and looked up in a catalog for Spanish ("gettext style"): `t("Browse projects")` on the server (`await getT()`) or in client components (`useT()`). Placeholders use braces, `t("Join {name}", { name })`; `tn(count, one, other)` picks a plural; `rich("Use <b>Edit plan</b>", { b })` renders tags. Add new text in English, then run `npm run i18n:check` and add its Spanish to `src/lib/i18n/messages/es.ts`; `npm test` fails while any string is missing a translation.

Addresses don't change with the language: `src/proxy.ts` serves `/p/maple` in the visitor's language from a cookie (or the browser's language on a first visit). `?lang=es` switches languages, and `/es/p/maple` is a shareable Spanish link.

Plans themselves are translated by an AI agent (`src/server/domain/translations.ts`) right after each change, in the background. Each piece of text is cached with a hash of its source, so an edit only re-translates what changed, and readers see the original for anything not translated yet. Owners can turn this off per project (for plans that shouldn't be sent to an AI service).

## What's next

Milestone 1 covered the core loop; files and the expanded MCP connector came next, then languages, organizations, the enterprise basics, and embeds. Planned:

1. **Diagrams**: Excalidraw sketches and Mermaid flowcharts inside plan sections, and images from the project's files placed inside plan sections.
2. **Charts in the app**: the metrics behind the MCP dashboard tools, drawn on the project page and the dashboard.
3. **Map discovery**: PostGIS + MapLibre, "projects near me", and neighborhood pages.
4. **Single sign-on**: SAML/OIDC for city departments and larger organizations.
5. **Notifications**: email via Resend for new proposals, files to review, reviews, comments, invitations, and new contacts.
6. **Trust and safety**: bot checks (Cloudflare Turnstile), virus scanning for uploads, and moderation tools for guest posts.
7. **Sharing**: generated social images, printable/PDF plan export, and an MCP Apps card so the overview renders inside AI chats.
8. **Payments, later**: donation/rewards pledges through Stripe Connect. Investment-style raises must go through an SEC/FINRA-registered funding portal, so link out to one instead.
