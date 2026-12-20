@AGENTS.md

# Dugsiye: multi-school management system

Somali/English school management for many Schools, each with Branches. Next.js 16 + Prisma 7 + PostgreSQL 17 + Better Auth.

## Read first

- [CONTEXT.md](CONTEXT.md): the domain glossary. Use its terms, with its meanings, in code, UI copy, and docs.
- [docs/](docs/): architecture decisions (ADR 0001–0010). Don't contradict an accepted ADR; write a new one that supersedes it.
- [docs/build-plan.md](docs/build-plan.md): the build plan, current status, and next step.

## Rules that are easy to break

- School data is reached **only** through `forSchool(schoolId, async (db) => …)` in `server/database/school.ts`. Never import `server/platform/db.ts` from a domain module.
- Every new school-owned table needs: `school_id uuid NOT NULL DEFAULT app_current_school()`, `@@unique([schoolId, id])`, composite `(school_id, x_id)` foreign keys to other school-owned tables, `ENABLE` and `FORCE ROW LEVEL SECURITY`, a `school_isolation` policy, and a `GRANT` to `dugsiye_app`, all written as SQL in the migration. `tests/integration/school-isolation.test.ts` fails if any are missing.
- Inside one `forSchool(…, async (db) => …)` call, run queries one after another, never with `Promise.all`. The callback is one transaction on one connection, and parallel queries on it stall. Parallel `forSchool` calls are fine: each gets its own connection. Prisma's `relationJoins` preview feature is on so that nested `include`s are one query, not parallel ones. Don't turn it off. Vitest fails any test file that triggers pg's "already executing a query" warning.
- Every query that reads or changes students goes through `visibleStudents(ctx)` or `lockStudent()` (`modules/students/common.ts`), so Branch scope and teacher limits always apply.
- Anything that changes what a student owes calls `lockStudent()` first and then reads balances from `modules/finance/balances.ts`. Never store or total a balance yourself. Finance tables are add-only for the app's database roles.
- Long forms submit with `useSubmit` (`app/school/[schoolId]/students/fields.tsx`), not `<form action>`: React clears a form after its action, even when the action returns an error.
- Don't use the `btree_gist` extension: Windows Smart App Control blocks its unsigned library. For "no overlap per X" exclusion constraints, use the built-in `uuidrange(x_id, x_id, '[]') WITH &&` (migration `20261219000200`). The `20261130000000` migration still creates the extension, so building a brand-new database on such a machine needs that one line handled first.
- Money is whole USD cents in `Int` columns ending in `Cents` (ADR 0003). Scores are stored ×100 the same way.
- Posted money and published grades are never edited in place: use reversals, adjustments, and corrections (CONTEXT.md).
- Pages that show school data are not cached (`use cache`), because School status and RLS must be checked on every request.
- Prisma blocks `migrate reset` and `db push --accept-data-loss` for agents. Ask the user before any destructive database command.

## Commands

- `npm test`: Vitest. Applies migrations to `dugsiye_test` first. Faster as two shards at once (`npx vitest run --shard=1/2` and `--shard=2/2`). Don't run it alongside `test:e2e`: the production build slows the machine enough to time out test setup.
- `npm run test:e2e`: Playwright in Chromium against a production build on port 3100, using the TEST database. Codes go to `.e2e/codes.jsonl` (`CODE_SENDER=file`). Takes about a minute (it builds first).
- `npm run typecheck`
- `npm run db:migrate`: `prisma migrate dev` against `dugsiye_dev`.
- `npx next typegen`: regenerates the route types (`LayoutProps` and others) when tsc complains.
- `npm run db:seed`: the demo School and invitations. Sign-in codes print in the dev server's terminal.
- Background servers: start them with `exec node node_modules/next/dist/bin/next dev|start`, not `npx next`. Stopping an `npx` task leaves Next.js running and orphaned. Check ports 3000 and 3001 are free afterwards. In production mode (`next start`), the console code sender refuses to run, so use the dev server to test sign-in.

## Testing lessons

- Don't check for an error message by searching page HTML for its text. Client components receive whole message objects as props, so every message is in every page's HTML. Assert the rendered element instead (`getByRole("alert")` in Playwright).
- Forms posted without JavaScript run their action and save, but `useActionState` errors aren't rendered in the response. The dev server also never closes those responses. Test form behaviour with Playwright, not raw POSTs.

## Working with the user

The user usually answers only the main A/B/C choice and skips follow-up questions. Ask each decision as its own structured question.
