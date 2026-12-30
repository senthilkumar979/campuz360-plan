# Backlog Dashboard — Phase 0 Audit and Implementation Baseline

**Status:** Phase 0 complete; implementation branch prepared  
**Branch:** `feat/backlog-dashboard-foundation`  
**Planning source:** `backlog.html` on `main`  
**Webhook source:** `senthilkumar979/campuz360` only  
**Audience:** Public read-only dashboard  
**Administrator:** Project owner (Senthil)  
**Database:** No new Supabase project; no dashboard database in Phase 1

## 1. Decisions confirmed

| Area | Decision |
|---|---|
| Webhook repository | `senthilkumar979/campuz360` |
| Authentication | None for dashboard viewers |
| Student editing | Not allowed |
| Administration | Project owner only, through reviewed GitHub changes |
| Mandatory CI | `typecheck`, `test`, `build` |
| Planning specification | `campuz360-plan/backlog.html` |
| Delivery integration | GitHub webhooks, plus reconciliation |
| Dashboard | Public and read-only |

No administrative write API will be exposed by the public dashboard. Story specification, lifecycle overrides and ownership changes are made through GitHub commits/PRs in the planning repository.

## 2. Phase 0 repository audit

### 2.1 Planning repository

Repository: `senthilkumar979/campuz360-plan`

The default branch is `main`. Root contents include:

- `backlog.html` — 253,285 bytes at audit time.
- `index.html` — 71,404 bytes.
- `favicon.ico`.
- `.gitlab-ci`.

The backlog file blob audited was:

`8e12a996d27a5a2c91d546aba87cbd7ff22d393d`

The source contains 76 unique story identifiers, grouped as follows:

| Module | Prefix | Stories |
|---|---|---:|
| Authorisation | AUT | 20 |
| Nexus | NEX | 12 |
| Shell | SHL | 13 |
| Flow | FLW | 7 |
| Connect | CON | 6 |
| Sphere | SPH | 6 |
| Residence | RES | 6 |
| Pulse | PLS | 6 |
| **Total** | | **76** |

Existing implementation attribution and completion data are present. They must be preserved during the dashboard work and reconciled against GitHub evidence before any status migration. Existing status, dependency and risk-related content should be normalised rather than discarded.

### 2.2 Implementation repository

Repository: `senthilkumar979/campuz360`

Verified repository facts:

- Default branch: `main`.
- Monorepo using pnpm and Turborepo.
- Node.js engine: 22 or later.
- Package manager: pnpm 9.15.4.
- Root scripts include `typecheck`, `test`, and `build`.
- Existing GitHub Actions workflow: `.github/workflows/ci.yml`.
- Workflow state: active.

The existing CI workflow runs:

1. `pnpm install --frozen-lockfile`
2. `pnpm typecheck`
3. `pnpm test`
4. `pnpm build`

These three checks are the mandatory dashboard quality gates. The workflow currently executes them in one job named `check`; individual step conclusions should be captured from workflow-job step data, not inferred from a single overall check name.

### 2.3 Repository instructions

The implementation repository's `AGENTS.md` describes Campuz360 as a seven-vertical Next.js MFE monorepo with a shared Supabase backend for the application. It also requires route-based MFEs, use of shared packages, RLS on new public tables, and small story-aligned changes.

This dashboard is a planning-repository capability. It must not introduce a second application backend or modify the Campuz360 application Supabase schema merely to store dashboard telemetry.

## 3. Architecture decision: no new database in Phase 1

Do not create a new Supabase project for the dashboard.

Do not couple dashboard telemetry to the Campuz360 application database in the first release.

Use a generated, versioned delivery snapshot in the planning repository:

`data/github-delivery.json`

The public dashboard fetches this file and joins it with the story definitions already present in `backlog.html`.

### Data flow

```text
GitHub: senthilkumar979/campuz360
       |
       | pull_request, pull_request_review,
       | push, check_run, check_suite
       v
Vercel webhook receiver
       |
       | verify HMAC signature
       | validate repository and event
       | deduplicate delivery ID
       v
Fetch authoritative GitHub state
       |
       | PR metadata, commits, reviews,
       | check runs / workflow job steps
       v
Normalise delivery snapshot
       |
       | GitHub App installation token
       v
campuz360-plan / data/github-delivery.json
       |
       v
Public read-only backlog dashboard
```

The Vercel function must not use local disk or in-memory state as durable storage. The GitHub delivery ID and event cursor should be represented in the generated snapshot or handled by a durable event store if/when event volume makes repository commits unsuitable.

### Trade-off

A JSON snapshot avoids database provisioning and keeps a reviewable history, but every accepted update can create repository write activity. Implement debounce/coalescing and avoid committing unchanged snapshots. If event volume or write contention becomes material, introduce a small managed database or durable queue as a separate reviewed architecture change.

## 4. Public access and administration

The dashboard is public and read-only.

- No login screen.
- No Supabase Auth.
- No student status mutation.
- No public lifecycle update endpoint.
- No public owner assignment endpoint.
- No administrative API.
- No GitHub token or webhook secret in browser code.

The project owner administers story metadata through GitHub changes in `campuz360-plan`. Dashboard data is generated by the integration service. Any later privileged workflow must be separately designed and protected; it must not be added as an unauthenticated endpoint.

## 5. GitHub webhook configuration

Configure a webhook on `senthilkumar979/campuz360` only.

Endpoint:

`POST /api/webhooks/github`

Content type: `application/json`

Subscribe initially to:

- `pull_request`
- `pull_request_review`
- `push`
- `check_run`
- `check_suite`

Use `X-GitHub-Delivery` as the idempotency key and validate `X-Hub-Signature-256` against the raw request body using constant-time comparison.

Allow only the configured repository full name. Reject invalid signatures and events from other repositories. Persist or durably accept an event before acknowledging it. Coalesce snapshot writes to avoid a commit per low-value event.

For correctness, fetch authoritative PR and workflow state after receiving events. Do not treat webhook payloads as a complete source for all related commits, reviews or check runs.

## 6. CI quality-gate contract

The mandatory checks are:

| Gate | Required state |
|---|---|
| Typecheck | Successful |
| Test | Successful |
| Build | Successful |

The current workflow groups all commands in one job. The integration must read the workflow job's step summaries and associate the three named command steps with the head SHA being evaluated.

Rules:

- A pending check is not passing.
- A missing step is not passing.
- A cancelled or skipped required step is not passing.
- A failure in any required command fails the CI gate.
- Results from a different commit SHA must not be applied to the current PR head.
- A story linked to multiple required PRs must satisfy the required checks for all relevant PRs before the CI gate is considered satisfied.

If workflow step names are later changed, update the mapping configuration and tests in the same change.

## 7. Snapshot data contract

Suggested file: `data/github-delivery.json`

```json
{
  "schemaVersion": 1,
  "repository": "senthilkumar979/campuz360",
  "generatedAt": "2026-12-30T00:00:00.000Z",
  "lastSuccessfulSyncAt": "2026-12-30T00:00:00.000Z",
  "pullRequests": [],
  "contributors": [],
  "storyLinks": [],
  "ci": [],
  "sync": {
    "status": "healthy",
    "lastError": null
  }
}
```

The timestamps above are illustrative only.

Each PR record should include repository, PR number, title, URL, state, draft flag, author login, base/head branch, head SHA, created/updated/merged timestamps, linked story IDs and current review summary.

Each CI record should include head SHA, workflow run ID, job ID, the three required step conclusions, overall gate result, completion timestamp and run URL.

Contributor attribution must distinguish PR author, commit author and reviewer. Do not infer co-authorship or use PR count as a performance score.

## 8. Story-to-PR mapping

Support explicit story IDs in PR title, PR body, branch name and commit message.

Mapping precedence:

1. Existing manually verified mapping.
2. Explicit ID in PR body.
3. Explicit ID in PR title.
4. Explicit ID in branch name.
5. Explicit ID in commit message.

Unverified automatic matches must be flagged for owner review. One PR may link to multiple stories and one story may link to multiple PRs.

Never infer a story from a vague title or from PR number alone.

## 9. Lifecycle and completion governance

The public dashboard displays lifecycle state but does not permit public mutation.

Recommended states:

- Draft
- Ready
- In Progress
- In Review
- QA / Testing
- Done
- Blocked

GitHub events provide delivery evidence and may inform a proposed state. They do not independently approve a story as Done.

Definition of Done:

- Acceptance criteria verified.
- Required PRs merged.
- Typecheck successful.
- Tests successful.
- Build successful.
- Regression impact reviewed.
- Evidence recorded.
- Owner/mentor acceptance documented through the planning repository's reviewed change.

## 10. Implementation phases

### Phase 0 — Baseline audit (completed)

- Confirm repositories and branches.
- Audit story count and module distribution.
- Inspect existing completion and attribution data.
- Inspect current CI workflow.
- Confirm dashboard access and administration model.
- Select no-database Phase 1 architecture.

### Phase 1 — Data contract and dashboard foundation

- Define a typed delivery snapshot schema.
- Add a safe loader with loading, empty and stale-data states.
- Add overview metrics based on actual lifecycle and delivery records.
- Preserve all existing story browsing and detail features.
- Add GitHub integration health and last-sync timestamp.

### Phase 2 — Webhook integration

- Implement webhook receiver.
- Verify HMAC signature using raw body.
- Validate repository allowlist.
- Deduplicate delivery IDs.
- Fetch authoritative GitHub state.
- Generate and publish snapshot.
- Add reconciliation and failure reporting.

### Phase 3 — Contributor and activity views

- Separate PR authors, commit authors and reviewers.
- Add PR activity timeline.
- Add unmapped PR review list.
- Add links to source GitHub evidence.

### Phase 4 — Dependencies and roadmap

- Normalise explicitly approved dependencies.
- Detect cycles and blockers.
- Add target release metadata.
- Add roadmap and milestone views.

### Phase 5 — Quality and governance

- Implement the three mandatory CI gates.
- Link check evidence to PR head SHA.
- Show missing and failing gates.
- Document completion evidence and owner approval.

### Phase 6 — Hardening and rollout

- Test webhook replay and duplicate delivery.
- Test out-of-order events.
- Test GitHub API rate-limit behaviour.
- Test snapshot write conflicts.
- Test stale-data warnings.
- Validate public read-only behaviour.
- Document webhook setup and recovery.

## 11. Acceptance criteria

### Phase 1

- All 76 stories remain visible.
- Existing search, filters, module navigation, story details and copy-as-prompt continue working.
- Delivery snapshot schema is validated.
- Dashboard handles unavailable or malformed snapshot data without breaking story browsing.
- No secrets or privileged write operations exist in browser code.

### Phase 2

- Valid webhook signatures are accepted.
- Invalid signatures are rejected.
- Other repositories are rejected.
- Duplicate deliveries do not create duplicate activity.
- PR, review and CI state is refreshed.
- Snapshot writes are coalesced and unchanged snapshots are not committed.
- Reconciliation repairs missed or stale data.

### Phase 3–5

- Contributor roles are accurately distinguished.
- Story mapping supports many-to-many links.
- Dependencies are explicit and cycle-checked.
- Typecheck, test and build are individually represented.
- No story is automatically marked Done solely because a PR merged.
- All administrative specification changes remain GitHub-reviewed.

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Snapshot commit contention | Debounce, coalesce and retry with fresh base SHA |
| Missed webhook | Scheduled reconciliation |
| Duplicate webhook | Delivery ID deduplication |
| Out-of-order events | Fetch current authoritative GitHub state |
| Incorrect story mapping | Mark automatic mappings unverified |
| CI step rename | Explicit tested step-name mapping |
| Public data exposure | Publish only intended delivery metadata |
| API rate limits | Cache, conditional requests and bounded reconciliation |
| Stale dashboard | Display last successful sync and health state |

## 13. Completion definition for the foundation branch

This branch establishes the implementation baseline and decision record. It does not configure the live webhook, create secrets, deploy a Vercel endpoint or change production dashboard behaviour.

The next code change should implement Phase 1 against the existing backlog without altering story specification content or the application repository.
