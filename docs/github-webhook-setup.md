# GitHub webhook receiver — Phase 2

## Deployment shape

The receiver is a Vercel Node.js function at `POST /api/webhooks/github`. It accepts events only from `senthilkumar979/campuz360`, validates the HMAC-SHA256 signature against the untouched request bytes, and then rebuilds a read-only snapshot from GitHub's current pull-request state. Webhook payloads are triggers, not the source of truth.

## Required environment variables

Configure these in the Vercel project settings (never in source control):

- `GITHUB_APP_ID`: numeric GitHub App ID.
- `GITHUB_APP_PRIVATE_KEY`: PEM private key; configure literal newlines or escaped `\n`.
- `GITHUB_APP_INSTALLATION_ID`: installation ID for the App installed on both repositories.
- `GITHUB_WEBHOOK_SECRET`: a long random webhook secret, matching the source repository webhook.

The GitHub App needs repository permissions:
- `campuz360`: Pull requests (read), Checks (read), Actions (read), Contents (read).
- `campuz360-plan`: Contents (read and write).

Install the App on both repositories. Use the same installation ID only when both repositories are covered by that installation. If the repositories belong to different installations, the token acquisition logic must be extended to use separate installation IDs.

## Webhook configuration

On `senthilkumar979/campuz360`, add a repository webhook:
- Payload URL: the deployed Vercel URL plus `/api/webhooks/github`.
- Content type: `application/json`.
- Secret: same value as `GITHUB_WEBHOOK_SECRET`.
- Events: Pull requests, Pull request reviews, Pushes, Check runs, Check suites.

Do not configure the webhook until the Vercel project and environment variables are ready.

## Behaviour and limitations

- Only POST is accepted; payloads are capped at 1 MiB.
- Invalid signatures return 401; other repositories return 403.
- Unsupported events are acknowledged but ignored.
- Delivery IDs are validated and returned for traceability. Repeated deliveries are safe because reconciliation fetches current state and avoids a snapshot commit when the normalized data is unchanged.
- Concurrent writes use the GitHub Contents API SHA and retry conflicts.
- Story IDs are extracted in precedence order from PR body, title, then branch. Automatically discovered links are marked unverified. Commit-message mapping and manually curated mapping precedence are not yet implemented.
- Contributor counts currently represent PR authors only. Commit-author and reviewer enrichment is deferred.
- CI step-level gates are not populated yet. The snapshot leaves `ci` empty rather than treating an aggregate check as proof that typecheck, test and build all passed.
- A missed webhook is repaired by invoking the same reconciliation logic after the endpoint is deployed. A scheduled reconciliation endpoint/workflow is not included in this commit.
- No persistent event store is used. Delivery deduplication is idempotent snapshot reconciliation, not durable event-ID storage.

## Local verification

Run the built-in Node test suite with:

```sh
node --test api/webhooks/github.test.js
```

No external package is required. Deploying, configuring secrets, creating a GitHub App, and registering the webhook are operational steps and are intentionally not performed by this change.
