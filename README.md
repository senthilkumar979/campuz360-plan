# Campuz360 Planning & Delivery Dashboard

A public, read-only planning and delivery workspace for **Campuz360**, a college digital-transformation initiative by MentorBridge. This repository contains the platform specification, user-story backlog, and a lightweight dashboard that brings planning information together with delivery evidence from GitHub.

> **Planning repository:** [senthilkumar979/campuz360-plan](https://github.com/senthilkumar979/campuz360-plan)  
> **Implementation repository:** [senthilkumar979/campuz360](https://github.com/senthilkumar979/campuz360)  
> **Live planning site:** [Campuz360](https://senthilkumar979.github.io/campuz360-plan/)  
> **User-story backlog:** [Open the backlog dashboard](https://senthilkumar979.github.io/campuz360-plan/backlog.html)

---

## What this repository provides

- **Platform overview** — the seven-module microfrontend architecture, technology choices, delivery approach and definition of done.
- **User-story backlog** — module-based story browsing, story details and implementation tracking.
- **Delivery visibility** — GitHub pull requests, contributor attribution, story-to-PR links and CI check information.
- **Automated snapshot sync** — a scheduled GitHub Actions workflow that refreshes delivery data from the implementation repository.

The dashboard is designed for transparent project tracking. It is **public and read-only**: students and other viewers do not update story status or ownership through the website. Planning changes are made through reviewed repository changes.

## Platform modules

The Campuz360 platform is organised into seven independently deployable microfrontend modules:

| Module | Responsibility |
|---|---|
| Authorisation | Identity, authentication and access control |
| Nexus | Shared platform capabilities and integration |
| Shell | Host application, global layout and navigation |
| Flow | Workflow and process experiences |
| Connect | Communication and collaboration |
| Sphere | Community and campus experiences |
| Residence | Accommodation and residence-related experiences |
| Pulse | Updates, events and engagement |

See [index.html](index.html) for the platform overview and [backlog.html](backlog.html) for the detailed story specification. The backlog is the source of truth for story definitions and acceptance criteria.

## Repository structure

```text
.
├── index.html                         # Platform overview and architecture
├── backlog.html                       # Interactive user-story backlog dashboard
├── data/
│   └── github-delivery.json           # Generated GitHub delivery snapshot
├── scripts/
│   └── sync-github-delivery.mjs       # Fetches and publishes delivery data
├── .github/
│   └── workflows/
│       └── sync-github-delivery.yml   # Scheduled and manual snapshot sync
├── docs/
│   ├── backlog-dashboard-implementation.md
│   ├── github-delivery.schema.json
│   └── github-webhook-setup.md
├── package.json
└── README.md
```

## Delivery data synchronisation

The workflow in [`.github/workflows/sync-github-delivery.yml`](.github/workflows/sync-github-delivery.yml) runs every 15 minutes and can also be started manually using **Actions → Sync GitHub delivery snapshot → Run workflow**.

It runs [`scripts/sync-github-delivery.mjs`](scripts/sync-github-delivery.mjs), which:

1. Reads pull requests from `senthilkumar979/campuz360`.
2. Extracts story references from PR descriptions, titles and branch names.
3. Collects public contributor profile details.
4. Reads check runs for open pull requests.
5. Generates the snapshot at `data/github-delivery.json` in this repository.
6. Avoids a repository commit when the snapshot has not materially changed.

The dashboard consumes the generated snapshot; it does not need a GitHub token in the browser.

### Required GitHub Actions secrets

Configure these repository secrets in **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
|---|---|
| `APP_ID` | GitHub App ID |
| `APP_PRIVATE_KEY` | GitHub App private key |
| `APP_INSTALLATION_ID` | Installation ID for the GitHub App |

The workflow creates a short-lived installation token. The GitHub App must be installed on both `campuz360` and `campuz360-plan`, with permissions sufficient to read pull requests and check runs from the implementation repository and write the generated snapshot to the planning repository. Keep the private key and all tokens in GitHub Actions secrets; never commit them or expose them to client-side code.

### Run the synchronisation locally

Requirements:

- Node.js 20 or later.
- A GitHub App installation token with the repository access described above.

Then run:

```bash
GH_APP_TOKEN="<installation-token>" node scripts/sync-github-delivery.mjs
```

The script uses Node's built-in `fetch` and does not require an install step. It writes the generated snapshot through the GitHub Contents API.

## Local preview

The site is static HTML, CSS and JavaScript. No frontend build step is required.

For a local preview, run a static server from the repository root, for example:

```bash
npx serve .
```

Then open the local URL printed by the server. You can also open `index.html` directly, but a local HTTP server is recommended so browser fetches of JSON data behave consistently.

## Documentation

- [Backlog dashboard implementation baseline](docs/backlog-dashboard-implementation.md) — architecture decisions, access model, delivery contract and implementation phases.
- [GitHub delivery schema](docs/github-delivery.schema.json) — structure of the generated delivery snapshot.
- [GitHub webhook setup notes](docs/github-webhook-setup.md) — webhook integration reference and configuration notes.

## Contribution and change management

- Keep story definitions and acceptance criteria in the planning repository.
- Make changes through small, reviewable commits or pull requests.
- Preserve existing story identifiers and module ownership when editing the backlog.
- Do not treat an automatically detected story-to-PR match as verified unless it has been reviewed.
- Do not mark a story complete solely because a PR was merged. Completion must satisfy the agreed definition of done and be accepted through the planning process.
- Keep generated delivery data separate from manually maintained planning content.

## Project principles

- **Clear ownership:** each module and story should have an identifiable owner.
- **Independent delivery:** microfrontends should be developed and released with clear boundaries.
- **Evidence-based progress:** use PR and CI evidence without turning activity counts into individual performance scores.
- **Quality first:** type checks, tests and builds are required delivery gates.
- **Safe by default:** the public dashboard is read-only and credentials remain server-side.

---

**Campuz360** — a connected campus experience, built through collaborative learning and delivery.
