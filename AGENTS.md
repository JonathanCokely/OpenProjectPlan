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
- Schema change: edit `src/server/db/schema.ts`, then `npm run db:generate`. Auth plugin change: `npm run auth:generate`, then `npm run db:generate`.
- Before finishing: `npm run typecheck && npm run lint && npm test`, and `npm run test:e2e` for UI or auth changes.
