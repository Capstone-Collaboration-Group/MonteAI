# Plan: Thesis Registry — institute filter, submitter visibility, status & role fixes

No commits/pushes. Nothing executed yet — this is the plan for approval.

## Confirmed decisions (from Q&A)

| # | Decision |
|---|---|
| 1 | Institute filter (All / ICS / IBE / ITE) added to **web + desktop** shared `ThesisCatalog`; mobile keeps its existing program filter |
| 2 | Filter **defaults to the account's own institute** (from `profile.institute`); Admins (no institute) default to All; one click sees other institutes |
| 3 | **Student/Faculty accounts see only published (Indexed) theses** in the registry; Admin/ProgramHead see all statuses |
| 4 | Faculty-submitted theses visible to **Admin + the submitting faculty only** — enforced server-side (list, search, direct view) |
| 5 | Admin-side (desktop) **submitter badge**: Student / Faculty / Admin |
| 6 | Desktop moderation actions (approve/request revision/reject): **Admin + ProgramHead keep them, Faculty loses them — enforced server-side too** |
| 7 | Web faculty viewing **their own** submitted thesis: view-only (no annotations, no reviewer notes, no Schedule button), keeps owner actions (submit revision) |

### Minor calls I made (flag if wrong)
- **Student's own group thesis stays visible** in the registry regardless of status (preserves existing submission-tracking behavior; strict Indexed-only would hide a student's own pending submission — they'd only see it on My Manuscript).
- **`scheduled` counts in the "archived" bucket** of the counts line ("X active, Y archived"), matching the Dashboard's `approved || scheduled` grouping.
- **Item 7 applies in the shared viewer**, so desktop inherits it too (faculty shouldn't self-review anywhere). Desktop is unaffected otherwise.
- **Faculty visibility rule also hides faculty theses from ProgramHead** (per your answer).

---

## Current-state findings (drives the design)

- Dropdown lives in `packages/ui/src/components/Thesis/ThesisCatalog.tsx:42` (`STATUS_OPTIONS`); `ThesisStatus` already includes `"scheduled"`, and `StatusBadge`/`ACTIONS_BY_STATUS`/Dashboard already handle it — only the options list + counts buckets are missing it.
- `getTheses(program?)` already supports `?program=` (`packages/api/src/thesis/thesisService.ts:43`) and the server filters by group-leader institute keywords (`ThesisRepository.cs:58-69`) — the filter mostly needs UI + wiring, not new backend search logic.
- `useTheses(thesisService)` (`packages/hooks/src/thesis/useTheses.ts:19`) takes no program today; `thesesKeys.all = ["theses"]` so a keyed sub-query still invalidates by prefix.
- Server passes `studentId` only for Students (`ThesisController.cs:118-123`); **Faculty currently sees every thesis and every status** — both answers (#3, #4) are new server-side filtering.
- No submitter-role column exists. `Thesis.UploadedById` + the four role tables (`Students`/`Faculties`/`Admins`/`ProgramHeads`) are enough to resolve it **at read time — no EF migration needed** (lists are ≤10 rows → 2 batched lookups).
- `GroupId != null` ⇔ student submission; `GroupId == null` = faculty OR admin archival upload → must resolve uploader role to distinguish (badge #5).
- Status changes: `PATCH /thesis/update/status/{id}` uses `[Authorize(Policy = "Reviewer")]` = Faculty+Admin+ProgramHead (`Program.cs:212`) → this is what must become Admin+ProgramHead (#6).
- Approve on desktop = `POST /thesis/ingest`, currently `[Authorize(Roles = "Admin")]` (`ThesisController.cs:242`) → **ProgramHead's Approve already 403s today**; opening it to ProgramHead is required for #6 to actually work.
- Web faculty reviewer powers come from `toViewerRole("Faculty")` → `ANNOTATOR_ROLES` includes faculty (`ThesisPDFViewer.tsx:60,145`); the page already has `useAuth().currentUid` (line 177) and `thesis.uploadedById` — the self-review fix is a local role downgrade in the shared page.

---

## Changes by file

### Server (no schema change)

**`server/Controllers/ThesisController.cs`**
- Build a caller object once per request (`uid = ClaimTypes.NameIdentifier` + `IsInRole` checks) and pass it into list/search/get-by-id/versions/download calls.
- `UpdateThesisStatus` (line 282): `Policy = "Reviewer"` → `Roles = "Admin,ProgramHead"`.
- `IngestThesis` (line 242): `Roles = "Admin"` → `Roles = "Admin,ProgramHead"` (makes ProgramHead's Approve work).
- Gate direct-view endpoints with the same visibility predicate → `404` when hidden: `GET {id}`, `GET {id}/download-url`, `GET {id}/versions`, `GET versions/single/{versionId}`, `GET versions/{versionId}/download-url`.

**`server/Services/Interfaces/IThesisService.cs` + `server/Services/Theses/ThesisService.cs`**
- Thread the caller through `GetFirst20ThesisAsync`, `SearchAsync` (exact + semantic branches), `GetByIdAsync`; add `CanViewAsync(thesisId, caller)` for the version/download gates.
- Add `ResolveSubmitterRolesAsync(dtos)`: batched lookup of uploader ids against `Faculties` → `Admins` → fallback `Student`; populates new `ThesisResponseDto.SubmitterRole`.

**`server/Repositories/Interfaces/IThesisRepository.cs` + `server/Repositories/ThesisRepository.cs`**
- Replace `string? studentId` params with the caller; add one shared visibility filter applied to list + exact search + `GetThesesByIdsAsync` (semantic hydration):
  ```csharp
  // faculty-submitted theses: Admin or the submitting faculty only
  q.Where(t => caller.IsAdmin
      || t.UploadedById == caller.Id
      || !_db.Faculties.Any(f => f.Id == t.UploadedById));
  // published-only for Student/Faculty callers (own submission still visible)
  if (caller.Role is "Student" or "Faculty")
      q.Where(t => t.Status == "Indexed" || t.PineconeStatus == "Indexed"
          || (caller.Role == "Student"
              ? t.ResearchGroup!.Students.Any(s => s.Id == caller.Id)
              : t.UploadedById == caller.Id));
  ```
- `!_db.Faculties.Any(...)` is a translatable NOT EXISTS subquery — verify at runtime.

**`server/Models/DTOs/Thesis/ThesisDto.cs`**
- `public string? SubmitterRole { get; set; }` on `ThesisResponseDto` (`"Student" | "Faculty" | "Admin"`).

### Shared packages

**`packages/types/src/thesis.ts`**
- `export type SubmitterRole = "Student" | "Faculty" | "Admin";`
- `submitterRole?: SubmitterRole` on `ThesisResponseDto` + `ThesisSummary`; map it in `toThesisSummary`.
- `export function programFromInstitute(institute?: string | null): ThesisProgram | null` — `THESIS_PROGRAMS.find(p => instituteMatchesProgram(institute, p.code))?.code ?? null` (reused by web + desktop).

**`packages/hooks/src/thesis/useTheses.ts`**
- `useTheses(thesisService, program?: ThesisProgram | null)`; `queryFn` passes it to `getTheses(program ?? undefined)`; `queryKey: [...thesesKeys.all, program ?? "all"]` (prefix invalidation still works).

**`packages/ui/src/pages/ThesisCatalogPage.tsx`**
- New props: `initialProgram?: ThesisProgram | null`, `showSubmitter?: boolean`.
- Own the `program` state (seeded once from `initialProgram` — apps gate first render on profile load), pass to `useTheses`, pass `program` / `onProgramChange` / `showSubmitter` down.

**`packages/ui/src/components/Thesis/ThesisCatalog.tsx`**
- `STATUS_OPTIONS`: add `"scheduled"` (after `approved`).
- Add a second header `<select>` beside the status one: All Institutes / ICS / IBE / ITE (labels from `THESIS_PROGRAMS`), controlled by props.
- Filtering: main list already server-filtered via `?program=`; **search results** get client-side institute filtering (`instituteMatchesProgram`) since `searchTheses` has no program param; status filter stays client-side on top of both.

**`packages/ui/src/components/Thesis/ThesisListView.tsx`**
- When `showSubmitter`, render a small chip (Student / Faculty / Admin) beside the `StatusBadge` (lines 210, 234) using `thesis.submitterRole`.

**`packages/ui/src/pages/ThesisPDFViewer.tsx`** (item 7)
- `const isOwnThesis = !!thesis && thesis.uploadedById === currentUid;`
- `const effectiveRole = role === "faculty" && isOwnThesis ? "student" : role;` — use it for `canAnnotate` (145), the `role` passed to the layout (382) and `ThesisStatusTime`.
- Effect: faculty on own thesis → no annotations, "View Only" instead of Reviewer Mode, no Schedule button, **"Submit a Revised Version" appears instead** (layout line 217 branch), delete-version still blocked (requires `isGroupLeader`). No interactive reviewer UI renders before the thesis loads (existing skeleton covers it).

### Web
- **`apps/web/src/pages/ThesesPage.tsx`**: load profile (`useUserProfile(profileService)`); gate on `isLoading`; pass `initialProgram={programFromInstitute(profile?.institute)}`. `showSubmitter` stays false.
- `ThesisViewer.tsx`: no change (shared viewer handles item 7).

### Desktop
- **`apps/desktop/src/renderer/pages/Theses.tsx`**:
  - `allowedActions`: `isAdmin ? [approve,reject,revision,edit,delete,reindex] : isProgramHead ? [approve,reject,revision] : []` (Faculty/Student → read-only).
  - Gate on profile `isLoading`; pass `initialProgram={programFromInstitute(profile?.institute)}` and `showSubmitter`.

### Mocks (`packages/api/src/thesis/mockThesisService.ts`)
- Add `submitterRole` to fixture rows so the badge renders in `VITE_USE_MOCK` mode. (Full visibility/published-only parity isn't feasible — mocks never receive caller identity today; existing gap.)

---

## Out of scope / known gaps (flagged, not addressed)
- **Chat RAG can still cite faculty-submitted theses** — Pinecone metadata (`BuildMetadataChunk`) has no submitter role; filtering citations would need metadata + re-ingest (`--reingest-all`).
- Firestore annotation rules aren't gated by thesis visibility (a student with a leaked id could read annotations; GET endpoints will 404 first).
- `GET /thesis` fetches at most **10 rows** (`Take(10)`, oldest first) — pre-existing, unchanged.
- No status whitelist on `PATCH update/status` (pre-existing).
- Mobile unchanged.

## Verification (no tests exist in repo)
1. `dotnet build server`
2. `pnpm typecheck` and `pnpm lint`
3. Manual smoke (server + web + desktop, live or mock):
   - Web student: registry defaults to own institute, only Indexed rows, switch to All/other institute works, search results respect institute chip.
   - Web faculty: only Indexed + own submission; opening own thesis → view-only + "Submit a Revised Version"; other theses → reviewer mode intact.
   - Desktop Admin: badge shows Student/Faculty/Admin; all statuses incl. Scheduled; full action set.
   - Desktop ProgramHead: approve/request revision/reject work (approve no longer 403s).
   - Desktop Faculty: **no** moderation actions; direct `PATCH update/status` with a faculty token → 403.
   - Student token → `GET /thesis/{facultyThesisId}` → 404; Admin + submitting faculty → 200.

---

## Status: IMPLEMENTED (uncommitted, per instructions)

All changes above are in the working tree � **nothing committed or pushed**.

### Verification done
- `dotnet build server` ? **0 errors**
- `pnpm typecheck` ? all 8 workspace projects pass
- `pnpm build:web` (`tsc -b && vite build`) ? passes (caught and fixed an `AuthUser` union narrowing issue on `profile.institute`, now guarded with `"institute" in profile` like `Announcements.tsx`)
- Root `eslint .` ? clean. Desktop lint: 1 pre-existing warning (`electron.d.ts`); mobile lint: 2 pre-existing `expo-camera` import errors in files untouched by this work
- **EF translation verified** (throwaway console project against `AppDbContext`, now deleted): the visibility predicate compiles to
  `WHERE (UploadedById = @id OR GroupId IS NOT NULL OR NOT EXISTS (SELECT 1 FROM [Faculty] f WHERE f.Id = t.UploadedById)) AND (Status = N''Indexed'' OR PineconeStatus = N''Indexed'' OR ...)` for students, and to no WHERE clause for admins. No live-DB run was performed.

### Still needs manual smoke (requires running server + logins)
1. Web student: registry defaults to own institute; only Indexed rows; switching institute chip refetches (`?program=`); search results respect the chip
2. Web faculty: only Indexed + own submission; own thesis opens view-only with "Submit a Revised Version"; other theses keep reviewer mode
3. Desktop Admin: Student/Faculty/Admin badge; Scheduled filterable; full action set
4. Desktop ProgramHead: approve/request revision/reject work (approve no longer 403s)
5. Desktop Faculty: no moderation buttons; direct `PATCH update/status` with a faculty token ? 403
6. Student token ? `GET /thesis/{facultyThesisId}` ? 404; Admin + submitting faculty ? 200
