<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project rules (OpenProjectPlan)

Read `docs/architecture.md` first. In short:

- All database writes and permission checks go through `src/server/domain/*`. Server Actions (`src/server/actions`) and MCP tools (`src/server/mcp/`) are thin wrappers that build an `Actor` and call the domain layer. Don't query the database from pages or actions for anything permission-sensitive.
- Permission rules live only in `src/server/domain/permissions.ts`. AI agents (`actor.via === "mcp"`) may read, comment, propose, and add files that wait for review; never edit plans, review, or publish files.
- Plans are Markdown sections with stable ids. Diff, merge, and patch logic lives in `src/lib/sections.ts` and is unit tested.
- Files (`docs/files.md`): only `src/server/domain/files.ts` touches storage, through `src/server/storage`. Link to `/files/<id>`, never to a storage URL. Accepted types live in `src/lib/files.ts`; don't add HTML, SVG, or macro-enabled formats. Tests use `createMemoryStorage()` as `ctx.storage`.
- MCP (`docs/mcp.md`): tools in `src/server/mcp/tools/*`, prompts in `prompts.ts`. Anything an agent adds must stay labeled (`origin = 'agent'`) and wait for review. Wrap community-written text returned to agents with `untrusted()`.
- Cache Components is on: put request-time work (session, database, `params`) inside `<Suspense>`. `getSession()` already calls `connection()`.
- UI follows `docs/brand.md`: color tokens from `src/app/globals.css` (no raw hex), Overpass, street-sign components in `src/components/brand.tsx`, and phone-first layouts (44px touch targets, nothing wider than the screen). For links styled as buttons, use `buttonClass()` so extra classes merge correctly.
- Languages: pages live under `src/app/[lang]` (en, es) and `src/proxy.ts` picks the language, so links stay unprefixed (`/p/maple`). Write interface text in English through the translator (`await getT()` in Server Components, `useT()` in client components, `done("…")` for Server Action messages, `DomainError` messages), never as bare JSX text, then add the Spanish to `src/lib/i18n/messages/es.ts` (`npm run i18n:check` lists gaps; `npm test` fails on them). Use `tn()` for plurals and keep `{placeholders}` and `<b>` tags identical. Use the translator's `date`/`dateTime`/`cents` for formatting.
- Plans and roadmap text are translated by an AI agent (`domain/translations.ts`). Any domain change to a project's title, summary, contact prompt, plan, milestones, tasks, or policy items must call `requestTranslationHook(ctx, projectId)`. Read translated text through `getProjectLocalizer(slug)` (pages) or `getLocalizer` (MCP).
- AI-agent access is per project (`agentAccess`: contribute, read, none). It's enforced in `permissions.ts` for MCP actors and for AI crawlers detected in `src/server/ai-agents.ts`; list queries use `agentVisible(ctx)`. Contacts are never available through MCP. Contact details visitors add to a pledge or their support go through `saveContactDetails()` in `domain/contacts.ts` (one card per person per project).
- Organizations own projects (`projects.organizationId`); their owners and admins manage those projects and members see private ones. Access is computed from memberships, never copied into `project_members`.
- Categories, stages, neighborhoods, and detail fields are rows in `taxonomy_terms`, not enums. Resolve a project's values with `getTaxonomy()` + `resolveTerm()`, and add new ones only through `ensureTerm()`.
- Record notable changes (settings, roles, reviews, exports, deletions) with `audit(ctx, …)` in the domain function that makes them; the activity log and exports read `audit_events`.
- Embeds: the card (`/embed/p/<slug>`), `/embed.js`, oEmbed, and `/api/public/projects/<slug>` are Route Handlers outside `[lang]` and the proxy, so they can set per-project security headers. They read data only through `getEmbedData()` with `anonymousCtx()` (never a session), so they show exactly what a signed-out visitor sees. The card is hand-built HTML in `src/server/embed/render.ts`: escape every value with `escapeHtml`, keep its text in the translator like any page, and keep the CSP strict (only the nonce'd resize script runs). `projects.embedEnabled` and `embedDomains` gate the card, oEmbed, and the JSON summary; `frameAncestors()` in `src/lib/embed.ts` turns the domains into the header. Treat the JSON summary's fields as a public contract: add fields, don't rename or remove them.
- Schema change: edit `src/server/db/schema.ts`, then `npm run db:generate`. Auth plugin change: `npm run auth:generate`, then `npm run db:generate`.
- Before finishing: `npm run typecheck && npm run lint && npm test`, and `npm run test:e2e` for UI or auth changes.
