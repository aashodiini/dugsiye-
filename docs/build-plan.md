# Build plan

Release 1 is built as one vertical slice at a time. Each step ends with passing tests. The domain rules are in [CONTEXT.md](../CONTEXT.md) and the decisions are in the ADRs in this folder.

## Status (2026-10-31)

### Done

- Domain interview completed: CONTEXT.md and ADRs 0001–0010.
- Next.js 16.4 scaffold (TypeScript, Tailwind 4, App Router, Cache Components on), git initialised, nothing committed yet.
- Packages: Prisma 7.10 (`@prisma/adapter-pg`), Better Auth 1.7, Zod 4, Vitest 5.
- PostgreSQL 17.11 installed locally and running as the Windows service `postgresql-x64-17`.
- **Step 1 (foundation) is done.** The roles and the `dugsiye_dev` and `dugsiye_test` databases exist on port 5432, the foundation migration is applied to both, and all 10 isolation tests pass.
  - `prisma/schema.prisma`: User, PlatformAdministrator, School, Branch, SchoolMembership, MembershipBranch.
  - `prisma/migrations/20261031000000_foundation`: tables, `app_current_school()`, RLS policies, grants.
  - `server/database/school.ts` (`forSchool`) and `server/platform/db.ts` (`platformDb`).
  - `tests/integration/school-isolation.test.ts`.
  - `.env` with generated role passwords (git-ignored). `scripts/db/setup-local.ps1` (git-ignored) is the one-time setup that created the roles. On a new machine, generate new passwords and rerun [scripts/db/setup.sql](../scripts/db/setup.sql).

- **Step 2a (sign-in core) is done**, with 33 tests passing:
  - Better Auth tables, plus `invitation` (RLS-protected) and `code_send_log`. Migrations `20261125000000_sign_in` and `20261125000100_invitation_rls`.
  - `server/auth/auth.ts`: phone code, email code, and two-factor plugins; invitation-only user creation; invitations accepted on every new session.
  - `server/auth/codes.ts`: codes go only to known contacts, at most 5 per destination per hour.
  - `server/auth/senders.ts`: the `CodeSender` interface. The SMS provider was deferred by the user on 2026-11-25; dev uses `console`, tests use `memory`.
  - `server/platform/invitations.ts`: `createInvitation`, `acceptPendingInvitations`.
  - Route `app/api/auth/[...all]/route.ts`.

- **Step 2b (language and sign-in screens) is done**, with 37 tests passing, a clean production build, and an HTTP smoke test (seeded invite → code → session → home page in Somali, then in English):
  - `i18n/`: `so` and `en` message catalogues (a test keeps their keys and placeholders identical), `format()`, and the `dugsiye_locale` cookie.
  - `server/i18n/locale.ts` (`getLocale`, `getMessages`) and `server/auth/session.ts` (`getCurrentIdentity`, `requireIdentity`).
  - `app/sign-in/`: phone or email, then code. `app/page.tsx`: your Schools and roles, language switcher, sign-out. `app/actions/locale.ts`: `setLanguage`, `syncLocaleCookie`.
  - `<html lang>` is set by an inline script from the cookie, so the shell stays static under Cache Components.
  - `npm run db:seed`: the demo School "Dugsiga Horseed" (Hodan and Wadajir Branches) with invitations for +252610000001 (School administrator), +252610000002 (teacher), and +252610000003 (accountant).
  - Next.js upgraded from 16.4.3 to 16.4.6 for seven published advisories. The remaining `npm audit` items are in Prisma's CLI config loader (`effect`), and npm's only suggested fix is a downgrade to Prisma 6, so they're left as they are.
- **Somali translations need review by a native speaker** before launch.

- **Step 2c (Platform Super Administrators) is done**, with 43 tests passing and an HTTP smoke test against the production build:
  - `npm run platform:admin -- --email … --name "…"` creates an administrator with a generated password, shown once.
  - `/platform/sign-in` (email and password, then the authenticator code), `/platform/two-factor` (setup key, an otpauth link, 10 backup codes), and `/platform`, guarded by `requirePlatformAdmin()`.
  - Gap closed: code-based sign-in bypasses Better Auth's two-factor, so platform admins never get codes and code sessions are refused for them.
  - Not done yet: a QR code on the setup screen. Today it shows the setup key and an otpauth link.

- **Step 3a (School registry services) is done**, with 52 tests passing:
  - `platform_audit_log`: append-only. The platform role can only INSERT and SELECT it, and a trigger rejects UPDATE and DELETE. Sensitive actions only, per the user's choice on 2026-11-29 (CONTEXT.md: Platform audit log).
  - `server/platform/schools.ts`: `createSchool` (School, first Branch, and the first admin's invitation in one transaction), `changeSchoolStatus` (suspend and archive need a reason; archive only from SUSPENDED), `listSchools`, `getSchoolDetail`.
  - `server/tenant/school-access.ts`: `checkSchoolAccess`, re-read on every request.
  - Invitations: `revokeInvitation`, `ALREADY_INVITED`, and at most 100 invitations per School per day. All are audited.
  - Administrator sign-ins are audited once they're complete, never at the password step alone.

- **Step 3b (platform screens) is done.** An HTTP smoke test ran against the production build, including form posts without JavaScript:
  - `/platform`: the School list. `/platform/schools/new`: create a School, its first Branch, and its first administrator. `/platform/schools/[schoolId]`: Branches, administrators, pending invitations (revoke), status actions with a reason, and history.
  - `app/platform/actions.ts`: every action re-checks `requirePlatformAdmin()`.
  - The dev database still holds the smoke-test administrator `smoke-admin@dugsiye.invalid` and the suspended School `Dugsiga Smoke`. The audit log is append-only, so their history stays.

### Next action

Step 4, academic structure. Decided with the user on 2026-11-29 (CONTEXT.md): each School names its own class levels; sections are lettered A, B, C…; subjects are School-wide, and each class level has its own subject list; each School sets its own year and term dates. Build order:
1. ~~The School-side shell~~ **done**: `modules/authorization/permissions.ts` (the role → permission map), `server/tenant/school-context.ts` (`authorizeSchool`, `requireSchool`, `inBranchScope`), the `/school/[schoolId]` layout and overview, and home-page links. 60 tests; HTTP smoke test as the seeded teacher.
2. ~~Academic years and terms~~ **done**: tables with exclusion constraints and a term-inside-year trigger (migration `20261130000000_academic_years`); `modules/academics/years.ts`; `server/database/errors.ts` (SQLSTATE from Prisma errors); the `/school/[schoolId]/academic-years` page. 71 Vitest tests, plus the first Playwright test (`npm run test:e2e`) covering sign-in through to the date-rule messages in a real browser.
3. ~~Class levels, subjects, and class level subjects~~ **done**: migration `20261130000100_class_levels_subjects`; `modules/academics/structure.ts` (levels in order, swapped with a neighbour to reorder; subject codes; replace-the-set per level); `modules/academics/common.ts` (shared errors and permission check); the `/school/[schoolId]/structure` page. 79 Vitest tests and 2 Playwright tests.
4. ~~Sections per Branch and year~~ **done**: migration `20261130000200_sections`; `modules/academics/sections.ts` (first free letter, retried on a simultaneous clash; Branch-scoped listing); the `/school/[schoolId]/sections` page with a year picker. 86 Vitest tests and 4 Playwright tests.
5. Staff: **5a done**. Migration `20261205000000_staff_profile`; `modules/staff/staff.ts` (list, invite, revoke, suspend and reactivate with no self-suspension and no suspending the last admin, the admin rows locked against races, employee numbers); `server/platform/staff-directory.ts`; the `/school/[schoolId]/staff` page. 97 Vitest tests and 5 Playwright tests. **5b done:** migration `20261205000100_teacher_assignments` (composite foreign keys to the membership's role, the section's class level, and the level's subject list); `modules/academics/assignments.ts`; the `/school/[schoolId]/teaching` page (administrators assign; teachers see My classes). 106 Vitest tests and 6 Playwright tests.
6. ~~The School calendar~~ **done**: migration `20261219000000_school_calendar` (`school_week`, `closure`); `modules/academics/calendar.ts` (`openDays()` is what step 7 uses for expected lessons); the `/school/[schoolId]/calendar` page. 114 Vitest tests and 7 Playwright tests.

**Step 4 is complete.** Next is step 5, students: registration with Somali name parts, admission numbers, guardians, enrollment, and Branch transfer. Decided with the user on 2026-12-19 (CONTEXT.md): admission numbers are suggested automatically and can be changed; registration requires gender, date of birth, and a guardian; only School Administrators transfer students between Branches. **Step 5 is complete:** migration `20261219000100_students` (`student`, `admission_counter`, `guardian`, `guardian_student`, `enrollment`); `modules/students/` (`students.ts`, `guardians.ts`, `enrollment.ts`, and `visibleStudents()` in `common.ts`, which every student query must use); the `/school/[schoolId]/students` pages. 136 Vitest tests and 8 Playwright tests. **Next is step 6, finance.** Decided with the user on 2026-12-20:
- Invoices are issued by the Accountant, per Branch and month, after a preview.
- New students are admitted only during enrollment periods, with no exceptions by role (built: `modules/academics/enrollment-periods.ts`, Calendar page).
- The first month billed is the month the student is put in a section, at the full price.
- Paying ahead: the Accountant issues that student's coming invoices early.
- Only a School Administrator can reverse a payment, with a reason.

**Step 6a (fees and invoices) is done:** migration `20261220000100_fees_invoices`; `modules/finance/` (`fees.ts`, `invoices.ts`, `money.ts`); the `/school/[schoolId]/finance/fees` and `/invoices` pages, the printable invoice, and the account section on the student page. Invoices and their lines are add-and-read only for every database role the app uses. 164 Vitest tests and 9 Playwright tests.

**Step 6b (payments) is done, which completes step 6:** migration `20261220000200_payments`, with the `invoice_balance` view and triggers that refuse an unmatched payment, an invoice below zero, or a second reversal; `modules/finance/` (`balances.ts`, `payments.ts`, `reports.ts`); receipts, "Who owes", and "Daily cash" pages; payments, arrangements, and corrections on the student and invoice pages; the zero-balance rule in `transferStudent`. 179 Vitest tests and 9 Playwright tests.

**Next is step 7, timetable and attendance.**

 It must add the zero-balance rule to `transferStudent` (`modules/students/enrollment.ts`). Ask in step 9: what to do with imported students whose date of birth isn't known. For step 7: changing the weekly days off also changes which past days count as open, so decide then whether past weeks need to keep the old setting.

## Steps

| # | Step | Contents | Status |
|---|---|---|---|
| 1 | Foundation | Schema core, RLS migration, `forSchool`/`platformDb`, isolation tests | Done |
| 2 | Sign-in | Better Auth: phone OTP + email, Platform admin email + 2FA, invitations, `CodeSender` interface (console sender in dev), rate limits; `preferredLocale`; `so`/`en` message catalogues; locale from preference, not URL (ADR 0007, 0008) | Done |
| 3 | Platform admin | Create School (School + first Branch + admin invitation in one transaction), suspend and reactivate, archive; status checked on every request | Done |
| 4 | Academic structure | Academic years, terms, class levels (`levelOrder`), sections, subjects (bilingual names), staff profiles, teacher assignments (`TEACHER`-only composite FK), school calendar | Done |
| 5 | Students | Somali name parts, admission numbers, guardians + links + guardian match, enrollment, Branch transfer (zero-balance rule) | Done |
| 6 | Finance | Fee structures, monthly invoices, invoice lines, payments, allocations, arrangements (exclusion constraint), reversals, adjustments, receipts + Branch counters, `invoice_balance` view | Done |
| 7 | Timetable & attendance | Periods, timetable slots, lessons, lesson cover, attendance sessions and records, unmarked-lesson report | |
| 8 | Examinations | Assessments, grade status, make-ups, subject results, section rank, result publication per Branch, grade corrections | |
| 9 | Excel imports | Templates (versioned), upload, validation, preview, commit; current-year vs full-history scope; name splitting; historical records (ADR 0006) | |
| 10 | Promotion & reports | Promotion rule, Registrar promotion step, graduation; reports; audit log; backups and drills (ADR 0009) | |

## Known gaps to handle in their step

- Step 2: Better Auth requires an email, so phone-only identities get a placeholder email from the phone-number plugin. Make sure it's never shown or used to send anything.
- Step 3: "SCHOOL_ADMIN memberships have no Branch list" is enforced only in the service for now. Add a test.
- Areas not yet covered in the interview: audit log contents, the report list, School export and archival, parent portal needs. Interview the user before building them.
- Not yet chosen: the SMS provider, and production Postgres and hosting.
- **When choosing hosting:** set Better Auth's `advanced.ipAddress.ipAddressHeaders` (and `trustedProxies`) to the header your proxy sets. By default it trusts `X-Forwarded-For`, which a client can forge when no proxy overwrites it, and that would let it dodge the per-address sign-in limits. The per-destination limit (5 codes an hour) doesn't depend on addresses and still caps SMS cost.
