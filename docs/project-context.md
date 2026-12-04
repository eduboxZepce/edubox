# Project Context

Working memory for this codebase. Read this before writing code; append to it when a
decision is made that a future session would otherwise have to re-derive.

All project docs live under `docs/` — see `docs/README.md` for the map.

**This file is for decisions and conventions, not narration.** Don't log "built page X" —
log the rule that page established, or the trap it hit.

---

## 0. Commands

| Command                         | Does                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`                   | Dev server (port 3000; use `-p 3001` if it's taken)                                     |
| `npm run check`                 | typecheck + lint + format:check — run before saying "done"                              |
| `npm run typecheck`             | `next typegen && tsc --noEmit`; typegen MUST run first for new routes                   |
| `npm run db:seed`               | Re-seed. Destroys and recreates its own accounts + courses                              |
| `npm run brand`                 | Regenerate logo/icons/share image/email template from `brand/` — after any change there |
| `npm run make-admin -- <email>` | Promote an existing account to admin (first admin of a new installation)                |
| `npm run db:verify-rls`         | **33 assertions** that teacher isolation still holds. Run after ANY policy change       |
| `npm run db:types`              | Regenerate `src/types/database.types.ts` after a migration                              |
| `npm run db:push`               | Apply migrations to the remote project (reads `SUPABASE_DB_PASSWORD` from `.env.local`) |
| `npm run supabase -- …`         | Any other Supabase CLI command, run as **this** project's account                       |

There is no local Supabase — everything runs against the linked remote project.

**Go through the npm scripts, never bare `npx supabase`.** They load
`SUPABASE_ACCESS_TOKEN` from `.env.local` (via `dotenv-cli`), which overrides whatever
account `supabase login` last saved on the machine. Bare `npx supabase` uses that global
login — on a machine that also works on other clients' projects it is someone else's
account, which is how this repo ended up linked to a dead project. The pooler host is
`aws-1-eu-west-1`, not `aws-0-…`.

---

## 1. What this is

An online courses platform. Admin creates courses → modules → quizzes/tasks. Students
request access, an admin approves, then they work through modules in order and earn a
certificate.

Backend (Supabase schema, RLS, API routes, OpenAPI docs) was generated from
`docs/build-specs/` and is essentially complete. The frontend is being built page by page,
by hand. `docs/build-specs/05-pages-to-build.md` is the checklist — treat it as a starting point, not a locked
spec; several of its decisions have since been overridden (see §7).

**Audience matters:** a beginner developer will use this codebase as their reference for
continuing the work. Readability, consistent structure, and comments that explain _why_
are part of the deliverable, not a nicety.

### Roles

Three: **admin**, **teacher**, **student**.

A teacher is a scoped author. They own courses (`courses.owner_id`) and may create
and edit everything beneath _their own_ courses — modules, quizzes, questions,
answers, tasks, files — plus review submissions and read the purchases and
certificates on those courses. They may **not** publish a course, transfer its
ownership, manage categories or users, or approve purchases.

Admins and teachers share the `/admin` shell; the sidebar is filtered by role
(`navForRole`) and RLS does the actual scoping.

---

## 2. Stack facts that differ from defaults

| Thing                     | Reality                                                                                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js                   | **16.2** — read `node_modules/next/dist/docs/` before assuming an API                                                                                                              |
| Route protection          | `src/proxy.ts`, **not** `middleware.ts`; export is `proxy()`                                                                                                                       |
| `params` / `searchParams` | **Promises.** `await` in server components, `React.use()` in client ones                                                                                                           |
| Typed route props         | `PageProps<'/route'>` / `LayoutProps<'/route'>` — global, generated by `next typegen`                                                                                              |
| `error.tsx` prop          | **`unstable_retry`**, not `reset`                                                                                                                                                  |
| MUI                       | **v9** — `Grid` uses `size={{ xs: 12 }}` (no `item`); `inputProps`→`slotProps.htmlInput`; `inputRef`→`slotProps.input.ref`; legacy `*Outline` icons removed (use `DeleteOutlined`) |
| zod                       | **v4** — custom messages are `z.number({ error: '…' })`, formats are top-level (`z.uuid()`)                                                                                        |
| PDF rendering             | `pdfjs-dist` — canvas viewer, dynamic import, worker via `import.meta.url`                                                                                                         |
| PDF _generation_          | `pdf-lib` + `@pdf-lib/fontkit`, font vendored in `src/lib/pdf/fonts/` — see §7 for the three traps                                                                                 |
| Email                     | **Resend** (`resend` package) — unconfigured by design; sends are skipped and logged until `RESEND_API_KEY` + `EMAIL_FROM` are set                                                 |
| Forms                     | react-hook-form + `@hookform/resolvers/zod`                                                                                                                                        |

`npm run typecheck` runs `next typegen && tsc --noEmit` — typegen must run first or
`PageProps` for new routes won't exist. `npm run check` = typecheck + lint + format:check.

---

## 3. Hard-won rules — violating these produces runtime errors

### `<MenuItem href>` does not navigate — it needs `component={NextLink}`

The one exception to the rule below, and it fails **silently**. ButtonBase only
substitutes the theme's `LinkComponent` while its root is still the default
`'button'`:

```js
if (ComponentProp === 'button' && isLink) ComponentProp = LinkComponent;
```

`MenuItem` overrides that root with `'li'`, so `<MenuItem href="…">` renders
`<li href="…">` — no anchor, no warning, no navigation. Menu items that link
must be written `<MenuItem component={NextLink} href="…">`, which is safe
because every `<Menu>` in this app is inside a Client Component. This shipped
broken in `CourseActions` (both "Izmeni" and "Moduli" were dead; "Obriši" worked
because it uses `onClick`).

`ListItemButton` defaults to `'div'` and yet _does_ resolve to an anchor, so the
admin sidebar was never affected — MenuItem is the only component with this
problem. Don't "fix" the others.

### Never write `component={NextLink}`

The theme wires Next's Link into MUI globally:

```ts
MuiButtonBase: { defaultProps: { LinkComponent: NextLink } },  // Button, ListItemButton, CardActionArea, IconButton — NOT MenuItem, see above
MuiLink:       { defaultProps: { component: NextLink } },
```

Just write `<Button href="…">` / `<Link href="…">`. Passing `component={NextLink}` from a
**Server Component** hands a function across the RSC boundary and crashes with
_"Functions cannot be passed directly to Client Components"_. This already happened once.

`<Stack component={NextLink}>` / `<Box component={NextLink}>` are **not** covered (they're
system components) — those are fine but only inside a Client Component.

### `_`-prefixed folders under `src/app/` never route

`_foo/` is a private folder. A page inside it 404s.

### Admin pages live at `(admin)/admin/…`

The route group contributes nothing to the URL, and `proxy.ts` gates on the literal
`/admin` prefix. A page placed directly in `(admin)/` is served at the root and is
**not protected**.

### Ownership is a course-level fact only

`courses.owner_id` is the single authorization key. Modules, quizzes, questions,
answers and tasks have **no owner column** — they resolve upward via
`can_author_module()` / `can_author_quiz()` / … which all bottom out in
`can_author_course()`. Never add an owner column to a child table; a module that
disagrees with its course about who owns it is a security bug waiting to happen.

`created_by` is audit metadata and is _not_ an authorization key. Don't conflate them.

### RLS cannot restrict columns — use a trigger

A policy grants or denies a whole row. `courses.published` and `courses.owner_id`
are protected by `guard_course_privileged_columns()` (migration 0016), the same
way `profiles.role` is protected by `prevent_unauthorized_role_change()`. Both
triggers exempt `current_user = 'service_role'` so server-side code can still write.

If the UI offers a control the trigger will reject, the user gets a raw 42501 —
so `CourseForm` takes `canPublish` and hides the toggle for teachers.

### Bulk inserts send NULL, not DEFAULT

PostgREST unifies the columns across every object in a multi-row insert and
sends NULL for any key a row omits — it does **not** fall back to the column
default. Give every object in the array the same keys, or a NOT NULL column with
a default will fail. (Hit while seeding `module_progress.quiz_done`.)

### Some rows are created for you by triggers

`answers_ensure_answer_key` inserts an `answer_keys` row (`is_correct = false`)
for every answer, so callers only ever flip the flag. Inserting your own
violates the unique index. `recompute_module_progress_completed` derives
`completed` on every write — never set it directly.

### Don't name a variable `module`

`@next/next/no-assign-module-variable` rejects it. Use `currentModule`.

### Public pages are split across two groups, by chrome

There is no `(public)` group any more. It held both the marketing pages and the auth
pages, which need opposite chrome — a nav bar versus a bare centred card — so no
layout could sit at the group level and the header was scoped to `courses/` instead.
Every new public section would have had to repeat it.

| Group         | Layout provides                | Pages                                            |
| ------------- | ------------------------------ | ------------------------------------------------ |
| `(marketing)` | `<PublicHeader />` + `<main>`  | `/`, `/courses/…`, blog, legal — anything public |
| `(auth)`      | full-viewport centring, no nav | login, register, forgot/reset password           |

**Put a new public page in the right group and it inherits the correct chrome — don't
re-wrap it.** In particular `AuthCard` is now just the card; the centring lives in
`(auth)/layout.tsx`.

Route groups contribute nothing to the URL, so this reshuffle changed no paths.
`/auth/callback` is a route handler, not a page, and stays outside both groups at its
literal Supabase-mandated path.

---

## 4. Architecture

```
src/
  app/
    (marketing)/      public chrome: landing, courses/, blog, legal
    (auth)/           login, register, forgot/reset password — centred card, no nav
    (account)/        notifications, settings, certificates, issues — any signed-in role
    (student)/        gated by proxy + layout
    (admin)/admin/    gated by proxy + server-side role check in the group layout
    api/              route handlers (backend, already built)
  components/
    admin/    the admin shell: sidebar, top bar, nav config
    courses/  course-specific pieces
    data/     list/table pieces (DataTable, SearchField, PaginationBar, StatCard, …)
    feedback/ QueryState, Loading/Error/Empty, LoadingOverlay, ConfirmDialog, ToastHost
    form/     the form kit
    layout/   PageContainer, PageHeader, ContentCard, PlaceholderPage
  hooks/      one file per resource; React Query only
  lib/
    api/      client.ts (fetch wrapper), errors.ts (server), errorMessage.ts (user-facing)
    forms/    useZodForm, fileSchema
    schemas/  zod — single source of truth for API types
    courseAccess.ts, format.ts, status.ts, storage.ts
  store/      zustand: useAuthStore, useToastStore
```

**Layering:** pages own _flow_ and data wiring; components stay presentational; hooks own
all fetching. A component never calls `fetch` or Supabase directly.

### Auth is checked twice, deliberately

`proxy.ts` redirects early (optimistic); the group layout re-reads the session server-side
and verifies the role against `profiles` (authoritative). A proxy misconfiguration
therefore cannot expose an admin page. Pages inside a gated group need no auth check —
but must still handle a 403 on an individual resource.

---

## 5. The reusable kit — check here before building anything

| Need                         | Use                                                                                                                                                       |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page skeleton                | `PageContainer` (`maxWidth="form"` for forms) → `PageHeader` → `ContentCard`                                                                              |
| Load/error/empty for a query | `<QueryState query={…}>{(data) => …}</QueryState>` — children is a **function**, so `data` is typed and non-null                                          |
| Table                        | `<DataTable columns={…} rows={…} />` — column-config driven                                                                                               |
| Label/value detail pairs     | `<DetailList items={…} />`                                                                                                                                |
| Filter dropdown              | `<FilterSelect label=… value=… onChange=… allLabel=… options=… />` — forces the label to shrink; a bare MUI select with `value=""` overlaps its own label |
| List page state              | `useListParams({ filter: '' })` — owns page/search/filters, **resets to page 1 on filter change**, debounces search                                       |
| Pagination                   | `<PaginationBar meta={page.meta} onChange={list.setPage} />`                                                                                              |
| Destructive action           | `<ConfirmDialog>` (controlled; caller owns the mutation so it can show pending)                                                                           |
| Feedback                     | `toast.success(…)` / `toast.error(errorMessage(e))` from `@/store/useToastStore` — no hook needed                                                         |
| Error wording                | `errorMessage(error)` — **never render a raw error**                                                                                                      |
| Status label + colour        | `@/lib/status.ts` (`PURCHASE_STATUS`, `SUBMISSION_STATUS`, `USER_ROLE`, `publishStatus`, `deliveryStatus`) → `<StatusChip {...} />`                       |
| Money/dates                  | `@/lib/format.ts` — never format inline. Currency is **BAM**, rendered `1.500 KM`                                                                         |
| Counted nouns in Bosnian     | `pluralBs(n, 'kurs', 'kursa', 'kurseva')` in `format.ts` — three forms, and 11–14 take the `many` one                                                     |

### Forms

`useZodForm(schema, { defaultValues })` → `<Form form={form} onSubmit={…}>` → `Form*` fields
→ `<FormActions />`. Reference: `src/app/(admin)/admin/courses/new/page.tsx`.

- `<Form>` owns context, the submit overlay, and error surfacing. **Write the submit
  handler with no try/catch** — throwing is how you report failure.
- Form schemas are **separate** from API schemas: they live in `*-form.schema.ts`, use
  plain `zod` (importing `@/lib/openapi/zod` drags zod-to-openapi into the browser
  bundle), carry Bosnian messages, and may hold fields the API lacks (a `File` vs a path).
  A mapper annotated `(values): CreateXRequest` keeps the two in sync at compile time.
- `FormNumberField`, never `<FormTextField type="number">` — number inputs report strings.
- `defaultValues` is read once at mount, so an edit form must render **inside** its
  `<QueryState>`, not beside it.

### API conventions

- List endpoints return `{ data, meta }`; detail endpoints return `{ data }` and the hook
  unwraps it via `select`.
- Errors are `ApiRequestError` with a numeric `status`. 403 usually means "hasn't bought
  this", not "broken".
- Need a count, not rows? Request `pageSize: 1` and read `meta.total`.
- Pass `{ enabled: false }` to a hook rather than calling it conditionally.

---

## 6. Backend gotchas

- **RLS grants whole rows, never columns.** To expose a subset publicly you need a
  dedicated endpoint with an explicit projection — that's why
  `GET /api/courses/:id/outline` exists (module titles for non-purchasers; `modules` grants
  `anon` nothing). It uses the service-role client, so the route _is_ the access control:
  it checks `published`, selects three columns explicitly, and is read-only.
- **Service-role client bypasses RLS entirely.** Every route using it must call
  `requireAdmin()`/`requireUser()` itself.
- **Storage paths encode access.** RLS parses id folders out of the object path:
  `course-thumbnails/{course_id}/…`, `module-files/{course_id}/{module_id}/…`,
  `task-message-attachments/{submission_id}/…`. Build paths with `storagePath()`. A wrong
  shape uploads fine and is then unreadable by anyone.
- Uploads go through `POST /api/admin/uploads` (`useUploadFile`) — one endpoint, all buckets.
- **Admin list routes join related rows** (`courses(...)`, `profiles(...)`). Those
  embedded relations must be declared in the zod schema or the typed hook can't see them.
  `embeddedCourseSchema` / `embeddedProfileSchema` in `common.schema.ts` are the shapes;
  `AdminPurchase` and `AdminCertificate` are the rows that use them. Both relations are
  nullable — the parent row may have been deleted.
- **Never `z.coerce.boolean()` for a query param.** It's `Boolean(value)`, so the _string_
  `"false"` parses as `true` and inverts every negative filter. This actually shipped and
  broke the courses "Nacrti" filter. Use `booleanQueryParam()` (`z.stringbool()`) from
  `common.schema.ts`, which reads true/false/1/0/yes/no and 400s on anything else.
  `z.coerce.number()` is fine — `Number('20')` behaves.
- `purchases` unique index excludes `denied`, so a denied request **can** be re-submitted.
- New API route → add it to `src/lib/openapi/registry.ts`.
- **A new table needs explicit grants in the migration that creates it.** Since
  2026-10-30 Supabase no longer gives `anon`/`authenticated`/`service_role` access to
  new tables in `public`, so a table without them fails with 42501 through
  supabase-js however correct its RLS is. Copy the shape of 0039: `select` to `anon`,
  `select, insert, update, delete` to `authenticated` and `service_role`, plus
  `usage, select` on any sequence a column default calls. Grants open the door; RLS
  is still the lock. Migrations 0001–0038 carry no grants of their own, and 0039 is
  what makes a schema rebuilt from them (new project, branch, `db reset`) work.
- **A FK cascade is an UPDATE, and triggers fire on it.** `courses.owner_id` is
  `ON DELETE SET NULL`, so deleting a teacher cascades into an update that the
  ownership guard blocked — teacher accounts were undeletable until 0018 added an
  `auth.uid() is null` exemption (a cascade has no JWT). Any future column guard
  needs the same escape hatch.
- **Teachers are not purchasers — use `assertCourseAccess`, never hand-roll the check.**
  Written the obvious way, `role !== 'admin' → require purchase` 403s a teacher out of
  their own material. That bug shipped in `/api/courses/:courseId/modules` and was still
  live in `/api/modules/:moduleId/task` and `.../quiz`. All three now call
  `assertCourseAccess` / `assertModuleAccess` from `src/lib/auth/courseAccess.ts`, which
  allows an admin, the owning teacher, or an approved purchase — so a fourth caller
  inherits the fix instead of re-deriving it. Same reasoning as putting the staff test
  inside `owns_course()` in 0019 rather than at its three call sites.

  Verified per role against the running app: owner teacher 200, other teacher 403,
  approved student 200, pending student 403, admin 200, signed out 401.

  (Not to be confused with `src/lib/courseAccess.ts`, which is the client-side
  module-unlock rule.)

- **`requireStaff()` vs `requireAdmin()`.** Authoring + shared read screens use
  `requireStaff` (admin or teacher) and let RLS scope the rows. Keep `requireAdmin`
  on users, categories and the purchase approve/deny transition. A route that
  switches to the service-role client loses RLS and must re-check ownership itself.
- **`/api/admin/courses` filters by `owner_id` for teachers in the route**, not via
  RLS. The courses SELECT policy also allows reading any _published_ course (the
  public catalogue needs that), so without the filter a teacher's management list
  would be padded with other people's work. RLS is still what stops them editing it.
- **`ALTER TYPE … ADD VALUE` must be alone in its migration.** Postgres won't let a
  new enum value be _used_ in the transaction that added it — that's why 0015
  contains one statement and 0016/0017 are separate files.
- A `.extend()`ed schema renders in the spec as `allOf: [$ref, {…}]`, not a flat
  `properties` object. Only matters if you're scripting against `openapi.json`.

---

## 7. Decisions made (overriding or extending `05-pages-to-build.md`)

- **Language: Bosnian (ijekavian)** for all UI copy. Code identifiers stay English.
  **Write every new user-facing string in ijekavian** — see "The UI language is Bosnian"
  below for the reflexes that catch people out.
- **One adaptive course page** at `/courses/[id]` instead of separate public-marketing and
  student-player pages. It shows: locked module titles + price for visitors and
  non-purchasers; sequential unlock + progress for purchasers; everything unlocked for
  admins. Rules live in `src/lib/courseAccess.ts`; viewer state in `useCourseAccess`.
- **Module unlock rule:** completed modules ∪ the first incomplete one. Admins bypass it.
- **Module pages guard themselves** (`(marketing)/courses/[slug]/modules/[moduleId]`), because
  `proxy.ts` gates whole prefixes and can't express "under `/modules` but not the course
  page". Any sibling added there must repeat the check.
- **Thumbnail upload is two-step**: create course → upload → PATCH `thumbnail_path`,
  because the storage path needs the course id. If the upload fails the course still
  exists, so that step warns instead of throwing.
- **Admin users page is editable: name, role, activation.** This reverses the original
  "read-only, change roles in the Supabase dashboard" scope. `PATCH /api/admin/users/:id`
  now takes `full_name`, `role` and `deactivated`, all optional, and rejects an empty
  body — send only what changed. Email is still not editable here; it lives in
  `auth.users` and syncs _into_ `profiles` via a trigger, so writing the profile copy
  would just be overwritten.
- **Changing a role revokes access immediately, by database rule.** `is_staff()` reads
  `profiles` at query time, so a demoted teacher loses authoring on their next request —
  no re-login required, and no session to invalidate. This is why the check belongs in
  the RLS predicates rather than the login path. See migration 0019.
- **Deactivation is an auth ban, mirrored onto `profiles.deactivated_at`.** Enforcement
  is `auth.admin.updateUserById(id, { ban_duration })` — it blocks sign-in where sign-in
  happens, so no RLS policy needs to learn about it. The column exists only because
  `auth.users` isn't exposed through PostgREST and the admin screens would otherwise be
  unable to show or filter who is disabled. **The route bans first, then mirrors**: a
  failure after the ban leaves an account locked out but shown as active (visibly wrong,
  safe), whereas the reverse would show "deactivated" for someone who can still sign in.
  Auth is the source of truth; if they disagree, the ban wins.
- **Deactivating is not deleting.** Nothing is removed — purchases, certificates,
  submissions and a teacher's courses all survive, and reactivating restores access. The
  confirmation says so explicitly, because an admin expecting "delete" would misread a
  vaguer prompt.
- **An admin cannot demote or deactivate themselves.** Guarded in the route, since
  nothing in the UI could undo either. The dialog disables the role field on your own
  account rather than letting the request fail.
- **Admin certificates are read-only.** "Mark as fulfilled" is impossible without a schema
  change — there is no such column, and `request-delivery` is student-scoped
  (`requireUser` + ownership). Don't fake it client-side.

- **Prices are in convertible marks (BAM), shown as `KM`.** The locale is `bs-BA`
  (see "The UI language is Bosnian"); under it `currencyDisplay: 'narrowSymbol'`
  is belt-and-braces rather than a fix, but it is kept, because under the former
  `sr-BA` the default rendered BAM as **Cyrillic** `КМ` — near-identical to Latin
  `KM`, a different pair of characters, and the only Cyrillic in an otherwise
  Latin UI. `price` is a plain
  `numeric(10,2)` — no currency is stored, so the column means whatever
  `format.ts` says it means. Changing currency again would silently reinterpret
  every existing row.
- **On edit, upload the thumbnail _before_ saving; on create, after.** Not an
  inconsistency — the storage path is `{course_id}/{filename}`, so the create page
  has no id until the course exists and must create first (a failed upload there
  leaves a course behind and only warns). The edit page already has the id, so it
  uploads first and then writes everything in a single PATCH: a failed upload means
  nothing was saved at all and a retry is safe. Prefer that order whenever the
  record already exists.
- **The slug is editable only on the edit page** (`showSlugField`), because on
  create the database derives it. Clearing the field submits `''`, which is the
  trigger's instruction to regenerate from the current name — so the success toast
  reads the slug back off the _response_, not off what was submitted. A collision
  surfaces as 23505 → 409 → an inline error from `<Form>`. The database does not
  sanitise a supplied slug, so `SLUG_PATTERN` in `src/lib/slug.ts` is the real
  guard; it lives in its own module because a form schema may not import
  `courses.schema.ts` at runtime (that pulls zod-to-openapi into the browser).
- **`module_progress.completed` is derived, and a module's requirements can change
  under it.** The formula is
  `(no quiz OR quiz_done) AND (no task OR task_done)`, recomputed by a trigger on
  `module_progress` — which only fires when _that row_ is written. Adding or removing a
  quiz or task changes what the formula means for every existing row, and before 0023
  nothing recomputed them: the stored value sat stale until something unrelated touched
  the row, then silently flipped.

  The harmful direction was deletion. A student who had **not** finished a quiz, on a
  module whose quiz was then removed, stayed `completed = false` with nothing left to
  do — permanently stranded under sequential unlock, with no UI action able to clear it.
  Found on live data, not in theory.

  0023 adds triggers on `quizzes` and `tasks` that touch the affected rows and let the
  existing trigger re-derive them.

- **The recompute deliberately skips rows that are already complete** (`where completed
= false`). Once a student has finished a module it stays finished, even if an admin
  later adds a requirement to it. Recomputing everything would retroactively un-complete
  people who did nothing wrong, and on a final module would contradict a certificate
  already issued. The restriction also makes the operation one-directional — an
  incomplete row can only become complete — which is exactly the stranded case and
  nothing else.

  The accepted trade: adding a quiz to a module people have already passed does not ask
  them to take it. That is the intended behaviour, not an oversight.

- **`NEW` is unassigned during DELETE and `OLD` during INSERT.** `coalesce(new.x, old.x)`
  in a trigger covering both raises _"record is not assigned yet"_ — branch on `TG_OP`
  instead. See `recompute_progress_for_module()`.
- **A service-role route owes the reader an ownership check on the next line.**
  The four admin quiz routes used the service-role client — they must, `answer_keys`
  has no policy for anyone else — behind nothing but `requireStaff()`. That proves
  "is staff", not "owns this", and RLS was switched off, so **any teacher could read
  another teacher's answer key and rewrite their quiz**. Confirmed against the running
  app before fixing: `marko GET 200 / PATCH 200 / POST 201` on Ana's course, now all 403. `assertCanAuthorCourse` / `assertCanAuthorModule` / `assertCanAuthorQuiz` in
  `src/lib/auth/courseAccess.ts` are the check; they take either client because they
  compare `owner_id` explicitly rather than leaning on policies.

  Note this is a _stricter_ question than `assertCourseAccess`: a student with an
  approved purchase may read a module, but must never author one.

- **The quiz form models correctness as an index, not as a flag per answer.**
  The API says `is_correct` on each answer; `quiz-form.schema.ts` says `correctIndex`
  on the question. A list of independent booleans can express two correct answers or
  none — both of which the database and the API reject — so the form would be
  validating against a rule its own shape permits breaking. An index cannot represent
  either mistake, and it is what a radio group already is. `toQuizPayload` converts at
  the boundary. The one failure an index _can_ have is dangling past the end of the
  list, so removing an answer shifts it and a refinement checks it.

- **`PATCH /api/admin/quizzes/:id` replaces the question set wholesale**, because the
  authoring UI has no stable ids to diff against and a partial merge would re-pair
  answers with the wrong questions. Two consequences: question and answer ids change
  on every save (don't build anything that depends on them), and editing a live quiz
  rewrites what in-progress students see on their next load. Already-scored
  `module_progress` rows are untouched.

- **`GET /api/admin/modules/:id/quiz` exists because the authoring screen only has a
  module id.** Without it the page would need two round trips, the first of which
  returns a payload deliberately stripped of the answer key. It shares
  `ADMIN_QUIZ_SELECT` and `flattenAdminQuiz` with the by-id route (`src/lib/api/adminQuiz.ts`)
  so the two cannot drift. The flattening matters: PostgREST nests the embed as
  `answer_keys: [{is_correct}]` while `adminQuizSchema` declares a flat `is_correct`,
  so without it `useAdminQuiz` was simply lying about its own type.

- **Nested field arrays need a component per row.** `<QuizForm>` arrays over questions;
  each `<QuizQuestionFields>` owns a second `useFieldArray` for its answers. Hooks
  cannot run in a loop, so this split is forced — not a style choice.
- **"At most one per module" gets one screen, not a list plus a `/new` route.**
  `tasks.module_id` is `unique` (0008), so a task has nothing to list and no id worth
  putting in a URL. The route is `/admin/courses/{id}/modules/{moduleId}/task`, and
  whether it creates or edits is decided by what the server returns. **Quizzes are the
  same shape** (`quizzes.module_id` is unique too) — follow this page when building that
  one.
- **A module with no task is a 404, and that is deliberate.** `GET /api/modules/:id/task`
  uses `unwrapOne` on a `maybeSingle()`, so "no row" becomes 404 — which is
  distinguishable from the 403 that means "not your course". The admin screen treats 404
  as _the create case_. Don't soften it to `{ data: null }` without updating that page,
  which branches on the status. 4xx is not retried (`queryClient.ts`), so it costs one
  request.
- **After creating a task the page stays put** rather than navigating back. Attachments
  only become possible once the task exists (the row needs a `task_id`), and adding them
  is almost always the next thing. `<TaskForm>` is keyed on the task id so the newly
  saved text becomes the form's baseline instead of the blank `defaultValues` it mounted
  with.
- **`<TaskFiles>` and `<ModuleMaterials>` are near-twins on purpose, and must stay
  separate.** They look alike but encode opposite policies: a module material is
  protected content (PDF only, read in-app, never handed over), while a task file is a
  working document (several formats, meant to be downloaded and edited). Merging them
  would put both policies behind one set of props and let a future change silently apply
  to both. If the duplication ever hurts, extract the row markup — not the policy.
- **Module materials are served through a proxy, not a signed URL.**
  `GET /api/module-files/:id/content` streams the object with the service-role client
  after `assertModuleAccess`. A signed URL would also work, but it hands the client a
  link that works for anyone holding it until it expires; a same-origin route is
  useless without the caller's session cookie, and the storage URL is never produced.
  `Content-Disposition: inline` matches that. (`Cache-Control` was `private, no-store`; it is now
  `private, max-age=86400` — see "Uploads are signed" below.)

  Note the access denial arrives as **404, not 403** — `module_files` is RLS-scoped, so
  the row is invisible before `assertModuleAccess` runs. That is fine (it does not
  confirm the file exists) but it is the reason the assert is defence in depth rather
  than the primary gate.

- **`<PdfViewer>` renders to canvas via `pdfjs-dist`.** `<iframe>`/`<embed>` hand the
  file to the browser's PDF plugin, which brings its own download and print buttons —
  the opposite of reading materials in-app. The library is imported **dynamically inside
  an effect** (it touches browser globals at module scope, so it must never reach a
  server render), and the worker resolves via
  `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)` — nothing copied
  into `public/`, nothing to re-sync on upgrade.

  Deliberately not done: blocking right-click or shortcuts. It stops nobody and breaks
  accessibility. See the PDF-only note above for what this does and does not achieve.

- **Video is YouTube, always (it was Vimeo).** `src/lib/youtube.ts` is the one parser,
  used on write by the form schema and the API schema (`Not a valid YouTube link`, 400)
  and on read by `<ModuleVideo>`. It parses with the URL API, accepts only the exact
  hosts `youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be`,
  `youtube-nocookie.com` (exact match — a suffix test lets `youtube.com.evil.org`
  through), and requires an id matching `^[A-Za-z0-9_-]{11}$`. Note
  `www.youtube-nocookie.com` is **not** on the list, so a pasted embed URL is refused.

  The iframe `src` is rebuilt from the parsed id (plus `start`), never from the stored
  string, on `youtube-nocookie.com`. A stored link that fails to parse (pre-YouTube rows)
  renders a notice, not the player.

  **YouTube's chrome is covered, and that breaks YouTube's API terms — knowingly.** The
  project owner wanted students unable to click through to YouTube. `<ModuleVideo>` lays
  a transparent layer over the iframe (`controls=0`, `enablejsapi=1`) and drives playback
  from its own bar through the IFrame Player API (`src/lib/youtubeIframeApi.ts`). The
  thumbnail covers the start and end screens; a top band hides the title on pause.
  YouTube's developer policies forbid overlays in front of the player, so the accepted
  risk is YouTube restricting embeds on this domain. If that happens, or if real
  protection is ever wanted, the answer is a host with a custom player (Bunny Stream,
  Mux, paid Vimeo), not more cleverness here. It is **not** protection: the id is still
  in the iframe src.

  Mobile browsers may refuse a script-started first play from another frame. After 2s
  without playback the layer steps aside and asks for a tap on the video — the one
  moment YouTube's chrome is reachable.

  `video_url` reaches a student only through `GET /api/courses/:id/modules`, after
  `assertCourseAccess`; the outline endpoint never carries it. Sequentially locked
  modules of a purchased course are in that payload too, but the viewer renders no iframe
  for them. `PATCH` accepts `video_url: null` to remove a video — before this, an emptied
  field sent `undefined`, which JSON drops, so a video could never be cleared.

- **`checkModulePageAccess` is the guard for every `/courses/[slug]/modules/…` page.**
  `proxy.ts` gates whole prefixes and cannot express "under `/modules` but not the
  course page", so these pages check for themselves. At three of them (module, quiz,
  task) that became three chances to forget, so it is one function returning both the
  decision and the resolved course — a layout could not hand the course down, and all
  three need it. It does **not** check the sequential unlock: that needs the whole
  course's progress, which the client components already fetch.

- **The owning teacher previews their course like an admin, on both halves.**
  `checkModulePageAccess` (server) and `useCourseAccess(courseId, ownerId)` (client)
  both used to admit only admins and purchasers — the same `role !== 'admin' → require
purchase` shape `assertCourseAccess` exists to prevent — so a teacher clicking
  "Pregledaj" on their own course was told to buy it. The module page also carried its
  own copy of the guard instead of calling the shared one, which is how it drifted.
  `useCourseAccess` now exposes `isStaff` (admin or owner); use it, not `isAdmin`, for
  "previewing, not studying" decisions (sequence bypass, no certificate lookup, no
  "Završi modul"). The owner test also checks `role === 'teacher'`, because `owner_id`
  survives a demotion.

- **`GET /api/admin/courses/:id` filters by `owner_id` for teachers**, like the list
  route, for the same reason: the SELECT policy admits any published course, so another
  teacher could open the edit form and only learn on save that RLS refuses. It is a 404
  now, which the course overview, edit and modules screens render as "ne postoji ili
  nemate pristup njemu".

- **`GET /api/tasks/:taskId/submissions` was missing and is now added.** `POST` created
  a submission but nothing listed one, so a student who navigated away could never find
  their thread or learn the outcome. It is scoped to `student_id = caller` **explicitly**
  rather than left to RLS: the select policy also admits admins and the reviewing
  teacher, so without the filter a teacher would get everyone's work from what is meant
  to be the student's own view.

- **A submission is a thread, not a file upload.** `task_submissions` holds status,
  `task_messages` holds the exchange, and both sides post to the same endpoint — only a
  _reviewer's_ `status` is honoured. The API refuses a second submission while one is
  `pending` or `needs_revision` (409), so the student screen offers _either_ the submit
  form or the thread rather than letting them create a conflict and reading them the
  error. A revision is a reply in the existing thread, which is why there is no
  "resubmit" button.
- **Module materials are PDF-only, and students view them in-app — never download.**
  The PDF restriction is enforced in three places that share one list
  (`ACCEPTED_MODULE_FILE_TYPES`): the OS picker's `accept`, `moduleFileSchema` in the
  browser, and `/api/admin/uploads` on the server. Only the last is a boundary.

  **The reason is not that PDF is harder to copy — it is not.** Anything the browser
  renders has already been downloaded to the machine, and a PDF in a viewer is one
  network-tab save away. PDF is the only format that renders reliably _inline_ in a
  viewer we control, so a student never needs to be handed a file at all; a `.docx`
  has to leave the site to be opened. Do not treat the format as a security control.

  **When the student module viewer gets built, it must:**
  - fetch the PDF through a short-lived signed URL or a server proxy, so the storage
    URL never reaches the page — `module-files` is a private bucket and must stay one;
  - render with a canvas-based viewer (PDF.js) with its toolbar off, rather than
    `<embed>`/`<iframe>`, which give the browser's own download and print buttons;
  - **not** bother blocking right-click or keyboard shortcuts. That stops nobody, and
    it breaks accessibility and normal browser behaviour for everyone else.

  What no implementation can prevent: screenshots, print-to-PDF, and reading the
  response out of devtools. If leaks actually matter, the effective measure is a
  per-student watermark (name + email burned into each page at render time) — it does
  not stop copying, it makes a copy traceable to whoever leaked it. That is a
  deliberate open decision, not an oversight.

- **Module materials are not part of the module form.** A file is stored the moment it is
  chosen and deleted the moment you confirm — neither waits for "Sačuvaj". Mixing that
  into `<ModuleForm>` would give one Save button that commits some changes instantly and
  others on click, so `<ModuleMaterials>` sits beside the form instead, the same way
  `CourseDeleteSection` does. It exists **only on the edit page**: the storage path is
  `{course_id}/{module_id}/…`, so a module must exist before a file has anywhere to go.
- **The module-file folder order is silently unforgiving.** `[courseId, moduleId]` is
  correct; reversing it uploads **with no error at all** — both segments are uuids, so the
  upload route's depth check passes — and the object is then unreadable by everyone,
  permanently, because the storage policy runs `can_author_course()` against the _first_
  segment. This was verified against the real bucket: the reversed path is accepted. Build
  these paths only via the `folders` argument, never by hand.
- **Reordering modules is two PATCHes, run sequentially.** There is no bulk-reorder
  endpoint, so a move swaps the `order` of one adjacent pair. Sequential rather than
  concurrent so a mid-failure is describable: the two rows briefly share an `order`, which
  `unlockedModuleIds` tolerates, and a refetch shows the truth. Fine for a handful of
  modules; a real endpoint is the answer if courses ever grow large.
- **`ACCEPTED_MODULE_FILE_TYPES` lives in `storage.ts`**, shared by the browser check
  (`moduleFileSchema`) and `/api/admin/uploads`, so the two cannot drift into disagreeing
  about what a material may be.
- **Deleting a course lives outside `<CourseForm>`** (`CourseDeleteSection`), not in
  `FormActions`. It ignores the form's values, and grouping it with "Sačuvaj" would
  imply otherwise. It is separate from `CourseActions` because the two end
  differently: the list stays put, the edit page must navigate away or sit on a 404.
- **Courses are addressed publicly by slug, internally by uuid.** The public page is
  `/courses/[slug]`; `/admin/courses/[id]/…` stays on uuids, because admin URLs are
  never shared or indexed. `GET /api/courses/:courseId` accepts **either** — it picks
  the column by testing the value's shape, so links made before 0021 still resolve.
  The public page exchanges the slug for the course once and passes `course.id` to
  everything downstream (`outline`, `progress`, `modules`, purchases), so only that one
  endpoint ever had to learn about slugs.
- **A slug never follows a rename.** `courses_set_slug` fills it on insert and leaves it
  alone afterwards, because a URL is an address: silently changing it breaks inbound
  links and throws away whatever ranking it had. To deliberately re-derive one, set
  `slug` to NULL (or `''`) and the trigger regenerates it from the current name.
- **`slugify()` transliterates, it doesn't strip.** Dropping diacritics would turn
  "Osnove grafičkog dizajna" into `osnove-grafi-kog-dizajna`. Note `đ` is handled with
  `replace()` before the `translate()` call — it expands to _two_ characters, and
  `translate()` maps strictly one-to-one, silently truncating a longer replacement.
- **`courses.slug` is `not null` with a `''` default, and the default matters.** Without
  it `supabase gen types` emits `slug: string` as **required** on Insert, forcing every
  caller to invent a value the trigger is about to overwrite. The empty string never
  survives the statement — the trigger treats it exactly like NULL (migration 0022).
- **`embeddedCourseSchema` carries `slug`** so admin screens link to the canonical
  public URL rather than the uuid form. Both resolve; only one should be shared.
- **Categories are managed entirely on one screen.** A category is a single text
  field, so list → detail → edit-page would be three navigations to change one
  word. `/admin/categories` lists them and opens `<CategoryFormDialog>` for both
  create and edit. That trade is only right because the resource is this small —
  a course still earns its own pages. The dialog is **mounted only while open**
  (`{editing ? <Dialog/> : null}`), because `defaultValues` is read once at
  mount; a permanently-mounted dialog shows the previous row's name.
- **Deleting a category warns, it does not block.** `courses.category_id` is
  `ON DELETE SET NULL`, so a delete never fails — it silently uncategorises every
  course that used it, unrecoverably. The confirmation therefore names the count
  ("Kategoriju X koristi 3 kursa"). Blocking was originally rejected because
  `/admin/courses/[id]/edit` was a placeholder, so a block would have had no way
  to be cleared. **That precondition is now gone** — the edit page exists and its
  category field can reassign a course — so switching to a hard block is a live
  option. Left as a warning until someone decides; the current behaviour is not
  an accident.
- **`GET /api/categories` returns `course_count`**, from a `courses(count)`
  PostgREST embed flattened in the route (it arrives as `courses: [{count: n}]`,
  and `[{count: 0}]` when empty). The number is **RLS-scoped, not absolute**: an
  admin counts drafts too, `anon` counts only published courses. Both are
  correct for who is asking, but two viewers can legitimately disagree — don't
  treat it as a global total. Only the list route sends it, which is why
  `categoryWithCountSchema` is separate from `categorySchema`.
- **Admin list + detail screens follow one shape.** Users, purchases and certificates are
  the reference trio: `useListParams` → filter bar → `<QueryState>` → `<DataTable>` →
  `<PaginationBar>`, and a detail page built from `<DetailList>` blocks. Row actions live
  in their own component that owns its mutation and confirmation (`PurchaseActions`,
  `CourseActions`) so both the list and the detail page can drop them in.
- **A detail page needs a GET-by-id endpoint.** Users, purchases and certificates had only
  list + PATCH; the three `GET /api/admin/{resource}/{id}` routes were added for this.
  Related sections on a detail page reuse existing list endpoints with a filter
  (`useAdminPurchases({ studentId })`) rather than needing new ones.
- **Purchases list defaults to `status=requested`** — it's a work queue, and opening on
  "everything" buries the rows needing a decision.
- Both approve _and_ deny are confirmed. Approving grants paid access; it can be undone
  only by revoking (see "Revoking access to a course" below), which is confirmed too.

- **Teachers are scoped authors, enforced in the database.** The rules live in
  migrations 0016–0017 as `can_author_*()` predicates, not in application code, so
  every client (app, API docs "try it", psql) obeys them identically.
- **Teacher isolation has a regression test.** `npm run db:verify-rls` signs in as
  the seeded accounts with the _anon_ key and asserts 33 properties (a teacher
  can't see another's draft, can't edit their course, can't publish, can't reassign
  ownership, can't read unrelated profiles, …). Re-run it after any policy change.
  A check that used the service-role key would prove nothing.
- **Ownership alone is not authorisation — it must be paired with a role check.**
  `courses.owner_id` survives a role change, so until 0019 `owns_course()` granted a
  demoted teacher full authoring rights on courses they still owned: editing modules,
  quizzes and tasks, and reading that course's purchases and certificates. The app hid
  it (`/admin` is role-gated, the routes call `requireStaff()`), but the anon key and
  project URL are public, so a demoted user with a valid JWT could reach PostgREST
  directly. `owns_course()` now requires `is_staff()` — fixed at the predicate, not the
  three call sites, so a fourth caller inherits it. The last five assertions in
  `db:verify-rls` cover exactly this.
- **`teaches_student()` deliberately ignores purchase status.** A teacher must see
  the names on their _pending_ request queue, not just their paying students.

- **Approval closes the thread, and the server is what closes it.** Once a submission
  is `approved` no one may add to it — not the student, not the reviewer, not an admin.
  A decision and the transcript it was based on have to agree; letting either side keep
  writing afterwards leaves a thread whose last word contradicts its own outcome, and
  there is no "unapprove" to resolve that with. `needs_revision` is deliberately **not**
  closed — that status exists precisely to invite a reply.

  Enforced on all three write paths, because hiding a composer is not a control:
  `POST /api/submissions/:id/messages`, `POST /api/submissions/:id/attachments` (so the
  bucket never collects objects nothing will reference) and `PATCH /api/messages/:id`
  all 409. Both UIs also replace their composer with a sentence saying why.

  Verified per role against the running app: student 409, owning teacher 409, admin 409,
  upload 409, attach 409 — while `GET .../messages` still returns 200, since closing the
  thread must not hide it.

- **A "reviewer" is an admin _or_ the owning teacher, and the route used to disagree
  with the database.** `POST /api/submissions/:id/messages` gated its `status` handling
  on `profile.role === 'admin'`, while `task_submissions_reviewer_update` (0017) has
  always let the course's teacher decide. The effect was a teacher who could open the
  thread and reply but never approve or request a revision — the one thing the screen
  exists for. `canReviewTask` in `src/lib/auth/courseAccess.ts` is now the check, and it
  is the same rule as the `can_review_submission()` predicate.

  It matters that this branch runs on the **service-role client**: approving writes
  `module_progress` and may insert a certificate, neither of which a teacher may touch
  directly. RLS is therefore off for the whole branch, and the explicit ownership check
  is what stands in its place — the rule of thumb from the quiz routes, again.

- **`canAuthorCourse` is the boolean twin of `assertCanAuthorCourse`, and exists for
  exactly one caller.** The message endpoint serves both sides of a thread, so "are you
  the reviewer" decides whether a `status` field is _honoured_, not whether the request
  is allowed: a student who sends one is ignored rather than rejected. Ignoring is not
  something a thrower can express. Don't reach for the boolean form anywhere a 403 is
  the right answer.

- **The review decision rides on the message rather than being its own endpoint.**
  A status change with no message would leave a student looking at "Potrebna izmena"
  with nothing saying what to fix, so `<SubmissionReview>` sends body + `status` in one
  request. One round trip, and every outcome arrives with its explanation attached.

- **`<MessageThread>` is shared by both sides; `<MessageComposer>` is too.** This is not
  the `<TaskFiles>` / `<ModuleMaterials>` situation — those look alike and must stay
  apart because they encode opposite policies. A list of messages encodes none: a thread
  has two participants and the same three things to show per message. What differs is
  what each side can _do_, and that lives in the composers. Sides are decided by
  comparing `sender_id` to the submission's `student_id`, not by role, because an admin
  and the owning teacher may both reply and both read as "the reviewer"; the viewer's own
  messages are labelled "Vi" regardless.

- **`onSend` throwing means "not sent" — `<MessageComposer>` keeps the text.** It clears
  itself only on a resolved send, catches the rejection (an escaping one goes unhandled
  from a click handler), and leaves reporting to the caller. That contract is what lets
  the approval `<ConfirmDialog>` work at all: the dialog cannot wrap the button, since
  the composer owns it, so the answer travels back into the in-flight `onSend` through a
  stored resolver, and cancelling throws a module-level sentinel compared by identity so
  it is never reported as a failure.

- **`ADMIN_SUBMISSION_SELECT` — `!inner` is load-bearing and `(count)` needs flattening.**
  The list and detail routes share one projection (`src/lib/api/adminSubmission.ts`), the
  way the two quiz routes share `ADMIN_QUIZ_SELECT`. Two traps in it: the `courseId`
  filter is expressed as `tasks.modules.course_id`, and PostgREST only filters on an
  embedded table when the embed is an **inner** join — drop `!inner` and the filter is
  silently ignored and every submission comes back. And `task_messages(count)` arrives as
  `[{ count: n }]`, so `flattenAdminSubmission` turns it into the flat `message_count`
  that `adminSubmissionSchema` declares; without it the typed hook lies about its shape.

- **Submissions get a full detail page, not a modal on the list.** Reviewing means
  reading the brief, the whole thread and any attached work before answering — a
  sit-down, and worth a URL that can be bookmarked or sent to a colleague. Categories
  went the other way for the mirror-image reason: one text field is not worth a
  navigation. The queue defaults to `status=pending`, the same call the purchases page
  makes.

- **`displayFileName()` lives in `storage.ts`, next to the function that adds the
  prefix.** `safeFileName()` timestamps every upload so a re-upload never overwrites the
  previous object, and that prefix is bookkeeping the reader must never see. Written
  inline once it was `/^d+-/` — a missing backslash, so it matched nothing and every
  attachment rendered as `1756213847312-resenje.pdf`. One helper, shared by the thread UI
  and the download route's `Content-Disposition`.

- **A module with no quiz and no task could never be completed, and the fix was a third
  writer.** `module_progress` had exactly two: the quiz-attempt route and the
  submission-approval route. A content-only module — a video, some materials, nothing to
  hand in — had nobody to write its row, so **no row was ever created** and
  `/api/courses/:id/progress` reported `completed: false` by absence, permanently.

  The derivation was never wrong. `recompute_module_progress_completed` (0011) computes
  `(no quiz OR quiz_done) AND (no task OR task_done)`, which is `true` for such a module
  the instant a row exists — verified directly against the database. Nothing ever inserted
  one. Note this is a _different_ bug from the one 0023 fixed: that was a stale row whose
  requirements changed under it; this is no row at all.

  The damage is bigger than it looks. Under sequential unlock ("completed ∪ first
  incomplete") a content-only module anywhere in a course locks **every module after it**;
  on the last module it instead means the certificate can never be issued. Found on the
  final module, which is the mildest presentation.

  `POST /api/modules/:moduleId/complete` is the third writer, surfaced as a "Završi modul"
  card in `<ModuleViewer>`.

- **That endpoint 409s on a module that _does_ have a quiz or a task, and that check is
  the whole security of it.** Without it, it is a "skip the quiz" button: a student could
  POST and have the module marked done without answering anything. Completion for those
  modules stays where it was earned.

- **Completion is a deliberate click, not "you opened the page".** The app cannot tell
  whether a video was watched or a PDF read, so something has to stand in for it.
  Auto-completing on view would mean a mis-click finishes a module — and on the final
  module of a course, that **a certificate is issued because a page loaded**. That last
  consequence is what settles it. The button keeps `completed` meaning "the student got
  through this", which is what every other writer of the column also means.

- **No backfill for existing students, deliberately.** Marking every content-only module
  complete for everyone with an approved purchase would jump people's progress through
  material they never opened, and silently issue certificates. Same reasoning as the
  `where completed = false` restriction in 0023: only move in the direction the student
  actually earned. Anyone currently stranded clears it with one click.

- **The card is hidden from staff** (`bypassSequence`). An admin or the owning teacher
  previewing a course is not studying it, and marking it would write progress against
  their own account — and on a final module, issue _them_ a certificate. The endpoint
  still accepts them (RLS-equivalent access is the only rule it enforces); only the UI
  declines to offer it.

- ~~**The certificate page is public, and that was already the design.**~~ **Reversed** —
  see "Certificates are private" above. The reasoning below is kept because it explains
  what the `readable_id` scheme was _for_, which is what a future reader needs to know
  before considering re-opening verification.

- **(superseded)** The certificate page was public, and that was already the design.
  `/certificates/[certificateId]` renders `GET /api/certificates/:id`, which was built
  unauthenticated from the start: `certificates` has no anon SELECT policy, so the route
  is the only way in and it returns a fixed minimal projection — name, course, date,
  `valid: true` — never the row. A certificate exists to be shown to someone, so the page
  over it is public too, and the link in the completion notification, the link on the
  dashboard, the link on the course page and a link pasted into an email are all the same
  URL.

  Addressed by `readable_id` (CERT-YYYY-NNNN), for the same reason courses are addressed
  by slug: it is the form a person reads out and types in. The endpoint accepts the uuid
  as well, so nothing that already links by id breaks.

  **Known trade-off, not an oversight:** `readable_id` comes from a sequence, so it is
  guessable, and a public page makes walking the range convenient in a way the bare API
  did not. Nothing beyond a name, a course and a date is exposed, and that is what a
  verification page is _for_ — but if that ever matters, the fix is a random suffix on
  `next_certificate_readable_id()`, which is a migration plus a decision about existing
  ids. Left as it stands deliberately.

- **The owner sees one thing more than a stranger, and it needs a second query.** The
  verification payload is identical for everybody, which means it cannot carry delivery
  state — that is the owner's business, not a verifier's. `useOwnedCertificate` therefore
  asks separately whether the identifier appears in the caller's _own_ certificate list,
  and the printed-copy panel renders only if it does. No new endpoint: a student has a
  handful of certificates, so one page of `/api/certificates` covers it. Signed-out
  visitors never ask. Hiding the panel is presentation — `request-delivery` checks
  ownership itself.

- **The completion moment lives on the module viewer; the durable links live everywhere
  else.** Finishing the last module is where the student actually is when the course ends,
  so that is where the congratulation card goes. The course page's progress panel and the
  dashboard's certificate rows carry the same link for when they come back later. All
  three wait for the certificate row to exist rather than linking optimistically — it is
  issued by the same request that completed the module, so for a moment it is in the
  response but not yet in the query.

- **`certificate_issued` and `certificate_delivered` link to the certificate, not the
  dashboard.** Sending someone to a list to find the thing they were just told about is a
  step for no reason, and the certificate page is the one that can also be forwarded.

### The certificate PDF

- **Generated server-side with pdf-lib, A4 landscape, from `src/lib/pdf/certificate.ts`.**
  One route, `GET /api/certificates/:id/pdf`, serves both the preview and the download —
  inline by default, `attachment` with `?download` — so what is previewed and what is
  saved cannot drift apart. Public, matching the verification endpoint beside it and
  carrying the same four facts.

- **The font is vendored and embedded, and that is forced.** pdf-lib's built-in faces are
  WinAnsi, which has no `č ć ž š đ`. Every Bosnian name hits it. EB Garamond (SIL OFL)
  lives in `src/lib/pdf/fonts/` with its licence, and `next.config.ts` names that
  directory in `outputFileTracingIncludes` — nothing imports the `.ttf` files, so Next's
  tracing cannot see them and a production build would ship without them, working in
  `next dev` and 500-ing once deployed.

- **Three traps, all found by rasterising the output rather than reading it.** They are
  worth knowing because each one produces a file that passes every text-based check:

  1. **Google Fonts subset files are not whole fonts.** `latin-ext` contains _only_ the
     extended characters — no ASCII at all — so embedding one renders "Jovanović" as blank
     boxes with a stray `ć`. The vendored files are the full faces.
  2. **`subset: true` drops glyphs on this font.** EB Garamond builds accented characters
     as composite glyphs and pdf-lib's subsetter fails to carry the components across. The
     same line drew 1,621 ink pixels subsetted against 7,208 embedded whole. So
     `subset: false`, which costs about half a megabyte per file — ordinary for a PDF with
     embedded faces, and not negotiable against correctness.
  3. **`liga` must be off.** With standard ligatures on, fontkit substitutes a single `fi`
     glyph and pdf-lib writes it with a mismatched advance, rendering "certifi cates"
     with a hole in it. `features: { liga: false }`. Kerning was tested and is innocent —
     leave it on.

  **The lesson underneath all three: verify a PDF by looking at it.** Text extraction reads
  the ToUnicode map, not the glyphs, so a completely blank document returns exactly the
  right string. A 17-assertion text probe passed against a file that rendered as a few
  scattered accents on an empty page.

- **`<PdfViewer>` is reused for the preview, and that is not a policy contradiction.** It
  was written for module materials, whose rule is "never handed over" — but the viewer is
  neutral machinery for drawing a PDF onto a canvas. The policy lives in the route's
  `Content-Disposition` and in whether a download button sits beside it. Here both say the
  opposite.

### Notifications (migration 0025) and certificate delivery (0024)

- **Certificate fulfilment is tracked now, and the fix was a column, not a button.**
  `certificates.delivered_at` + `delivered_by` (0024). `requested_delivery` stays the
  _student's_ flag, written only through `/api/certificates/:id/request-delivery`;
  `delivered_at` is the admin's answer, written only through
  `PATCH /api/admin/certificates/:id`. Two halves of one exchange, two endpoints, two
  different people — one schema covering both would let either write the other's column.

  A timestamp rather than a boolean because "when" is the question an admin chasing a
  complaint actually has, and a nullable timestamp answers both. `deliveryStatus()` now
  takes `(requested, deliveredAt)` and has three states; **"Poslato" is checked first**,
  because `requested_delivery` stays true after fulfilment and testing it first would
  leave every posted certificate reading as still pending.

  `requireAdmin`, unlike the GET beside it — posting something physical has no course
  scope. Reversible on purpose (`delivered: false`): mis-marking a row is an ordinary
  slip, and unlike approving a submission there is no reason to make it final.

- **The notification catalogue is the single source of truth**
  (`src/lib/notifications/catalog.ts`). Its keys are typed as the generated
  `notification_type`, so a missing or invented entry fails to compile. It carries the
  Bosnian label, the description, the settings-screen group, and `audience` — which is a
  **UI filter, not a guard**: it stops a student being shown a switch for
  `purchase_requested`, which no student is ever sent. Recipients are decided at the call
  site; the database is what guarantees a row only ever reaches its own `user_id`.

  Adding a type = a migration for the enum value (`ALTER TYPE … ADD VALUE` must be alone
  in its file), an entry in the catalogue, and a `notifyAfterResponse` call.

- **Delivery runs in `after()`, and cannot fail the request that triggered it.**
  `notifyAfterResponse` (`src/lib/services/notifications.ts`) schedules the work with
  `after()` from `next/server`, so it happens once the response is already sent. Two
  reasons, both load-bearing: approving a purchase should not wait on an SMTP round trip,
  and a notification is a side effect of an action that **has already succeeded** — if
  Resend is down, a throw here would turn a completed approval into a 500 and invite the
  admin to press the button again. Everything inside is caught and logged; the failure
  mode is a missing notification, not a failed mutation.

- **`notifications` has no INSERT or UPDATE policy, deliberately.** INSERT is service-role
  only because a notification is always something the system decided to say. UPDATE is
  service-role only for the reason this project keeps rediscovering: **a policy grants a
  whole row, never a column.** "Mark as read" writes `read_at`, but a policy permitting it
  would equally permit rewriting `title` and `body` through PostgREST — turning the record
  of what someone was told into whatever they would rather it had said. So
  `PATCH /api/notifications/:id/read` checks ownership with the caller's own client and
  writes with the service role, exactly like `PATCH /api/messages/:id`.

  `notification_preferences` is the opposite case and gets ordinary policies: the whole row
  _is_ the user's to set, and `with check (user_id = auth.uid())` is the only rule needed.
  Verified against PostgREST directly, not just through the routes: a signed-in student
  cannot rewrite a notification (0 rows), forge one (42501), or write another user's
  preferences (42501).

- **`notification_preferences` is sparse, and absence means "on".** A row exists only once
  someone changes a switch. That avoids backfilling every user × every type, avoids a
  trigger to seed rows for new users, and makes adding a type a one-line enum change
  instead of a data migration. The cost is that the read side must merge — so
  `GET /api/notification-preferences` returns the **complete matrix** with defaults filled
  in, and `mergeWithDefaults` is the one function that knows the rule. A screen forced to
  treat a missing row as `true` would be one refactor away from defaulting people to
  silence.

  PATCH merges before upserting for the same reason `applyModuleProgress` does a
  read-modify-write: an upsert writes whole rows, so sending only `email_enabled` would
  reset `in_app_enabled` to its column default.

- **Two channels, decided independently, and in-app can be switched off too.** It is
  tempting to make the bell mandatory, but a switch that refuses is worse than no switch,
  and nothing is actually lost — the underlying record is still on its own screen.

- **The sender is never notified, and a decision sends two notifications.** `notifyThread`
  in the messages route filters the sender out of the recipients (which also covers an
  admin who is both reviewer and sender). A status change additionally notifies the
  student with `submission_needs_revision` / `submission_approved` — separate from the
  message notification on purpose: they are different facts, carry different preference
  switches, and someone who muted thread chatter should still hear that their work was
  accepted. `previousStatus` is compared, not just read, so re-selecting the status a
  thread already has is not announced.

- **`certificate_issued` is notified inside `maybeIssueCertificate`, not at the call
  sites.** Two routes finish a course (the last quiz, the last task approval), and only
  that function distinguishes actually issuing from the idempotent no-op — which is
  exactly the distinction that must not be announced twice. Same reasoning as putting the
  staff test inside `owns_course()`.

- **Admin-directed notifications go to admins only, never "all staff".** A teacher may
  _read_ the purchase requests on their own course but cannot act on them, and a
  notification you can do nothing about is noise. `courseReviewerIds()` is the other
  helper — admins plus the owning teacher — and it drops the owner if they are no longer
  staff or are deactivated, mirroring `can_review_submission()`.

- **Polling, not realtime.** The badge asks `?unread=true&pageSize=1` and reads
  `meta.total` — the project's standing answer to "I need a count, not rows", which is why
  there is no count endpoint; `notifications_unread_idx` is what makes it cheap. Refetches
  every 60s and on window focus, which is what actually makes it feel quick. Supabase
  realtime would work, but a websocket per signed-in tab is a connection to keep alive and
  re-authenticate for latency nobody would notice on "an admin got round to approving your
  purchase".

- **Opening a notification marks it read; opening the bell does not.** Marking everything
  read on open would clear the badge for things nobody looked at. There is a separate
  explicit "mark all read". Marking read twice keeps the original timestamp — when you
  _first_ saw it is the interesting fact.

- **Notification text is denormalised on purpose.** A notification records what someone was
  told at the time, so it must not rewrite itself when a course is renamed. Consequently
  `link` may point at something since deleted, and the UI has to tolerate a 404 there.

- **A fifth route group, `(account)`, for pages every signed-in role shares.** Same rule as
  §3: **groups are decided by chrome.** `/notifications` and `/settings/notifications`
  belong to admins, teachers and students alike, so they fit neither the `(admin)` shell
  (a sidebar of things a student may not see) nor `(student)`. The alternative was a copy
  of each page in both, and two copies of a settings screen drift. `proxy.ts` gates
  `/notifications` and `/settings` as _protected_ but **not** admin-only — that pair of
  lists is exactly the distinction.

- **Email is fully wired against a Resend account that does not exist yet.** With
  `RESEND_API_KEY` or `EMAIL_FROM` missing, `sendEmail` logs one line and returns
  `{ status: 'skipped' }` — it never throws. `isEmailConfigured` rides along on
  `GET /api/notification-preferences` as `meta.email_configured`, so the settings screen
  says plainly that mail is not live rather than offering a toggle that quietly does
  nothing. The same short-circuit keeps development from emailing real students while
  someone clicks around the seeded data.

  The templates are hand-written HTML with inline styles and a plain-text twin. That is
  not laziness: email clients are not browsers (Outlook renders with Word, Gmail strips
  `<style>` in places), so the app's theme cannot apply, and a HTML-only message looks
  like bulk mail to a spam filter. Every interpolated value is escaped — course names and
  message excerpts are user-supplied.

  **Note for whoever plugs in the key:** the seeded admin's address is a real inbox. Probe
  against the seeded test accounts only, or a live run will actually email someone.

- **`displayFileName` / `formatRelativeTime` live in the shared libs, not in a component.**
  `formatRelativeTime` uses `Intl.RelativeTimeFormat`, which knows the plural
  forms — hand-rolling it with `pluralBs` would re-derive rules the platform already has.
  It falls back to an absolute date past a week, where "prije 43 dana" stops being easier
  than reading the date.

### Certificates are private (reversal of the public-verification design)

- **`/certificates/[id]` and its two endpoints are signed-in only.** They were briefly
  public — an unauthenticated verification lookup returning a fixed four-field payload so
  an employer could check a number. The project owner reversed that: a certificate is
  visible to the student it belongs to, any admin, and the teacher who owns the course.

  That trio is exactly `certificates_select_own_admin_or_course_owner` (0017), so the
  routes dropped the service-role client and run on the caller's own. RLS _is_ the access
  control; a certificate that is not yours 404s, deliberately indistinguishable from one
  that does not exist. The page moved from `(marketing)` to `(account)`, and
  `/certificates` joined `PROTECTED_PREFIXES`.

  Two simplifications fell out: the response can now carry the whole row (it could not
  while public), so `useOwnedCertificate` — which existed only to answer "is this mine?"
  from a separate list query — is gone, and the page reads `student_id` directly.

  **Consequence, accepted:** nobody outside those three can verify a certificate. The
  `readable_id` scheme was designed for exactly that and is now just an address. Restoring
  verification means a _separate_, deliberately minimal public endpoint — not loosening
  this one.

### Public certificate check (`/provjera-certifikata`) — number **and** surname

- **Verification is back, as the separate endpoint the note above called for.**
  `POST /api/certificates/verify` returns four facts (number, name, course, date) and
  nothing else; `/certificates/[id]` and its GET stay private and unchanged.

- **The number alone is not enough, because numbers are sequential.** `CERT-YYYY-NNNN`
  comes from a sequence, so a number-only lookup would let anyone walk the range and
  harvest every graduate's name and course. A match needs the holder's surname too —
  what an employer reading a CV already has. Chosen over adding a random suffix to new
  numbers, which would have left every already-issued (possibly printed) certificate
  enumerable or forced a renumbering.

- **Matching rules live in `src/lib/certificateVerification.ts`**, shared by the route,
  the form and the share link. Diacritics fold (`Jovanovic` matches `Jovanović`, `đ` ↔
  `dj`), hyphens are word breaks, and any run of words _after the first_ counts as a
  surname — so both halves of a double-barrelled name work. The first word alone (a given
  name) never matches.

- **A miss is one answer.** Unknown number, wrong surname and malformed number all return
  the same 404 text, so a probe cannot learn that a number exists. Ten misses per IP per
  15 minutes, then 429; successful checks are not counted. The limiter
  (`src/lib/api/rateLimit.ts`) is **in-memory, so best effort** on serverless — per
  instance, reset on cold start. Move it to shared storage if it ever needs to be a
  guarantee.

- **POST, not GET**, so a surname does not end up in access logs. The page itself accepts
  `?broj=…&prezime=…`, prefills and auto-runs — that is the link the student copies from
  their own certificate page ("Provjera za poslodavce") to put on a CV. Publishing it is
  their choice.

- Service-role client, because `certificates` grants `anon` nothing — the route _is_ the
  access control, per the §6 rule.

- **The certificate PDF carries a QR code to the check**, prefilled with number and
  surname, drawn as vector squares (`qrcode` for the matrix, pdf-lib rectangles) above the
  PROVJERA footer column; the column prints the short `…/provjera-certifikata`. Before this
  the footer linked to `/certificates/{id}` — private since the reversal, so a stranger
  following it met a login form. Verified by rasterising with pdfjs + `@napi-rs/canvas` and
  decoding the QR from the image with `jsqr`, at 2× and 1× scale, including a long
  hyphenated name with `Đ ć Š`.

### Task-brief attachments are downloadable (`/api/task-files/:id/content`)

- The near-twin of `/api/module-files/:id/content` with the opposite ending. Same private
  bucket, same `assertModuleAccess`, same service-role stream — but
  `Content-Disposition: attachment`, because a task file is a **working document** ("start
  from the attached spreadsheet") while a module material is protected reading. That is
  the `<TaskFiles>` / `<ModuleMaterials>` split expressed at the API. Until this existed
  the student screen showed "Preuzimanje uskoro" beside every attachment.

- Content type comes from the stored object rather than being hard-coded, since task files
  may be any of `ACCEPTED_TASK_FILE_TYPES` — unlike module materials, which are PDF-only.

### An admin may reassign a course to any teacher

- `owner_id` is now in `updateCourseSchema`, surfaced as `<CourseOwnerSection>` on the edit
  page, **admin only**. No service-role escalation was needed:
  `guard_course_privileged_columns()` already exempts `is_admin()`, exactly as it does for
  `published`. The route checks the role as well, so a teacher gets a sentence rather than
  a bare 42501 — the trigger remains the guarantee.

- Outside `<CourseForm>`, beside `<CourseDeleteSection>`, for the same reason: it ignores
  every value in the form and has a different audience.

- **Ownerless is a real state and the UI says so.** `owner_id` is `ON DELETE SET NULL`, so
  deleting a teacher strands their courses with no author. The section warns about that
  case and about a deactivated owner, and deactivated teachers stay in the dropdown —
  hiding them would make the current owner vanish from the control meant to explain the
  problem.

- **`courseSchema` never declared `owner_id`.** The column was always in the payload
  (`select('*')`); the schema simply omitted it, so every typed caller was blind to it.
  Declaring it changed nothing about what the API sends.

### Error and 404 boundaries for everyone

- `app/error.tsx` (everything without a nearer boundary), `app/not-found.tsx`,
  `(admin)/admin/not-found.tsx`, and `app/global-error.tsx`. `<RouteError>` is the shared
  body — boundaries must be Client Components at fixed paths, so the files are thin and
  the forty lines live once.

- **`global-error.tsx` cannot use MUI, the theme, or the query client.** It fires when the
  _root layout_ threw, so its providers never mounted; it renders its own `<html>`/`<body>`
  with inline styles, and must stay that way however tempting it looks to prettify. Its
  plain `<a href="/">` carries an eslint-disable on purpose: a `<Link>` would attempt a
  client navigation through the tree that just failed.

- `<html lang="bs">` — the document said `en`, then `sr`; the UI is Bosnian.

### Per-course view for staff (`/admin/courses/[id]`)

- A course's landing page is now an overview — enrolment, completion, pending submissions,
  and per-student progress — with editing one click away rather than the other way round.
  Staff open a course to look far more often than to change it.

- **`GET /api/admin/courses/:id/stats` must use the service role, and that is the point.**
  `module_progress` grants staff nothing at all — students may read their own rows and
  nobody else can — so a teacher's own client cannot see progress on their own course.
  That is why this is an endpoint rather than something assembled client-side, and why
  `assertCanAuthorCourse` above it is doing real work.

- Counting happens in JavaScript over a handful of indexed reads. Honest at a course's scale; if
  one ever has thousands of students this wants to be a view or an RPC, and the signature
  would not change.

- The stat cards link into the submissions and purchases queues **scoped by `?courseId`**,
  which meant teaching those two lists to read it from the URL. A link that promised
  filtering and delivered everything would have been worse than no link.

### Quiz attempts are recorded (migration 0041)

- **The contract requires staff to see quiz results**, and until 0041 there were none:
  the attempt route computed a score, returned it and threw it away, leaving only
  `module_progress.quiz_done` — and only on a pass. Every attempt, pass or fail, is now a
  `quiz_attempts` row, and `/admin/courses/[id]` shows a polaznik × quiz table
  (`<QuizResultsTable>`) to the admin and the owning teacher.

- **The row is immutable and has no write policy.** One SELECT policy (own rows); no
  INSERT/UPDATE/DELETE for anyone, because a score must never be writable by the student
  it describes. The attempt route inserts with the service role, after scoring and
  **before** progress is written, and an insert failure fails the request — the record
  is the point. Staff read through `GET /api/admin/courses/:id/stats` on the service
  role, exactly like `module_progress`. No `updated_at`, so no `set_updated_at()` trigger.

- **`quiz_id` is `ON DELETE SET NULL`**, so deleting and rebuilding a quiz keeps the
  history; `module_id` and `student_id` cascade. `passing_score` is a snapshot — the
  threshold that decided `passed` then, not whatever the quiz says now.

- **Passes from before 0041 have no score and cannot be backfilled.** The stats endpoint
  computes `passed` as _any attempt passed **or** `quiz_done`_, so such a student arrives
  as passed with `attempts: 0` and `best_score: null`, and the table says "Položen · bez
  evidencije bodova". Never render that case as "not attempted".

### Purchases carry a payment reference (migration 0028)

- **Payment happens outside the system, and nothing joined the two halves.** A student
  requests access, transfers the money by some other means, and an admin approves once it
  arrives — but an admin looking at a bank statement beside a list of pending requests had
  only a name and an amount to match on, which collides the moment two people buy the same
  course.

- `purchases.readable_id` (`UPL-YYYY-NNNN`) is what the student quotes on the transfer and
  what the admin searches for. Same scheme and same reasoning as
  `certificates.readable_id`: a string a person reads off a screen and types into a bank
  form has to survive being written down.

- **It is unique across denied rows too.** The partial index from 0009 lets a denied
  request be re-submitted, and the replacement gets its own reference rather than reusing
  a number that may already sit on a statement. Verified: re-requesting after a denial
  produces a new one.

- Added in three steps (nullable → backfill → not null + default + unique) rather than one.
  A column with a _volatile_ default does get a distinct value per existing row, because
  Postgres skips its usual constant-default shortcut and rewrites the table — but relying
  on that is a subtlety nobody should need to know when reading the migration later.

- **`search` on `/api/admin/purchases` now means the reference.** It is the only free-text
  handle a purchase row has, and reconciling a payment is the job that page exists for.
  The list also gained a search box, which it did not have before.

- Surfaced in four places, all of which are the moment somebody needs it: the course
  purchase panel right after requesting (taken from the create response, so it is on
  screen before the list refetches), the student dashboard's pending requests, the admin
  list and detail, and the `purchase_requested` notification body — so an admin can
  reconcile from the email without opening the app.

  **Note on bank compatibility:** the reference contains letters. Some banking forms
  accept only digits in a "poziv na broj" field. If that turns out to matter, the fix is
  one line in `next_purchase_readable_id()` — drop the prefix and keep the sequence — plus
  a decision about references already issued.

### Support issues (migration 0026/0027)

- A channel between any signed-in user and the admins, modelled on
  `task_submissions` / `task_messages` because it is the same shape: a record with a status
  and a thread beneath it.

- **The authorization is deliberately narrower than the submission equivalent.**
  `can_review_submission()` admits the owning teacher; `issues` admits only the reporter
  and admins. An issue has no course and may well be _about_ a teacher. Widening it later
  is a policy change; leaking it now would not be undoable.

- **Closing is not final, and that is the opposite of approving a submission.** An approved
  submission is sealed because a decision and its transcript must agree. "Closed" on an
  issue is only the admin's belief that it is dealt with, and the person best placed to
  disagree is the one who raised it — so a reporter's reply **re-opens it automatically**.
  A support channel that cannot be re-opened just teaches people to file a second ticket.
  An admin replying to a closed issue must say what should happen to it (409 otherwise).

- A reporter re-opening their own issue goes through the service role: `issues` grants
  UPDATE to admins only, and the `issue` lookup above it — already RLS-scoped to them — is
  the ownership check.

- One endpoint serves both sides, with RLS deciding scope, so `/api/issues` is "my issues"
  for a user and the whole queue for an admin. There is no `useAdminIssues` twin.

### The landing page is a stack of bands (`<Section>`)

- **It was a single column of `<Container>`s separated by hairline `<Divider>`s.** Every
  section therefore sat on the same background at the same width with the same weight, so
  the page read as one long document rather than as a sequence of distinct things — and a
  visitor scrolling it had nothing to orient by. `<Section>` gives a section a surface of
  its own and the full width of the viewport to put it on.

- **Tones alternate, and that is the whole mechanism**: plain → tint → paper → plain →
  paper → plain → brand. `plain` lets the page background through, `paper` is white with a
  hairline border, `tint` is a faint wash of the brand colour (used once, on the stats
  strip), `brand` is the gradient (used once, on the closing CTA). Adding a section in the
  middle means picking the tone its neighbours do not have. There are no dividers between
  sections any more — the edge of a band already separates it from the next one.

- **`marketingGutter.ts` exists because a band has to cancel the layout's padding.**
  `(marketing)/layout.tsx` pads `<main>` so ordinary public pages keep clear of the
  viewport edge; a full-width band must undo exactly that, and a negative margin only
  works while the two numbers agree. `MARKETING_GUTTER` and `MARKETING_BLEED` are written
  once and imported by both, so changing the gutter moves the bands with it. `<Hero>`
  bleeds directly rather than through `<Section>` — it is the one section whose surface is
  a photograph rather than a colour.

  `flushTop` / `flushBottom` additionally cancel the vertical padding, for the hero (which
  butts against the app bar) and the CTA. The 64px between the CTA and the footer is the
  footer's own `mt: 8` and is deliberately left alone: reaching across to cancel it would
  couple the landing page to shared chrome for a gap that reads fine as a breath.

- **`grey.50` was invisible and is gone.** The stats strip was painted `grey.50` (#fafafa)
  on a `background.default` page (#f7f8fa) — the same colour to any eye — and with only
  `pt` set, the band ended flush against the bottom of its labels. It is the `tint` band
  now, with hairline rules between the four figures.

- **Gradients are written as literal CSS variables**, the way `theme.ts` writes
  `var(--mui-palette-divider)`. With `cssVariables` on, `theme.palette.primary.main` is
  itself a `var(--…)` reference, so `alpha()` cannot parse it, and `theme.vars` is typed as
  possibly-undefined so a callback needs a non-null assertion to compile. The
  `--mui-palette-*-mainChannel` tokens exist for the alpha case. `secondary` is a stop past
  100% rather than half the gradient: a band that spends as much width on the secondary as on
  the primary stops reading as this product's colour and starts reading as a stock gradient.

- **`<Reveal>` is the scroll animation, and it hides nothing.** Same shape as
  `<AnimatedNumber>` — an `IntersectionObserver` that disconnects on the first hit, so
  nothing re-plays on the way back up. Only `opacity` and `transform` differ before the
  reveal, so the copy is in the server HTML either way (verified by grepping the raw
  response). Two safety nets: `prefers-reduced-motion` skips it in CSS, and a 1s timeout
  reveals regardless, so a browser without `IntersectionObserver` cannot leave a section
  invisible. Verified in headless Chrome: 22 reveals, none still faded after a scroll to
  the bottom; under emulated `prefers-reduced-motion: reduce`, 101 below-fold elements with
  0 faded and 0 transformed.

- **`<WhyUs>`'s four blurbs became tiles**, replacing two absolutely-positioned dividers
  laid across the grid at 50%. Those only line up while both rows happen to be the same
  height — one description wrapping to an extra line puts a rule through text. The tiles
  also give each blurb somewhere to put an icon, which is the actual gain: this is the one
  section a visitor scans rather than reads.

- **The FAQ answers stay open, and the panel beside them is sticky.** Five short answers
  where the questions are what a hesitant visitor is scanning for; collapsing them would
  hide the reassurance behind a click and take the text out of the first thing a crawler
  reads. The panel had `height: '50%'` — half of whatever the row happened to be, a number
  with no meaning — and now sizes to its content.

- **The closing CTA has one primary action, not two equal ones.** Both buttons were
  outlined, which made the banner ask a question instead of making a request. The solid
  white button is the ask; the ghost button is the escape hatch.

- **`<CourseCard>`'s hover lives in the component, not at the call site**, because it is
  feedback about the card being a link — true of every grid it appears in, admin included.
  `transform` is dropped under `prefers-reduced-motion`; the border colour is not, since a
  colour shift is not motion and it is the half carrying the meaning.

### Public pages

- Landing, blog index, blog post, terms, privacy, contact — plus `<PublicFooter />` in the
  marketing layout, which is what makes the legal pages reachable at all.

- **`/` was a `redirect('/login')`.** A visitor typing the domain got a login form and no
  route to the catalogue that had been public all along. It is now a real landing page:
  placeholder copy, but a finished structure.

- **Marketing copy may only promise what the product does.** A review found the landing
  page promising card payment and invoices, a final exam, an assistant who reviews tasks,
  free intro lessons, accreditations and partners, and a shareable certificate — none of
  which exist. The true version, which new copy must not contradict: payment is a bank
  transfer with a reference, approved by an admin; a free course is approved too, with no
  payment wording; a certificate is issued when the last module is done (quiz passed,
  task accepted, or a content-only module marked done); the owning teacher reviews tasks;
  a stranger can only verify a certificate with its number **and** the holder's surname.
  Footer social links stay empty until real profile URLs exist.

- **`<DraftPage>` is not `<PlaceholderPage>`.** The admin one listed _engineering_ work
  still to do. These pages are not waiting on code — route, chrome and footer link are
  finished — they are waiting on **copy**, which is someone else's job, so the notice says
  that. It matters most for the legal pages: terms with invented boilerplate would be worse
  than terms that admit they are unwritten. `sections` sketches the intended outline.

- ~~**The blog is a typed array in `src/lib/blog.ts`, not a table.**~~ **Reversed** — see
  "The blog lives in the database" below. The premise was that publishing should be a code
  review; in practice the people writing posts are not the people with commit access.

- **`BlogPost` is deliberately minimal**: `slug`, `title`, `excerpt`, `publishedAt`,
  `image?` (`{ src, alt }`), `category?` and `content` — the same fields survived the move
  into `blog_posts`. Author, tags, draft flag and an seo override block were cut by the
  project owner — **those are workflow features, and there is no workflow.** A post is live
  the moment it is saved. `excerpt` is the one field to resist trimming: it is the meta
  description as well as the card summary. As with `courses.slug`, **a published slug must
  never change.**

- **`<MarkdownContent>` renders it, as a Server Component.** The blog exists to be
  crawled, so the article is parsed on the server and is in the initial HTML rather than
  assembled after hydration — verified by grepping the raw response, which is the only way
  to tell that apart from a client render. The same component renders the legal pages and
  the admin editor's preview.

- **`image` is an object, not a URL string, because `alt` is not optional** — it is both
  the accessible name and how the image itself gets indexed. The table enforces it
  (`blog_posts_image_alt_check`).

### The blog lives in the database (migration 0035)

- `blog_posts`, managed at `/admin/blog` (list → `/new` / `/{id}`), **admin only** — the
  blog speaks for the platform, not for a course author. Public SELECT, admin-only writes.
  The 15 posts from the old array were copied in by the migration.

- **The public pages stay static (ISR).** They read through `createPublicClient()` in
  `src/lib/server/blog.ts`, so no cookies and no dynamic rendering. Every admin write calls
  `revalidateBlog(...slugs)`; `revalidate = 3600` is only the fallback for edits made
  straight in the database. **The literal `/blog/{slug}` paths must be revalidated** —
  `revalidatePath('/blog/[slug]', 'page')` alone was measured to leave an edited post
  serving its old HTML. PATCH reads the old slug first, so a slug change clears both URLs.

- **Order is `published_at desc`.** Array order used to be display order, and the array was
  oldest-first, so the featured post on `/blog` changed from the oldest to the newest when
  this shipped. A future date sorts a post to the top; it does **not** schedule it.

- **The slug works like a course slug** — `blog_posts_set_slug` derives it from the title
  on insert, never on rename, and `''` regenerates it. Not accepted on create; editable on
  the edit page with the same warning.

- **Images: `blog-images/{post_id}/…`, a public bucket.** Cover and pasted inline images
  share the folder, so DELETE empties it (best effort, after the row is gone). The create
  page generates the post id with `crypto.randomUUID()` and sends it in the POST, so images
  pasted into an unsaved post already have their folder, and the cover can be uploaded
  _before_ the insert — the edit-page order, where a failed upload saves nothing. Cost:
  an abandoned draft leaves images under an id no row has.

- **`image_path` holds two kinds of value.** Migrated posts point at `public/images/blog/…`
  (root-relative); uploads are bucket paths. `blogImageUrl()` tells them apart by the
  leading slash. Don't delete `public/images/blog/` while rows reference it.

- **Unknown and deleted slugs are a soft 404** (200 + `noindex`), like `/courses/[slug]`.
  `dynamicParams = false` was what made them real 404s, and it cannot survive posts being
  dynamic. Removing `[slug]/loading.tsx` does not help — `/blog/loading.tsx` also wraps the
  segment. A real status would need a database read in `proxy.ts` on every blog request.

### Revoking access to a course (migration 0038)

- **An approved purchase can be revoked, and `revoked` is its own status.** Reusing
  `denied` would have worked mechanically, but a denied request was never honoured while
  a revoked one was approved — usually paid — first. An admin reconciling `readable_id`
  against a bank statement must be able to tell those apart.

- **The legal moves are a table in the route** (`PURCHASE_TRANSITIONS`):
  requested → approved | denied, approved → revoked, revoked → approved ("Vrati
  pristup", so a mis-click is undoable). Anything else is 409 — which also stops a
  repeated approve from re-sending "access granted". The update is conditioned on the
  status just read, so two admins acting at once cannot both succeed.

- **Revoking changes nothing but the status.** Every gate tests `status = 'approved'`, so
  access ends on the student's next request; progress, submissions and certificates
  survive, which is what lets a restore resume where they were. The student is told
  (`purchase_revoked`, its own switch in settings).

- **A revoked student may ask again**, like a denied one — the 0009 unique index covers
  only `requested`/`approved`, and the new request still needs an admin. Restoring the
  old row while a newer request is open would trip that index, so the route 409s with a
  sentence instead.

- The actions sit in `<PurchaseActions>`, so they appear on the purchases queue, the
  purchase detail page, and the purchases table on `/admin/users/{id}`.

- **Renaming and deactivating a user already existed** (`UserFormDialog`,
  `UserAccountActions`) — see "Admin users page is editable" above. Deactivation blocks
  the whole account; revoking is the per-course tool.

- **Self-service account editing.** No changing your own name, email or password while
  signed in — the project owner's call. Password recovery remains the signed-out
  forgot-password flow; an admin can rename or re-role someone from `/admin/users/[id]`.

### One top bar for every signed-in page (`<AppHeader />`)

- **There were four.** The admin shell had its own, the student layout defined one inline,
  the account pages had `<AccountHeader>`, and `<PublicHeader>` had a signed-in variant.
  They carried different links in a different order and showed the identity three different
  ways, so moving between sections read as moving between applications.

- `<AppHeader />` replaces all of them. **What it contains never varies by page** — only
  where the links point varies, and that is decided by role. `AccountHeader`,
  `AdminUserMenu` and `LogoutButton` were deleted, not left behind.

- **The two roles are not identical, deliberately.** A student gets two links — their hub
  and their courses — because everything else they own (purchases, certificates, issues) is
  reached _from_ the hub, and repeating those in the bar would be the same destinations
  twice. Staff get three: control panel, the courses they manage, and the issue queue,
  which has no other entry point in their shell.

- **The bell is the notifications entry**, rather than a link beside it. It carries the
  unread badge and opens the recent list with a way through to the full page; a separate
  link would be a second route to the same place carrying less information.

- **`<PublicHeader>` now only handles strangers.** A signed-in visitor on a public page
  gets `<AppHeader />` like anywhere else — the chrome should not change because the page
  underneath happens to be public. What is left is the sign-in/register bar, which is the
  genuinely different case: no name, no role, nothing to sign out of.

  It still renders a skeleton while the session resolves. That is not indecision — the
  session is read on the client, so painting "Prijavi se" first would make a signed-in
  visitor watch the header flip to their own name on every public page load.

- ~~The admin bar duplicates two of the sidebar's links.~~ **Superseded** by the rule
  below — in practice links were shown on public pages only, so the same student saw
  links on `/courses`, none on `/dashboard`, none on `/notifications`.

- **One rule for the bar's links: always show the role's top-level destinations, unless
  a sidebar on the same screen already lists them.** Student: Kontrolna tabla · Moji
  kursevi · Katalog. Staff: Kontrolna tabla · Kursevi · Katalog. The only exception is
  `<AdminShell>` (`variant="shell"`), whose sidebar is that list in full; there the bar
  shows the logo only below `md`, and the drawer toggle sits in its `leading` slot (it
  used to be overlaid from a wrapper Box, which also stopped the sticky bar sticking).

- **Signed-in visitors never get the marketing links** (Početna, Blog, Kontakt) — those
  are in the footer of every public page. "Katalog" is the one public destination a
  signed-in user needs, so it is a role link. It highlights on `/courses` exactly, since
  module pages sit under `/courses/…` too. This is a quiet nav link, not the
  "Pregledaj kurseve" header button that was removed from student pages.

- **The role is shown by colour.** `roleChrome.ts`: admin bars tinted `secondary`
  (blue), teacher bars `primary` (teal) — the `USER_ROLE` pairing — plus a role chip
  beside the logo (`sm`+), and the admin sidebar's brand block carries the same tint so
  it reads as one band. Students get the plain bar: the tint marks the views where a
  click changes what other people see. The old "Admin"/"Predavač" overline in the
  sidebar is gone.

- **The account menu opens from an avatar + chevron** — a bare name read as a label, not
  a button. It holds everything about _this account_: Podrška (admin → `/admin/issues`,
  everyone else → `/issues`), Podešavanja, Odjavi se; below `md` the role links join it.

### The student dashboard is a hub, not a wall

- `/dashboard` used to stack enrolments, pending requests and certificates on one page.
  Each of those grows independently, so a student with a dozen courses had a screen they
  scrolled in order to _navigate_ — and none of the three sections had a URL, so nothing
  could be linked or bookmarked.

- Each is now its own page — `/dashboard/courses`, `/dashboard/purchases`,
  `/dashboard/certificates` — with `/issues` as the fourth destination. They nest under
  `/dashboard`, so `proxy.ts` already protects them and no prefix was added.

- **The hub's counts are the point.** Four identical cards tell you nothing; "2 zahteva
  čeka" versus "nema zahteva na čekanju" is what decides whether you click. Each tile runs
  its own `pageSize: 1` query and reads `meta.total` — the standing answer to needing a
  count rather than rows.

- **"Pregledaj kurseve" appears exactly once**, as a filled tile above the grid. It used to
  sit in the header of every student page, where it was noise on the four screens you did
  not open to go shopping. It is styled against the other cards on purpose: it is the only
  one leading _out_ of the student's own material rather than into it.

- **Denied purchases appear on the purchases page but never did on the dashboard.** On a
  home screen a rejected row is a standing reminder with no action attached; on the page
  that exists to _be_ the history, omitting them would be the wrong answer to "what
  happened to that one". The payment reference shows only while a request is still
  `requested` — after approval it has done its job, and on a denied row it would invite a
  transfer nobody will honour.

- **Notifications deep-link past the hub.** A submission reply now points at
  `/courses/{slug}/modules/{id}/task` rather than `/dashboard`: being told your work was
  reviewed and then landing on a menu is a step for no reason. It falls back to
  `/dashboard/courses` if the course has since been deleted.

### Filter selects: `<FilterSelect>`, and the empty-value label trap

- These filters use `''` as the sentinel for "no filter" — `useListParams` drops empty
  values so the param is never sent. That is right on the data side and **wrong for the
  label**: MUI decides whether a floating label shrinks with `isFilled()`, which is

  ```js
  hasValue(obj.value) && obj.value !== '';
  ```

  so `''` counts as empty. The label stayed full-size and un-notched, sitting directly on
  top of the "Svi statusi" the Select was rendering underneath — which reads as a blank or
  broken field.

- `<FilterSelect>` forces `slotProps={{ inputLabel: { shrink: true } }}` and owns the "all"
  option. Nine list pages use it; no page hand-rolls `<MenuItem value="">` any more.

- **The sentinel was not changed to `'all'`**, which would also dodge the shrink rule.
  Every list page would then have to translate `'all'` back into "omit this param", and
  `useListParams` would have to learn a magic string. The empty value is the honest
  representation of "no filter" — the label just needed telling.

### The UI language is Bosnian (ijekavian)

- **Every user-facing string is Bosnian, ijekavian, Latin script.** It had been Serbian
  ekavian throughout, with one accidental ijekavian line on the login page. That single
  inconsistency is what surfaced the question; the project owner's answer was to move the
  whole UI to Bosnian rather than to fix the one line.

- **The jat reflex is not a find-and-replace, and the trap is that it is _two_ reflexes.**
  The same historical vowel comes out long (`ije`) or short (`je`) depending on the word,
  and noun/verb pairs from one root routinely split:

  |              | noun (short)         | verb (long)                 |
  | ------------ | -------------------- | --------------------------- |
  | izmjena      | **izmjena**, izmjene | **izmijeniti**, izmijenjen  |
  | promjena     | **promjena**         | **promijeniti**, promijenio |
  | obavještenje | **obavještenje**     | **obaviješten**             |
  | dodjela      | **dodjeljuje**       | **dodijeliti**, dodijeljen  |

  So a blanket `izmen` → `izmjen` produces the plausible-looking but wrong
  _izmjeniti_. The conversion ran longest-match-first for exactly this reason
  (`izmeniti` before `izmenjen` before `izmeni` before `izmen`), and the same ordering
  is what any future sweep needs.

- **Oblique cases can keep the short vowel where the nominative is long:**
  `vrijeme` but `vremena`, `vremenski`. Don't "fix" those to `vrijemena`.

- **Not every `pre-` is jat.** `pregled`, `prepiska`, `preuzimanje`, `predaja`, `prethodni`,
  `pretraga` are unchanged; only the standalone preposition `pre` → `prije`. A regex on
  `pre` rewrites half the admin UI into nonsense.

- **Future tense is written analytically.** Bosnian splits what Serbian fuses:
  `biće` → `bit će`, `javićemo` → `javit ćemo`, `poslaćemo` → `poslat ćemo`,
  `obavestićemo` → `obavijestit ćemo`. The negative stays fused — `neće` is correct.

- **Three changes are lexical rather than phonetic**, and are the ones most likely to be
  reintroduced by someone typing naturally: `sertifikat` → **certifikat**,
  `korišćenje` → **korištenje**, `takođe` → **također**. `uslov` → **uvjet** was also
  applied (both circulate in Bosnia; `uvjet` is the ijekavian-consistent form).

- **`LOCALE` is `bs-BA`, and the switch fixed a live bug rather than being cosmetic.**
  `Intl.RelativeTimeFormat('sr-BA')` renders in **Cyrillic** — every notification
  timestamp read `прије 5 минута`, the only Cyrillic in a Latin UI, and nobody had
  looked at that string since it was written. `sr-Latn-BA` fixes the script but still
  says `avgust` where Bosnian says `august`.

  The cost is date spacing: `06. 08. 2026.` rather than `06.08.2026.`. An earlier note in
  `format.ts` rejected `bs-BA` for precisely that. With the copy now Bosnian, the spaced
  form is the correct convention rather than a regression — so that note was reversed, not
  overlooked.

- **`pluralSr` → `pluralBs`.** The rule is identical for both, so this is a rename for
  honesty, not a behaviour change.

- **The T&C route moved with its copy**: `/uslovi-koriscenja` → `/uvjeti-koristenja`. A
  URL is an address and normally must not follow a rename (see the course-slug rule), but
  this page is an unpublished draft with no inbound links and one internal reference, and
  leaving a Serbian URL under a Bosnian UI would have baked the drift in. `/kontakt` and
  `/blog` are spelled identically in both and did not move.

- **Bosnian text did not introduce any character the certificate PDF could not already
  draw** — the vendored EB Garamond faces cover `č ć ž š đ`, which is why they were
  vendored. No new PDF risk, but re-verify by rasterising if the copy ever gains a
  character outside that set.

- **What is _not_ converted: the database.** Seeded course names, module titles and
  message bodies live in `scripts/seed.mjs`, which was converted — but rows already in
  the database still hold the old ekavian text. `npm run db:seed` refreshes them.
  Denormalised `notifications` rows are deliberately never rewritten (they record what
  someone was told at the time), so old notifications keep their ekavian wording forever.
  That is correct, and it is why a stray `zahtev` in an old notification body is not a bug.

### Second pass: Bosnian vocabulary, not just the jat reflex

- The ijekavian sweep fixed the vowel but left Serbian _words_. A second pass replaced
  them; these are the rules a new string must follow:

  | Serbian (gone)                                 | Bosnian (use)                                   |
  | ---------------------------------------------- | ----------------------------------------------- |
  | kurs, kursevi                                  | **obuka**, obuke (feminine — see below)         |
  | šta                                            | **što**                                         |
  | -isati / -ovati loanwords: generiše, registruj | **-irati**: generira, registriraj, konfiguriran |
  | poslat, izdat, dodat, predat, zadat            | **poslan, izdan, dodan, predan, zadan**         |
  | može da otvori, treba da uradi                 | **infinitive**: može otvoriti, treba uraditi    |
  | dobija, dobijaš                                | **dobiva, dobivaš**                             |
  | fajl                                           | **datoteka** (feminine)                         |
  | karakter (znak), poklapati se                  | **znak**, **podudarati se**                     |
  | Kontrolna tabla, Podešavanja                   | **Kontrolna ploča**, **Postavke**               |
  | otpremiti (upload)                             | **učitati**                                     |
  | strana (PDF page), procenat, cio broj          | **stranica**, **postotak**, **cijeli broj**     |

- **`kurs` → `obuka` changes gender, so it is never a find-and-replace.** Every adjective,
  participle and pronoun that agrees with it moves too: _Kurs nije pronađen_ → _Obuka nije
  pronađena_, _ovaj kurs … njemu_ → _ova obuka … njoj_, _Novi kurs_ → _Nova obuka_. The
  plural genitive is _obuka_, so `pluralBs(n, 'obuka', 'obuke', 'obuka')`. `publishStatus`
  says _Objavljena_ for the same reason. Code identifiers (`course`, `/courses`) stay
  English, per §7.

- **`poslat ćemo` is not a participle.** The analytic future (_poslat ćemo ti email_) is
  correct Bosnian and must survive any `poslat` → `poslan` sweep; only the standalone
  participle changes.

- **Kept on purpose:** `ko`/`niko` (standard Bosnian; `tko` would be Croatian), `tačan`,
  `historija`, `sedmica`, `Sačuvaj`, `nalog` (not `račun`, which also means _invoice_ on
  the payment screens).

- **A learner is a `polaznik`, never a `student`.** The project owner's call: the platform
  runs adult training, not university courses. Every form follows — polaznik / polaznika /
  polazniku / polaznici / polaznike / polaznicima — and it is masculine like `student`, so
  agreeing words do not change. The role label reads **Polaznik**. Only the copy moved:
  the role value is still `'student'`, as are `student_id`, `/components/student/` and
  every other identifier. A sweep must therefore go by line, never by blanket replace —
  a global one renames the `student:` key in `USER_ROLE` and breaks every role lookup.
  Notifications already sent and issue threads already in the database keep their old
  wording, the same as the ekavian ones.

- **Seed people have Bosnian names.** The students are now `lejla@` (Lejla Begović) and
  `emir@` (Emir Hadžić), the admin is Amra Kovačević. The seed still deletes the old
  `jovana@`/`nikola@` accounts so a re-seed leaves nothing orphaned.

- **The blog posts and legal texts were converted in both places.** The migration files
  (0034, 0035) now hold the Bosnian text, so a fresh database gets it. The linked database
  had already run both, so its rows were rewritten once by a one-off script, which only
  overwrote rows that were unchanged since they were seeded. 0034 and 0035 therefore no
  longer match byte-for-byte what originally ran; that is the only divergence.

- **Not converted, deliberately:** notification rows already sent (see above).

### "Prijava" was the wrong word for a support request

- _Prijava_ means both **a report** and **signing in**. The login page is
  literally titled "Prijava" and its button says "Prijavi se", so the support section and
  the auth flow were using the same word for unrelated things.

- The section is **"Podrška"**; one item in it is a **"zahtev"** (in full, "zahtev za
  podršku"). `ISSUE_STATUS` labels became masculine to agree — Otvoren / Odgovoren /
  Zatvoren.

- Renamed by explicit pairs, never a blanket replace: a global substitution would have
  rewritten the login copy, which is the collision being fixed. Everything still matching
  `prijav` is an inflection of _prijaviti se_, the login title, or the footer link to it.

- **Only the UI copy changed.** The table is still `issues`, the enum values are still
  `issue_opened` / `issue_reply` / `issue_closed`, and the routes are still `/issues` and
  `/admin/issues` — code identifiers stay English, per §7.

### Not every built page is reachable from the nav

The sidebar (`adminNav.ts`) only lists top-level sections. Course-scoped pages are
reached from the courses list row menu (`CourseActions`, the ⋮ button) — that is
the only in-app route to `/admin/courses/{id}/modules`. When you build a new
course-scoped page, add it there or it is URL-only.

### `set_updated_at()` requires an `updated_by` column — and fails only on UPDATE

- The shared trigger from 0002 does two things: `new.updated_at = now()` and, when
  `auth.uid()` is present, `new.updated_by = auth.uid()`. Attaching it to a table without
  that column creates fine and then raises **`record "new" has no field "updated_by"`** at
  runtime.

- **Two things hid this for six migrations.** It fires on UPDATE and never on INSERT, so
  the first write to any row succeeded; and the assignment is guarded by
  `if auth.uid() is not null`, so every write through the **service-role** client skipped
  it silently. `issues` (0026) is only ever written service-side, so it never bit.
  `notification_preferences` (0025) is written with the caller's own client — the row
  genuinely is the user's — so changing a notification switch worked the first time and
  **500'd the second time**. That was live.

- Found by `user_preferences` (0029) hitting it on its second write, then confirmed
  directly against the database with a signed-in JWT for all three tables before fixing.
  A probe that wrote once would have passed.

- 0031 adds `set_updated_at_only()` and 0032 moves all three tables onto it. **Use
  `set_updated_at()` when a row has several possible editors, and `set_updated_at_only()`
  when it has exactly one** — adding an `updated_by` that could only ever repeat the
  primary key would be the tail wagging the dog.

### Money and dates are formatted by hand, not by `Intl`

- `formatPrice` and `formatDate` used `Intl` with a `bs-BA` locale. That is correct _when
  the runtime has Bosnian locale data_ and silently wrong when it does not: a runtime
  missing `bs` falls back to its default, and an English fallback renders **`KM 123`**
  instead of `123 KM`, and `8/6/2026` instead of `06.08.2026.` — on some machines and not
  others, which is the worst way for a formatting bug to behave.

- Both are now built from parts in `format.ts`: `.` groups thousands, `,` separates
  decimals, the symbol goes last, and the date is `dd.mm.yyyy.`. No locale data involved,
  so every machine agrees. **Dates are `dd.mm.yyyy.` everywhere** — the spaced
  `06. 08. 2026.` that `bs-BA` produced is gone.

- `formatRelativeTime` was rebuilt on `pluralBs` for the same reason. `Intl.RelativeTimeFormat`
  was the most locale-fragile string in the app: `sr` renders it in Cyrillic and a missing
  `bs` renders it in English, and it is read dozens of times a day in the notification list.

- `Intl` is still right where a format is genuinely locale-dependent. It is not, when the
  product has one fixed answer.

### The empty-value select bug had a second half: `displayEmpty`

- Forcing `shrink` (documented above) moved the label off the value but left the control
  looking _empty_, because `isFilled()` gates more than the label. In `SelectInput`:

  ```js
  if (isFilled({ value }) || displayEmpty) { … computeDisplay = true … }
  ```

  With `value === ''` and no `displayEmpty`, `computeDisplay` never runs and MUI draws a
  **zero-width space** instead of the selected item's label. That is why choosing "Sve
  kategorije" left the field blank: the option was selected, it just had nothing on screen
  to say so.

- The two props are one fix and now travel together in `<FilterSelect>`, `<FormSelect>`
  (only when an empty option exists) and `<CourseOwnerSection>` — the last of which is the
  screen whose entire purpose is showing who owns a course, and which went blank the moment
  an admin picked "Bez predavača".

### Light/dark, in two layers

- The theme always defined both schemes; `ThemeRegistry` pinned it to light with
  `defaultMode="light" storageManager={null}`. Both are gone.

- **localStorage is the fast layer** (MUI's own, re-enabled by dropping `storageManager`),
  **the database is the durable one** (`user_preferences.theme`, applied by `<ThemeSync>`).
  The toggle repaints immediately and saves afterwards; a switch that waited on a round
  trip would feel broken, and if the save fails the local choice is deliberately kept —
  the click was honoured on this device, and only the _saving_ failed.

- `<ThemeSync>` applies a fetched value **once** (a ref guards it). Re-asserting on every
  render would fight the toggle: the query still holds the old value while the mutation is
  in flight, so the effect would snap the scheme back under the user's click.

- `InitColorSchemeScript` is the first child of `<body>` and `<html>` carries
  `suppressHydrationWarning`. Without the script a dark-scheme user gets a white flash on
  every full page load, because the server cannot know a choice that lives in localStorage;
  the attribute goes with it, since the script mutates `<html>` before React hydrates.

### Dark mode belongs to the platform; the website is always light

- **Public and auth pages are light for everyone, signed in or not.** Only the gated
  sections (`THEMED_PREFIXES`, the module/quiz/task pages) follow the user's scheme — plus
  `/courses` and `/courses/{slug}`, but **only for a signed-in viewer**, since a student
  browses between those and their modules. `src/theme/colorSchemeRules.ts` holds the rule
  (`followsUserScheme`), `<ColorSchemeScope />` and the first-paint script apply it.

- **Third revision of this rule.** By URL alone painted `/courses/{slug}` light for a
  dark-mode student between two modules; by viewer alone then darkened the whole marketing
  site and the login form for signed-in users, which the project owner found confusing —
  a dark landing page beside a light auth card read as two products. The current rule is
  the middle: themed by URL, with the course pages the one place the viewer matters.

- **The first-paint script reads the Supabase session cookie** (`sb-<ref>-auth-token`,
  JS-readable under `@supabase/ssr`), because it runs before React and the auth store exist.
  `<ColorSchemeScope>` uses the same cookie test while `/api/me` is loading, then the auth
  store. A stale cookie costs one paint in the wrong scheme, corrected once auth resolves.

- **The list is of _themed_ prefixes, not public ones, and that direction is the point.**
  Default-light means a new marketing page is correct by doing nothing; the opposite default
  would have every new public page quietly inherit somebody's dark mode until a person
  noticed. It mirrors `PROTECTED_PREFIXES` in `proxy.ts` but is deliberately a **separate**
  list, because the two questions differ in exactly one place: the module viewer, quiz and
  task pages live under the public `/courses/{slug}` URL and are gated by
  `checkModulePageAccess`, not by the proxy. The proxy cannot express "under `/modules` but
  not the course page" — a regex here can.

- **Scoping the light palette to `<body>` looks right and is not enough.** CSS variables
  inherit and portals are children of body, so a wrapper seems to cover everything. Measuring
  the generated stylesheet is what killed it: `.dark` declares **28 variables the light scheme
  never declares** — the 25 Paper elevation overlays plus `text-icon` and the two AppBar
  tokens — and `var(--mui-overlays-1)` is referenced by every elevated card on the catalogue.
  Worse, MUI's own components (AppBar, Avatar, FilledInput, OutlinedInput, Slider, StepButton)
  emit `applyStyles('dark')` branches, which compile to the selector `.dark &` — matched by
  the class on `<html>` and impossible to unmatch from further down the tree. Owning the class
  MUI itself uses leaves the document in exactly the state a genuine light session produces,
  with nothing to enumerate and nothing left to leak.

- **A `MutationObserver`, because effect order cannot be won.** `<html>`'s class belongs to
  MUI's provider, which re-asserts it from an effect in an **ancestor** of anything that could
  correct it — and React runs child effects before parent ones. Writing the class from a child
  is therefore overwritten a moment later, most visibly when `<ThemeSync>` applies a signed-in
  user's stored `dark` mid-visit, after the preferences query resolves. Observing the attribute
  inverts that: whoever writes last, this has the final word, and the callback is a microtask
  so the correction lands before the browser can paint the wrong scheme.

- **Never `setMode('light')` for this.** That is the _user's_ setting and it persists — to
  localStorage at once and, through `<ThemeToggle>`, to `user_preferences`. Visiting the
  landing page must not rewrite someone's theme. Nothing here touches MUI's state, which is
  what lets leaving for a gated page restore the scheme exactly rather than guess at it.

- **Two halves, same reason as `InitColorSchemeScript`.** An inline script in the root layout
  runs before the first paint of a hard load (it must come _after_ MUI's, since it partly
  undoes it); the component covers client-side navigation, where no script re-runs.

- **Verified in headless Chrome with `mui-mode=dark` stored**, not by reading the code: `/`,
  `/courses`, `/login`, `/blog` and `/courses/{slug}` all render light (`#f7f8fa`, no overlay
  image on Paper); a signed-in student's `/dashboard` and
  `/courses/{slug}/modules/{id}` render dark (`#0e0f13`); client-side navigation themed →
  public → themed flips correctly both ways; and forcing `dark` onto `<html>` by hand on a
  public page is reverted before the next animation frame.

- ~~**Accepted consequence:**~~ **Obsolete** (course pages now follow a signed-in user's scheme):
  a dark-mode student clicking from a course page into one of its
  modules crosses a light→dark boundary, because the course page is public and the module page
  is not. That is the rule applied honestly rather than an oversight. If it grates, the change
  is to move `/courses` into the themed list — but then a signed-out visitor and a signed-in
  one see different catalogues, which is what this rule exists to avoid.

### `StatCard` is the dashboard tile for both roles

- The student hub's tiles were hand-rolled cards — icon, heading, a sentence, and the count
  rendered as prose ("2 zahtjeva čeka"). Four of those side by side had no hierarchy: every
  card was similar-weight text, so the numbers, which are the entire reason to look, were
  the least prominent thing on each one.

- They are now `<StatCard>`, the same component the admin dashboard uses, with a new
  optional `caption`. Two things fall out: the two dashboards read as one product, and the
  near-duplicate markup is gone.

- **The "needs attention" cue is a stripe, not a filled block.** A solid `warning.main`
  icon tile read as an error rather than a queue; it is now a 3px left border plus a
  coloured glyph and number. `attention` also requires a non-zero value — a highlighted
  tile reading 0 is an empty queue, which is good news and must look ordinary.

### Payment details (migration 0030)

- 0028 gave a purchase a `readable_id` so an admin could reconcile a bank transfer. The
  other half — _who to pay_ — existed nowhere, so a student got a reference number and had
  to ask for the rest. `payment_settings` is that half, shown by `<PaymentInstructions>`
  beside the reference.

- **A singleton table, enforced by the database**: a boolean primary key constrained to
  `true`. A key/value settings table would have made every field untyped text and pushed
  validation into application code for no gain.

- **Public to read, admin to write.** It is the seller's business identity, the same
  information printed on any invoice, and the catalogue is public — someone deciding
  whether to buy may want to see who they would be paying first. `requireAdmin`, not
  `requireStaff`: there is one seller and it belongs to the platform, not to a course author.

- `isPayable()` requires at least a name and an account number; below that the student sees
  a notice rather than a half-empty table they might try to transfer money against.

- `payment_purpose_template` substitutes `{reference}` and `{course}`. A template rather
  than a fixed string because the reference has to be able to sit _inside_ the sentence,
  and what a bank wants in that field varies. Unknown placeholders are left visible — a
  stray `{foo}` is a typo an admin can see, whereas deleting it hides the mistake.

### Legal documents live in the database, unlike the blog

- `legal_documents` holds `terms` and `privacy`, edited at `/admin/settings/legal`.
  Since 0040 it also holds `about`, the text of `/o-nama` — see below. A
  privacy policy changes in response to a lawyer or a regulator, sometimes urgently, and
  needing a deploy to correct one is the wrong trade. (The blog has since followed —
  migration 0035.)

- Keyed by a text slug with a check constraint, so a third document is a one-line migration
  — the right amount of friction for a legal text. Empty `content` is a real state and
  renders as "not written yet"; an apparently-complete but blank terms page is worse than an
  honest placeholder, because a visitor would take it as the agreement.

### "O nama" is a third row in `legal_documents` (migration 0040)

- The about page needed exactly what the legal texts have — title, Markdown body, public
  read, admin-only write, an editor whose preview is the published renderer — so it is the
  `about` row rather than a table of its own, which would have repeated the schema,
  policies, grants, route, hook and editor to store the same three columns. The table name
  is now narrower than its contents; renaming it was not worth touching every caller. The
  admin screen (URL unchanged, `/admin/settings/legal`) is titled "Sadržaj stranica" and
  opens on the "O nama" tab.

- 0040 widens the check constraint and fills the starting text (from razepce.com) only
  where `content = ''`, like 0034, so it never overwrites an admin's edits.

- `/o-nama` opens with `<PageSplash>` — a `brand`-tone band, shorter than the landing hero,
  with the logo on a white tile. Use it for a public page that introduces something; a page
  that holds a form or a document keeps a plain heading, like `/kontakt` and the legal pages.

### The palette is the logo's, and the auth pages are split in two

- **`primary` is the logo's teal, `secondary` the blue of its roots** (they were a generic
  blue and purple). The light-scheme values are deepened until white button text clears
  WCAG AA — `#0b7d74` is 5.0:1, `#2b6cc4` 5.2:1, and the teal is also 4.7:1 as link text on
  the page background; the dark scheme uses the brighter originals, which get dark text
  through the computed `contrastText`. Change them in `brand/config.ts` and re-run
  `npm run brand`, which also rewrites the share card and the confirmation email template.

- **Auth pages: form on one half, brand on the other** (`md` and up). `<AuthBrandPanel>`
  puts the logo on a white tile — never straight on the gradient, where the mark's teal
  circle would disappear into a teal background — with the name and tagline beneath. It is
  `position: sticky` at full viewport height so the tall register form scrolls past it.
  Below `md` it is dropped for a small animated mark above the card, to keep the form
  above the fold on a phone. Both use `<AnimatedLogo>` (below). `<AuthBackdrop>` is now `absolute` over the form column rather than
  `fixed` over the viewport, and its shapes are circles (they were rounded squares while
  the logo was a box).

- **Screenshots below ~500px are unreliable in headless Chrome**: it enforces a minimum
  window width and crops the capture, which looks exactly like horizontal overflow. Check
  a narrow layout at 600px (still below `md`) instead.

### The logo builds itself (`<AnimatedLogo>`), and the hero is the photo

- **The animation knows nothing about the tree.** `npm run brand` emits the logo as
  inline SVG (`BRAND_ASSETS.animatedLogo`) with `style="--i:N"` and `pathLength="1"` on
  every shape, in document order. CSS then acts per _kind_ of shape, staggered by `--i`:
  stroked shapes draw on (`stroke-dasharray: 1` animating its offset — `pathLength`
  normalises every outline, so one rule fits any length), circles pop from their centre,
  other filled shapes grow from their base, and afterwards circles bob on offset phases.
  A new client's logo animates with no code change; **element order is the only lever**,
  which is why `brand/logo.svg` lists roots → trunk → branches → circles.

- Pure CSS, so it plays from the server HTML before hydration; only transform, opacity
  and dash offset animate, and `prefers-reduced-motion` shows the finished mark. The markup
  is injected with `dangerouslySetInnerHTML` — acceptable only because it is generated from
  a file in the repo, never from user input. Used on the landing hero, the auth brand panel
  and the auth pages' phone header.

- **Icons in the blossoms are drawn by the animated mark only** (`<g data-detail>` in
  `brand/logo.svg`). At header and favicon size an icon inside a 24-unit circle is a
  smudge, so `npm run brand` strips detail groups from every static output and keeps them
  in `BRAND_ASSETS.animatedLogo`. A detail group gets one `--i`, one step after its circle,
  and bobs with the float delay of `--i - 1` — its circle's — so the two move as one.
  That is why a detail must directly follow its shape. `details={false}` hides them where
  the animated mark itself is small (the auth pages' phone header). The hero disc grew to
  148 px at `md` so the icons read there.

- ~~**The hero photo is a real class, chosen for where the scrim falls.**~~ **Replaced** by
  five stock workshop photos that cross-fade — see "The hero is a slideshow" below. The
  rule that chose it still holds: a photo earns the hero by where its subject sits
  relative to the scrim.

- **The hero is no longer a card on a photo.** A large white panel (and, briefly, a second
  disc for the logo) covered most of the picture. The copy now sits directly on the photo —
  animated mark on a small white disc, headline, one sentence, two buttons — over a scrim
  in the brand's dark teal (`--mui-palette-primary-darkChannel`) that is gone before the
  middle, so the right half of the photo is untouched. The overline and the three
  reassurance ticks were cut; every one of those promises is repeated further down the page.
  The buttons are the closing banner's pair (solid white ask, ghost escape hatch).

- **The public bar drops three links between `sm` and `md`** (Početna, Kako funkcionira,
  Blog — `wideOnly` in `NAV_LINKS`). With "O nama" added, six links plus both buttons
  wrapped onto two lines at 600px. The logo still goes home and all three are in the footer.

### The hero is a slideshow (`<HeroSlideshow>`)

- **Five photos in `brand/hero/`, listed in `hero.slides` with alt text and a focal
  point.** A slow cross-fade (7 s hold, 1.6 s dissolve, a 6% push-in) rather than one
  random photo per visit: the page is cached for an hour (`revalidate = 3600`), so a
  server-side random pick would be the same for everyone in that hour, and a client-side
  pick would swap the largest paint after hydration — a visible flash.

- **The first photo is fixed and the rest are shuffled per visit.** Slide one is in the
  server HTML with `preload` (the `priority` prop is deprecated in Next 16); the shuffle
  runs after mount, so the server and client renders agree. Only the current and next
  photos are mounted, and the timer waits for the next one's `onLoad` — five full-width
  downloads at once would compete with the first paint.

- **`prefers-reduced-motion` gets the first photo, still.** No cycling, no push-in.

- **`position` is load-bearing.** The hero is about 3:1 on a desktop and portrait on a
  phone, so a 3:2 photo loses its top and bottom on one and its sides on the other. Each
  focal point was chosen from mock crops at 1920×640 and 390×600 with the scrim drawn on.

- **The sources were edited once, in `brand/hero/`**, not in the generator: downscaled
  from 4–8K Pexels originals to 2560 px, the workshop-teacher shot **mirrored** so both
  faces sit right of centre, its shadows lifted, the magenta fabric desaturated to 72% so
  it does not fight the teal scrim, and a light shared saturation pull so the five read as
  one set. Re-running `npm run brand` re-encodes them; it does not re-apply the edits.

- **The slides' wrapper is `isolation: isolate`.** The incoming slide gets `z-index: 1`;
  without its own stacking context it would rise above the scrim that follows it.

### The footer carries the funding credit (`SITE.credits`)

- One sentence — developed by Razvojna agencija Žepče within the BizGrow / LER u BiH
  programme — above the copyright line on every public page. It is config in
  `brand/config.ts`, not copy, because it is a fact about this client: another copy of the
  repo has its own or sets none, which hides it.
- **Two logos sit beside it, in the sentence's order**: Razvojna agencija Žepče, then
  BizGrow (`brand/credits/1-raz.png`, `2-bizgrow.png` → `BRAND_ASSETS.creditsImages`,
  file-name order; an empty folder hides them). One shared display height, 72 px. The
  BizGrow one is the swirl cut out of the programme's poster, with only the paper _outside_ the swirl made transparent (a flood
  fill from the edge) — a plain white-to-alpha pass also hollowed out the white lettering
  and the central disc. Their `alt` is empty: the sentence beside them names both.
- **A single string, printed as written**, at the project owner's wording. It was briefly
  two fields (organisation + funding text) with a "Razvoj platforme:" lead-in, but the
  wanted sentence declines the name ("od strane _Razvojne agencije_ Žepče"), and no field
  structure can produce a case ending. Don't split it back up.

### Newsletter (`user_preferences.newsletter_opt_in`)

- **An admin may read the opt-in list but never write it.** 0029's policies allow admin
  SELECT and owner-only INSERT/UPDATE, so nobody can subscribe someone else to marketing
  email. Verified directly through PostgREST, including the negative: an admin's attempt to
  opt a user out leaves the row unchanged.

- Kept separate from `notification_preferences`, which is the per-event matrix for
  transactional mail. Someone who wants to hear that their task was reviewed has not thereby
  agreed to a mailing list, and the two are different bodies of law.

- **Both sending and export exist, on purpose.** Sending works — the message is composed as
  a heading plus paragraphs and goes through the same escaping template as every other mail,
  so an admin cannot paste markup that breaks Outlook or reads as phishing. But the export
  is the half that works _today_, with `EMAIL_FROM` unset.

- One message per recipient, never one addressed to everyone — that would expose every
  subscriber to every other. It runs inline rather than in `after()`, unlike notifications:
  this _is_ the action the admin took, so they are owed the counts. A list in the thousands
  would want a queue.

### Google sign-in: Identity Services + `signInWithIdToken`, not the OAuth redirect

- **It used `signInWithOAuth`, and Google's consent screen named the Supabase project.**
  In the redirect flow Supabase is the OAuth client, so the popup read "continue to
  `<ref>.supabase.co`" — a domain no visitor recognises, on the screen where trust is the
  whole question. `<GoogleSignInButton>` now loads Google Identity Services, renders
  Google's own button, and trades the returned ID token for a session with
  `signInWithIdToken`. The popup names our origin.

- **The nonce goes in hashed to Google and raw to Supabase.** Google embeds what it is
  given in the token; Supabase hashes what it is given and compares. Swap them and every
  sign-in fails. A fresh nonce per `initialize`; a cancelled-flag in the effect makes
  Strict Mode's double run initialise once.

- **No flag — Google sign-in is always on.** `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` existed
  while the provider was unconfigured and was removed once it worked; the only env var is
  `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (public), and the button renders nothing without it. The
  client id must be the one in Supabase → Providers → Google (audience check), and each
  origin must be an authorised **JavaScript origin** in Google Cloud — so Vercel previews
  get no button.

- **`/auth/callback` stays**: email confirmation (`register`) and password recovery
  (`forgot-password`) still redirect through it. Only its Google-specific error branch
  (`oauth_failed`) went; a `?error=` there now means a dead email link.

- **Profiles are unaffected.** `handle_new_user()` fires on insert into `auth.users`
  whichever way the user arrives; Google's token supplies `full_name`. The callback never
  did any per-user setup beyond picking a landing page, which the button now does itself
  (`/api/me` → `landingPathForRole`, honouring `redirectTo`).

- **Known gap, unchanged from before:** signing up through Google records no
  `terms_accepted_at` (the email form puts it in signup metadata; `signInWithIdToken` has
  no metadata option). The button is held back until the consent box is ticked, but the
  timestamp is not stored.

### PDF materials fit the page, not the width

- Scaling a portrait A4 to the container's _width_ makes it ~1.4x taller than it is wide,
  inside a page that already scrolls — so reading one PDF page meant scrolling the document,
  losing the toolbar, and never seeing a whole page. The default now fits the whole page
  into a bounded viewport (`min(70vh, 760px)`), with a fit-width toggle and zoom for anyone
  who wants otherwise.

- A `ResizeObserver` feeds the container's measured box into state, because entering
  fullscreen resizes it without any other prop changing — without that the canvas keeps its
  old scale until the next page turn.

- Fullscreen uses the native API on the wrapper rather than a dialog: a dialog would remount
  the component and re-fetch the PDF, while keeping the element means the canvas and the
  loaded document survive and only the scale is recomputed.

---

### One settings screen, three tabs

- `/settings` is a layout (`settings/layout.tsx`) that owns the container, the heading and
  the tabs; the three child pages are only their own section. `/settings` itself redirects
  to the first tab. Adding a fourth section is a page plus one line in `SettingsTabs`.

- **Each section keeps its own URL**, because the tabs are `<Tab component={NextLink} href>`
  rather than client-side state. What was messy was the _navigation_ — two entries in the
  account menu for what is obviously one screen — not the addresses. One entry now.

- The newsletter opt-in was split out of the appearance page. Those two were only together
  because they were added in one go; a colour scheme and a marketing opt-in have nothing to
  do with each other, and the opt-in is deliberately kept apart from the notification matrix
  as well (transactional versus marketing — different bodies of law).

### Markdown: one renderer, one editor, raw Markdown in the database

- **`<MarkdownContent>` is the single renderer** — the blog, both legal pages, and the
  editor's preview pane all go through it. It has no `'use client'`, so in a Server
  Component page the Markdown is parsed on the server and the whole article is in the
  initial HTML; imported into the editor it simply joins that client bundle instead.

- **The editor's preview is overridden to use it.** `@uiw/react-md-editor` ships its own
  renderer; `components={{ preview: … }}` replaces it with `<MarkdownContent>`. Two things
  follow: an author is looking at the published page's own code path rather than an
  approximation of it, and the library's renderer — which allows raw HTML by default and
  would need `rehype-sanitize` bolted on — never runs. The security question is answered by
  not having a second renderer rather than by configuring one.

- **`rehype-raw` is deliberately absent**, so HTML inside content is escaped and shown as
  text. Verified end to end: a `<script>` tag saved through the admin API comes back
  escaped in the public page's HTML, not executed.

- **The editor stores raw Markdown, always.** The toolbar inserts syntax into the text
  rather than maintaining a separate document model, so the stored value is exactly what
  renders. That is why it is a Markdown editor and not a WYSIWYG one: TipTap and friends are
  HTML-native, so storing Markdown would mean converting both ways and losing fidelity on
  every round trip — and portable Markdown keeps every storage option open.

- **`ssr: false` on the dynamic import is required, not an optimisation.** The library
  touches `window` at module scope; without it the page 500s on the server.

- The library themes itself from a `data-color-mode` attribute rather than from the MUI
  theme, so `<MarkdownEditor>` sets it from `usePaintedColorScheme()` — the class actually
  on `<html>` — and **not** from `useColorScheme()`. MUI's mode is the user's preference,
  which differs from what is painted whenever a page is held light (any page outside the themed list); following it rendered a black editor on a light
  page in production.

### The legal pages became Server Components

- They were Client Components fetching through React Query, so the text arrived only after
  hydration and **the server sent a page with nothing in it**. Wrong twice over for a legal
  document: a crawler sees an empty page, and a reader whose JavaScript is slow or blocked
  is shown a shell where the agreement should be.

- `getLegalDocument()` in `src/lib/server/legal.ts` reads on the server, marked
  `server-only` so importing it from a Client Component is a build error rather than a
  confusing runtime failure. It sits in `lib/` rather than inline in the page because a
  component never talks to Supabase directly.

- `useLegalDocument` still exists and is still right for the admin editor, which is
  interactive and wants the cache. The two live alongside each other.

- **This is only detectable by asserting on the raw response.** A browser screenshot looks
  identical either way, and so does a probe that renders the page — which is why the probe
  greps the server HTML for `<h2>`/`<strong>`/`<li>` and for the absence of literal `##`.

---

### Loading states: two layers, and a fallback shaped like its destination

- **The two waits are different and need different answers.** A click on a nav link waits
  first for the route segment (JS chunk + server render), then, once the page mounts, for
  React Query to fetch. Only the second had any treatment; the first had none, so the app
  sat on the previous screen doing nothing visible.

- **`loading.tsx` per section, not one at the top.** Next resolves the _nearest_
  `loading.tsx`, so the single one at `/admin` rendered the same centred spinner for the
  dashboard, the course table and the settings forms — it was generic because it had to be,
  and generic is the one thing a loading state must not be. There are 32 now, each picking
  a shape from `PageSkeletons`; the files stay three lines long.

- **A dynamic detail route needs its own.** Without it the parent list's fallback renders —
  a table skeleton standing in for a single record, promising a layout the page then
  contradicts. Every `[id]` route has one; the probe asserts that structurally rather than
  by eye, so a new detail route without a fallback fails the check.

- **`<NavProgressBar>` covers the click itself.** A segment fallback only appears once the
  navigation starts resolving; the click and any pre-render fetch have no feedback at all.
  `useLinkStatus` only works **inside a `<Link>` descendant** and there is no app-wide
  "navigation pending" hook, so each nav item renders a `<NavPending>` marker that reports
  into a small store, and the bar reads that. Its honest limit: only links carrying the
  marker feed the bar — everything else is covered by `loading.tsx`, which is the layer
  that applies universally.

  The bar is `position: fixed` and always mounted, faded rather than unmounted. Both matter:
  fixed so it can never shift layout (the trap the Next docs call out for inline
  indicators), always-mounted so a fast navigation does not flicker.

- **`QueryState` defaults to a skeleton, not a spinner.** `skeleton="table" | "list" |
"grid" | "detail" | "form" | "text" | "spinner" | "none"` — named shapes rather than a
  component per call site, because there are only a handful of layouts here. The default
  changed from `<LoadingState>` to a text skeleton, which is better than a spinner
  essentially everywhere; `'spinner'` is still available for a small inline region with no
  shape worth imitating.

- **`unstable_instant` was considered and not adopted.** Next 16 can validate that a route
  produces an instant static shell, but it requires `cacheComponents: true`, which changes
  caching semantics app-wide. That is a deliberate architectural decision, not something to
  switch on while fixing spinners.

- **Two skeleton bugs found by rasterising the preview, not by reading the code.** A
  `variant="rectangular"` Skeleton with only `aspectRatio` collapses to zero height — MUI's
  rectangular variant has no intrinsic height — so the course-card media block silently
  vanished and the skeleton came out shorter than the real card, causing the exact layout
  jump it exists to prevent. And table cells of identical width in a perfect grid read as a
  decorative _pattern_ rather than as text arriving; they now draw from a fixed pool of
  widths, deterministic so the skeleton does not reshuffle on re-render.

  Same lesson as the certificate PDF: **look at it.** Both of these typecheck, lint and
  render without error.

---

### The newsletter is written in Markdown and rendered to email HTML

- **`renderMarkdownEmail` (`src/lib/email/markdown.ts`) is a second renderer, deliberately.**
  `<MarkdownContent>` emits React with MUI components and a stylesheet; email clients have
  none. Gmail strips `<style>` in several contexts and Outlook renders with Word, so
  **every style has to be inline on the element it applies to** — the opposite of how the
  app's components work. It walks the same mdast (`remark-parse` + `remark-gfm`, the pair
  the editor's preview uses), so the preview stays an honest picture while the output is
  email-safe.

- **Both halves come from one parse**, so the HTML and the plain-text alternative can never
  describe different content — including raw-HTML nodes, which the HTML part escapes and
  the text part echoes. Dropping them would have been equally safe and would have made the
  preview lie: an author who pasted a stray tag would see it in the preview and not in the
  email.

- **Images are uploaded, never inlined.** A pasted screenshot as a `data:` URI is the
  obvious shortcut and fails where it matters — Gmail, Outlook and Apple Mail all refuse to
  render `data:` images, so the message would look right in the composer and arrive with
  broken boxes. Paste or drop uploads to `newsletter-images` (migration 0033) and inserts
  `![alt](url)`.

- **That bucket is public, and it is the only content bucket that is.** A mail client
  fetches the image anonymously — there is no session to authorise, and a signed URL would
  expire and break the message for anyone reading it later. Acceptable only because these
  are marketing images already being broadcast; nothing course- or student-scoped may go
  there. Writes stay admin-only, or a public bucket is an open file host.

- **A lone image is not wrapped in `<p>`** — several clients add their own paragraph
  spacing and the image ends up with a stray gap under it.

- The newsletter footer differs from the transactional one: it says why the message arrived
  and links to the opt-out. `EmailContent` gained `body` and `footer` for this; the
  `lines[]` shape stays for notifications, where there is nothing to format.

### ~~Feature flags~~ — removed

- **Every feature is always available; there is no flag mechanism any more.** The
  `NEXT_PUBLIC_FEATURE_*` variables and `src/lib/features.ts` existed so the finished app
  could be presented a segment at a time. The project owner no longer wants to control
  availability, so the module, every `FEATURES.x` condition, the proxy's 404 rewrite for
  disabled routes, the notification-group gating and the "Dostupnost" card on
  `/admin/about` were all deleted rather than left set to "on". Don't reintroduce a
  per-feature switch without that decision being reversed.

### One client per copy of the repo: the `brand/` folder

- **Everything that makes this one client's site lives in `brand/`** — `config.ts` (name,
  domain, colours, contact, company, stats), `logo.svg`, `hero/`, optionally
  `og-image.jpg` — plus env vars and the database. A new client is a copy of the repo with
  that folder replaced; `docs/guides/new-client-setup.md` is the whole checklist. **No
  component may hard-code a brand fact, colour or domain** — read `SITE` (or
  `BRAND_ASSETS` for images) instead, or the next copy inherits this client's.

- **`src/lib/siteConfig.ts` re-exports `brand/config.ts` as `SITE`** and derives
  `SITE_HOST` / `SITE_DOMAIN`, so importers never learn where the file sits. The config
  file may only `import type` — `scripts/generate-brand-assets.mjs` loads it under plain
  Node, which strips type imports but cannot resolve `@/` or extensionless runtime imports.
  The types are in `src/lib/brand/types.ts` for the same reason.

- **`npm run brand` derives every brand file; none is edited by hand.** From `brand/` it
  writes `public/logo.svg`, `src/app/icon.svg` + `favicon.ico` + `apple-icon.png`, the
  manifest icons, `public/email-logo.png`, the share card and the hero photos under
  `public/brand/`, `supabase/templates/confirmation.html` (from
  `scripts/templates/confirmation.html`), and `src/lib/brand/assets.generated.ts` with the
  sizes, paths and the certificate mark. Output is deterministic — re-running on an
  unchanged folder changes nothing.

- **Any SVG works because the logo is nested, never re-interpreted.** The generator places
  the original as a nested `<svg>` on a larger canvas, so gradients, groups and transforms
  survive. That is also why the certificate now embeds a 250 px-high PNG of the mark
  (~600 dpi at 30 pt) instead of drawing path data with `drawSvgPath`: the old
  `brandMark.ts` only worked for a logo made of flat single-colour paths, and was a third
  copy of the artwork to keep in step.

- **The hero and share image get a content hash in their filename** (`hero-<hash>.jpg`),
  which makes the optimiser-cache trap below impossible to hit by accident. The email logo
  deliberately keeps a fixed name, because emails already in inboxes reference it.

- **Theme colours come from `SITE.colors`; `contrastText` is computed** (WCAG luminance,
  white vs `#0b0d12`, whichever contrasts more), so a pale brand colour gets dark button
  text without anyone knowing to ask. For the Edubox colours it reproduces the previous
  hand-picked values exactly. The same hex values feed the email template, the manifest,
  `themeColor`, and the share card.

- **Legal texts use `{{placeholders}}`, filled in at render time** (`src/lib/siteTokens.ts`,
  applied by `<MarkdownContent>` and `renderMarkdownEmail`): `{{site.name}}`,
  `{{site.url}}`, `{{site.host}}`, `{{contact.email}}`, `{{company.legalName}}`, … Migration
  0034 now ships them that way, so the starting terms and privacy policy are correct for any
  client. Databases that ran the earlier 0034 hold literal Edubox text, which renders the
  same. Unknown placeholders stay visible, like the payment-purpose template.

- **The first admin is made with `npm run make-admin -- email`**, because
  `prevent_unauthorized_role_change()` rejects a role change from the SQL editor (it runs
  as `postgres`, neither admin nor `service_role`). The script uses the service-role key.

- **The apex → `www` redirect is derived from `SITE.url`** in `next.config.ts` (which
  imports `brand/config.ts`), and is skipped when the URL has no `www.`.

### Env vars versus `brand/config.ts`

- **The test: is it secret, or does it differ between local, preview and production?**
  Then it is an env var (`.env.example`, which also says which Vercel environment needs
  each one). Otherwise it is config in `brand/config.ts` (`SITE`): brand name,
  tagline, public contact emails, phone, hours, social links, company legal details.
  Those are the same everywhere and public. As env vars they would be untyped strings
  copied by hand into three Vercel environments, edited with no review, and still need a
  redeploy (`NEXT_PUBLIC_*` is inlined at build time).

- **Payment details and legal texts are neither:** they live in the database because an
  admin must be able to correct them without a deploy.

- **`SITE` holds the facts copy _quotes_, not the copy itself.** Besides identity and
  contact details it carries `service` (reply time, review hours) and `stats`, because
  each of those appeared in several sentences that had already drifted apart (three
  wordings of "how fast we reply"). Section prose stays in its component. The test for
  adding a field: is it a fact that more than one sentence states, or that the client
  will predictably change? A sentence that quotes one interpolates it, e.g.
  `odgovaramo {SITE.service.replyTime}` — so a `replyTime` value must read as the end
  of a sentence. `stats: []` hides the band.

- **Footer categories come from the database, not config** (`listFooterCategories`,
  only categories with a published course). A footer link filters by category **id**, and
  ids differ per database, so no hand-written list can be right in both staging and
  production. The old list linked to `?category=slug`, which the catalogue never read;
  `<CourseCatalogue>` now takes `?categoryId=` from the URL and re-syncs on change,
  because a footer click while already on `/courses` does not remount it.

- **`SITE.name` is the only spelling of the brand.** Page titles, email, the certificate
  PDF, the admin shell and the API docs had drifted to the old name "Kursevi" while the
  logo said "Katedra". The root layout's `title.template` appends the brand, so a page
  declares only its own name (`title: 'Kontakt'`); the landing page uses
  `title.absolute`. Note "Kursevi" is still correct as the _nav label_ for the courses
  list — only the brand moved.

- **The brand is `SITE.name` in full, `SITE.shortName` for short** (here "Edubox Žepče" /
  "Edubox").
  Full where the platform introduces itself — home page title, meta descriptions, footer
  copyright, emails, the certificate, the share image. Short where space is tight or the
  full name is already on screen — the logo, the admin sidebar, the `%s — {shortName}`
  title suffix, the API docs, "Zašto {shortName}". Neither is ever typed out in a component.

- ~~**The logo mark exists in three forms, and they must change together.**~~ **Superseded**
  by `npm run brand` (see "the `brand/` folder" above): `brand/logo.svg` is the only form
  anyone edits, and every other one is generated from it. The constraint that shaped the old
  design still holds — the PDF route cannot read `public/` on Vercel — which is why the
  certificate mark is embedded in `assets.generated.ts`.

- **Every email has one frame** (`src/lib/email/template.ts`): logo + name header,
  heading, "Poštovani/a {ime}," greeting, body, button, "Srdačan pozdrav, Tim Edubox
  Žepče", then the why-you-got-this footer and a brand/legal line. Call sites supply only
  the heading and the body. The brand name sits beside the logo as text, so the header
  still reads when a client blocks images. Notifications render per recipient for the
  greeting; the newsletter renders once and so goes out without one. Never tell a reader
  to "reply to this email" — the sender is send-only, and the footer says so.

- **Replacing a `public/` image under the same name serves the old one.** The image
  optimiser caches per URL + width + quality + format, not per file contents, so after
  `hero-illustration.jpg` was overwritten, `/_next/image` kept answering with the old
  picture (`X-Nextjs-Cache: STALE`) while widths that had never been requested showed
  the new one — the hero looked broken on some screens and not others. **Give a new
  image a new filename**. `npm run brand` now does this itself for the hero and the share
  image (content hash in the name).

- **`CONTACT_EMAIL_TO` is env even though `SITE.contact.email` exists**, because it is
  the one contact value that should differ per environment: a preview's test messages
  must not land in the real inbox. Unset, it falls back to the public address.

- **`publicEnv.siteUrl` is the only reader of `NEXT_PUBLIC_SITE_URL`.** Three call sites
  had their own `?? 'http://localhost:3000'`. It falls back to Vercel's
  `NEXT_PUBLIC_VERCEL_URL`, so leave `NEXT_PUBLIC_SITE_URL` unset for **Preview** and
  each preview links to itself; set it only for Production.

### SEO: every public page goes through `pageMetadata()`

- **`src/lib/seo.ts` builds the whole set** — title, description, canonical, Open Graph,
  Twitter — from `{ title, description, path, image? }`. Next merges metadata
  _shallowly_: a page without its own `openGraph` inherits the layout's, `og:title`
  included, so every share preview read "Katedra". A new public page uses the helper;
  hand-writing `metadata` brings that bug back. Descriptions are 120–160 characters,
  ijekavian, and use the informal "ti" like the rest of the marketing copy.

- **A Client Component page cannot export metadata, and there are two ways round it.**
  The course pages are split: `page.tsx` is a Server Component owning metadata and
  JSON-LD, the body moved to `<CourseCatalogue>` / `<CoursePageView>`. The auth pages
  instead got a metadata-only `layout.tsx` each — enough for a static title, and no
  structured data to render. Pick the split when the page needs data or JSON-LD.

- **Course metadata reads through `createPublicClient()`** (anon key, no cookies), via
  `src/lib/server/courses.ts`. The cookie client runs as the viewer, so an admin
  previewing a draft would have given it public metadata — and reading cookies would
  make the sitemap dynamic. RLS still applies; it bypasses nothing.

- **The default share image is a static file (`public/brand/og-<hash>.jpg`), not an
  `opengraph-image.tsx` file.** File-based metadata outranks the `metadata` object, so a
  root `opengraph-image` would replace every blog cover and course thumbnail with the
  generic card. It replaced an `/og` route (rendered by `ImageResponse`): a plain JPEG is
  smaller (~26 KB), CDN-cached, and replaceable by a designer without touching code: drop
  a designed 1200×630 image at `brand/og-image.jpg` and run `npm run brand`; without one
  it generates a card from the logo, name and colours.

- **Course share images carry no `og:image:width/height`.** The thumbnail is whatever an
  admin uploaded, and stating dimensions we have not measured would be a guess; Facebook and
  LinkedIn fetch the image and read them. Only the default card declares 1200×630.

- **The canonical origin is `https://www.edubox-zepce.ba` (`SITE.url`).** A Vercel
  Production build without `NEXT_PUBLIC_SITE_URL` falls back to it rather than to the
  `*.vercel.app` alias. `next.config.ts` 301s the apex domain to `www`; Vercel itself
  handles HTTP → HTTPS.

- **`EducationalOrganization` JSON-LD is on every public page** (the marketing layout),
  with `logo` pointing at `icon-512.png` — Google wants a raster logo of at least 112×112.
  Pages refer to it by `@id` (`/#organization`).

- **A page's `<h1>` must be in the server HTML, so keep it above any `useSearchParams()`.**
  That hook makes everything up to the nearest `<Suspense>` render only in the browser,
  which is how `/courses` and `/login` shipped with no heading to a crawler. Both now render
  the heading outside the boundary. The course page's `<h1>` is still client-rendered
  (`<CoursePageView>` fetches through React Query); its title, description and Course
  JSON-LD are server-rendered, which is what crawlers and share previews read.

- **Indexing is off on Vercel previews** (`publicEnv.isIndexable`, from Vercel's own
  `NEXT_PUBLIC_VERCEL_ENV`): `robots.txt` disallows everything and the root layout emits
  `noindex`. `pageMetadata()` omits `robots` rather than setting it, so no page can turn
  indexing back on. Signed-in groups, module/quiz/task pages and the password flow are
  `noindex` everywhere.

- ~~**`/blog/[slug]` has `dynamicParams = false`.**~~ **Gone** with the move to the
  database: both `/blog/[slug]` and `/courses/[slug]` now answer an unknown slug with the
  `noindex` soft 404, because `notFound()` runs after a `loading.tsx` has committed the
  response as 200.

- **The sitemap revalidates hourly**, so a newly published
  course appears without a deploy. `priority`/`changefreq` are omitted (Google ignores
  them); `lastModified` is given only where it is real.

### Per-section versions and `/admin/about`

- **Every section has a frontend and a backend version**, kept in
  `src/lib/appVersions.json` by a pre-commit hook (`.githooks/pre-commit` →
  `scripts/versions.mjs precommit`). Per commit, a section/layer that gained a file bumps
  **minor**, one that only changed or lost files bumps **patch**; major is manual
  (`npm run versions:bump -- <section> <frontend|backend> major`). One bump per
  section/layer per commit, however many files.

- **`scripts/version-sections.mjs` is the whole configuration**: an ordered list of path
  patterns, first match wins, so specific features (`quiz`, `module`, `issue`…) sit above
  broad ones (`course`, then the `core` catch-all). Support precedes tasks because both
  have `messages` routes. Backend vs frontend is a separate pattern (`BACKEND`). Keys are
  persisted — rename a label freely, never a key.

- **The app version (`package.json`) follows the same rule one level up.** A commit that
  bumped any section's minor bumps the app's minor; patches only → app patch; nothing
  versioned → unchanged. Major is manual (`npm run versions:bump -- app major`). The hook
  writes it to `package.json` and the two own-version fields of `package-lock.json` and
  stages both. It replaced the `0.1.0` placeholder, which sat below every section's
  `1.x`; `versions:init` derives it from history (1.31.0 when introduced).

- **Lenient by design.** The hook never fails a commit (errors become a warning),
  `SKIP_VERSIONS=1` skips it, `--no-verify` bypasses it. It is bookkeeping, not a gate.
  `core.hooksPath` is set by npm's `prepare` (`versions.mjs install-hook`), written in
  Node rather than shell because `prepare` also runs under `cmd` on Windows and on
  Vercel, where there may be no git checkout — it fails silently there.

- **`npm run versions:init` rebuilds the file by replaying git history** (non-merge
  commits, oldest first) under the same rule, so versions and dates are real rather than
  a uniform `1.0.0`. Re-run it after changing the section map to re-derive everything.
  Expect merge conflicts in the JSON if two branches bump the same section: keep the
  higher version, or re-run init after the merge.

- **The page is admin-only by its own check.** The `/admin` shell admits teachers, so
  `page.tsx` reads the role and `notFound()`s anyone else; the nav entry is also
  `roles: ['admin']`. Build info comes from Vercel's `VERCEL_GIT_COMMIT_SHA` /
  `VERCEL_GIT_COMMIT_REF` / `VERCEL_ENV` and reads "lokalno" without them.

- **`<DetailList>` is a Client Component, and that is load-bearing.** MUI's `<Stack>`
  clones its `divider` element; when the element was created in a Server Component the
  clone fails during SSR with _"Element type is invalid … got: undefined"_ and React
  silently falls back to client rendering. `/admin/about` was the first Server Component
  to use `DetailList`, which is how it surfaced. The same applies to any MUI component
  that clones an element prop — pass such props only from client code.

### Legal texts, consent and form of address

- **The public and auth pages address the reader as "ti"**, the legal texts included.
  The marketing copy already did; the catalogue, course page, purchase panel and auth
  pages said "vi", sometimes within one component. The signed-in app, notifications and
  emails still say "vi" — that is a known split, not a decision about them.

- **The first legal texts come from migration 0034, which only fills an empty document**
  (`and content = ''`). After that the admin editor owns them, and a later push must never
  replace an admin's edits. The dev database got the text written directly, because its
  privacy policy already held a draft (and `supabase db push` could not reach the pooler).

- **The legal texts describe the product as built** — bank transfer, admin approval,
  sequential modules, the number-and-surname certificate check, Supabase/Vercel/Resend as
  processors. Change the behaviour and the text has to change with it.

- **Registration requires the consent box, and records it** as `terms_accepted_at` in
  the sign-up metadata (`auth.users.raw_user_meta_data`), so no migration was needed. The
  Google button on `/register` is disabled until the box is ticked; the one on `/login`
  can still create an account without it.

- **The register form carries a honeypot** (`<HoneypotField>`, a `website` input moved
  off-screen, `tabIndex -1`, `aria-hidden`). When it holds a value the form shows the
  normal "check your email" screen and creates nothing — an error would tell the bot
  which field gave it away. **It only stops bots that drive the page.** Sign-up calls
  Supabase from the browser with the public anon key, so a script can hit
  `/auth/v1/signup` directly and never see the form. Real protection is a CAPTCHA
  enforced by Supabase (Auth → Bot and Abuse Protection, `[auth.captcha]`), which would
  also need a `captchaToken` passed to `signUp` and to the Google button's flow.

- **One public email address**, `SITE.contact.email` (info@edubox-zepce.ba). The separate
  `supportEmail` is gone.

### Uploads are signed, images are shrunk, limits live on the bucket (migration 0036)

- **The free plan is 1 GB of storage in total**, so limits are per bucket
  (`BUCKET_MAX_BYTES` in `storage.ts`): images 1 MB, module PDFs 25 MB, task files and
  message attachments 5 MB. 25 MB covers a 50–100 slide deck exported from PowerPoint
  (usually 3–15 MB); the materials screen tells authors to export with "Minimalna
  veličina".

- **`/api/admin/uploads` signs; it no longer receives the file.** A Vercel function's
  request body is capped at 4.5 MB, so a proxied 10 MB PDF died with a platform 413
  before any of our code ran. The route checks the _claimed_ size, type and folder
  depth, calls `createSignedUploadUrl` on the caller's own client (so the bucket's
  write policy still applies), and `useUploadFile` sends the bytes straight to Storage.
  Callers did not change — the hook still returns `{ bucket, path }`.

- **Because the route never sees the bytes, the bucket is the real boundary.** 0036
  sets `file_size_limit` and `allowed_mime_types` on every bucket, and Storage applies
  them to every upload. Verified with a token-only client: 26 MB PDF, 2 MB image and a
  zip into `module-files` all rejected. Keep the migration, `BUCKET_MAX_BYTES` and the
  `ACCEPTED_*` lists in step.

- **Images are compressed in the browser before upload** (`compressImage`): longest
  edge `IMAGE_MAX_DIMENSION` (1600 px — the 800 px article column at 2×), WebP, quality
  stepping down until it fits. The picker therefore accepts a 25 MB source
  (`MAX_IMAGE_SOURCE_BYTES`); only the _stored_ size is held to 1 MB. If the browser
  cannot decode the file, the original goes up and the bucket limit decides.

- **The content routes stream** (`data.stream()`, not `arrayBuffer()`) — a buffered
  function response has the same 4.5 MB cap, which a 25 MB material would hit.

- **Message attachments are still multipart through their own route**, so their
  practical ceiling on Vercel is 4.5 MB despite the 5 MB constant. Moving them to signed
  uploads is the fix if that ever matters.

- The 15 seeded blog covers in `public/images/blog/` were 4000–8000 px camera
  originals (102 MB); they were resized in place to 1600 px JPEG (1.5 MB total). Names
  were kept because `blog_posts.image_path` points at them; a stale optimiser cache
  only serves the same picture.

- **Module PDFs are cached in the viewer's browser for a day** (`private, max-age=86400`,
  was `no-store`). Egress runs out before storage: 5 GB a month, and every re-open was a
  fresh download from Supabase. `private` still keeps it out of shared caches and a new
  copy still needs the session; the cost is a file staying in that one browser's cache
  for up to a day after it was legitimately shown there.

- **Attachments on approved submissions are deleted 7 days after approval**
  (`ATTACHMENT_RETENTION_DAYS`, `/api/cron/attachment-cleanup`, daily in `vercel.json`).
  The message row keeps `attachment_path` so the thread still names what was handed in,
  and gets `attachment_deleted_at` (migration 0037); the thread shows the name as
  "uklonjeno nakon odobrenja" and the download route answers 410. "Approved at" is
  `task_submissions.updated_at`, which is safe only because an approved thread is sealed
  — if anything ever writes to one, its files are kept longer, never deleted early.
  The week is the compromise against "the decision and its transcript must agree": long
  enough to reopen the work if a decision is questioned, short enough to free the space.

- **PDFs are not compressed on upload, deliberately.** The weight of an exported deck is
  its embedded images, and shrinking those needs Ghostscript (or a paid API), neither of
  which runs on Vercel. A browser re-save (pdf-lib object streams) gains a few percent;
  rasterising pages would make text unselectable and often _larger_. The lever is the
  export setting, which is why `<ModuleMaterials>` says so.

### Signing out lives in the user menu

- It used to be both a button in the bar and an item in the menu, on the reasoning that
  signing out is one of the things the bar is for. That put one action in two places and
  spent bar space on something people do once a day. Now it is under Podešavanja — both
  are "this account" — and last, because it is the destructive one.

---

## 8. Known gaps / next up

- **No admin `PlaceholderPage` remains.** `/admin/submissions` was the last one.
- The only remaining `TODO(intern)` is "save and add another" on the module create page.
- **Student pages built:** dashboard, course catalogue, module viewer, quiz, task,
  certificate, issues. Task-file downloads are done (`/api/task-files/:id/content`).
- ~~Certificate fulfilment is untracked.~~ **Closed** by migration 0024 — see §7.
- Some early UI strings are still English (`(student)/dashboard`, `LogoutButton`).
- **The database is seeded.** `npm run db:seed` (re-runnable; deletes its own
  accounts and courses first) creates admin / 2 teachers / 2 students, 4 courses
  across the two teachers, 6 modules, a 3-question quiz with answer keys, a task,
  uploaded module + task files, purchases in every status, two submission threads
  (pending and needs_revision), progress and a certificate. Password for all
  accounts: `Test1234!`. Treat all of it as disposable.

  | Email                | Role    |                                                                                                                  |
  | -------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
  | `admin@kursevi.test` | admin   | Amra Kovačević                                                                                                   |
  | `ana@kursevi.test`   | teacher | owns _Uvod u web programiranje_ (published, 3 modules, quiz + task) and _Napredni JavaScript_ (draft, 0 modules) |
  | `marko@kursevi.test` | teacher | owns _Osnove grafičkog dizajna_ (2 modules) and _Brza obuka: Git_ (1 module)                                     |
  | `lejla@kursevi.test` | student | approved purchase, 1 module done, open submission, a certificate                                                 |
  | `emir@kursevi.test`  | student | pending request + a `needs_revision` submission                                                                  |

- ~~No UI for assigning a course to a teacher.~~ **Closed** — `<CourseOwnerSection>` on
  the course edit page, admin only. (Original note:)
- **No UI for assigning a course to a teacher.** A teacher owns what they create;
  an admin can change `owner_id` in the database but nothing exposes it yet.
  Promoting someone to teacher is now possible from `/admin/users/{id}`, but that
  only lets them author _new_ courses — it cannot hand them an existing one.
- **Deactivation has a one-token-lifetime window.** The ban blocks the next sign-in,
  and 0020 makes the three role predicates ignore deactivated staff, so an admin or
  teacher loses their powers immediately. A deactivated _student_ keeps whatever an
  already-issued access token allows (~1h) — their policies key off `auth.uid()`
  directly, and re-checking a flag across all of them is the sprawl the ban design
  avoids. Sign them out server-side if that window ever matters.

---

## 9. Open questions for the project owner

- **Teacher scope had a fourth item that was never captured.** When the teacher
  permissions were chosen, the multi-select included an "Other" entry whose text
  never reached the assistant. Built scopes: review submissions, read purchases,
  read certificates. If something else was intended, it is an additive migration.
- **"Save and add another" on the module create page** — worth it or not?
- **Course edit page**: build it, or leave it as an exercise for the intern
  alongside the module pages?
