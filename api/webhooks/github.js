import { createHmac, timingSafeEqual, createSign } from "node:crypto";

const SOURCE_REPO = "senthilkumar979/campuz360";
const TARGET_REPO = "senthilkumar979/campuz360-plan";
const SNAPSHOT_PATH = "data/github-delivery.json";
const API = "https://api.github.com";
const STORY_RE = /\b(AUT|NEX|SHL|FLW|CON|SPH|RES|PLS)-\d{2}\b/g;
const REQUIRED_EVENTS = new Set(["pull_request", "pull_request_review", "push", "check_run", "check_suite"]);

function json(res, status, body) {
  res.status(status).setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}
function safeEqualHex(actual, expected) {
  if (!/^sha256=[a-f0-9]{64}$/i.test(actual || "")) return false;
  const a = Buffer.from(actual.slice(7), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export function verifySignature(rawBody, signature, secret) {
  if (!secret || !signature) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(signature, expected);
}
function base64url(value) {
  return Buffer.from(value).toString("base64url");
}
function appJwt() {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!appId || !privateKey) throw new Error("GitHub App credentials are not configured");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    base64url(JSON.stringify({ iat: now - 30, exp: now + 8 * 60, iss: appId }));
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  return unsigned + "." + signer.sign(privateKey).toString("base64url");
}
async function request(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API ${response.status}: ${detail.slice(0, 500)}`);
  }
  return response.status === 204 ? null : response.json();
}
async function installationToken() {
  const installationId = process.env.GITHUB_APP_INSTALLATION_ID;
  if (!installationId) throw new Error("GITHUB_APP_INSTALLATION_ID is not configured");
  const jwt = appJwt();
  const result = await request(`${API}/app/installations/${installationId}/access_tokens`, jwt, { method: "POST" });
  return result.token;
}
async function pages(path, token) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const data = await request(`${API}/repos/${path}${separator}per_page=100&page=${page}`, token);
    if (!Array.isArray(data)) throw new Error("Unexpected GitHub collection response");
    all.push(...data);
    if (data.length < 100) break;
  }
  return all;
}
function extractIds(text) {
  return [...new Set((text || "").match(STORY_RE) || [])].sort();
}
function mapStoryLinks(prs) {
  const links = new Map();
  for (const pr of prs) {
    const candidates = [
      ["pr_body", pr.body],
      ["pr_title", pr.title],
      ["branch", pr.head.ref]
    ];
    let selected = null;
    for (const [source, value] of candidates) {
      const ids = extractIds(value);
      if (ids.length) { selected = { source, ids }; break; }
    }
    if (!selected) continue;
    for (const storyId of selected.ids) {
      const item = links.get(storyId) || { storyId, pullRequestNumbers: [], source: selected.source, verified: false };
      item.pullRequestNumbers.push(pr.number);
      links.set(storyId, item);
    }
  }
  return [...links.values()].map(item => ({ ...item, pullRequestNumbers: [...new Set(item.pullRequestNumbers)] }));
}
async function collectSnapshot(token) {
  const prs = await pages(`${SOURCE_REPO}/pulls?state=all`, token);
  const contributors = new Map();
  const pullRequests = [];
  for (const pr of prs) {
    const merged = Boolean(pr.merged_at);
    pullRequests.push({
      number: pr.number, title: pr.title, url: pr.html_url,
      state: merged ? "merged" : pr.state, draft: Boolean(pr.draft),
      author: pr.user?.login || null, baseBranch: pr.base.ref,
      headBranch: pr.head.ref, headSha: pr.head.sha,
      createdAt: pr.created_at, updatedAt: pr.updated_at,
      mergedAt: pr.merged_at, storyIds: extractIds(pr.body).length
        ? extractIds(pr.body) : extractIds(pr.title).length ? extractIds(pr.title) : extractIds(pr.head.ref)
    });
    if (pr.user?.login) {
      const entry = contributors.get(pr.user.login) || { login: pr.user.login, prAuthorCount: 0, commitCount: 0, reviewCount: 0 };
      entry.prAuthorCount++;
      contributors.set(pr.user.login, entry);
    }
  }
  pullRequests.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const snapshot = {
    schemaVersion: 1, repository: SOURCE_REPO,
    generatedAt: new Date().toISOString(),
    lastSuccessfulSyncAt: new Date().toISOString(),
    pullRequests, contributors: [...contributors.values()].sort((a,b) => a.login.localeCompare(b.login)),
    storyLinks: mapStoryLinks(prs),
    // Check-run/job step enrichment is deliberately conservative; an absent CI record
    // must not be presented as a passing gate.
    ci: [],
    sync: { status: "healthy", lastError: null }
  };
  return snapshot;
}
async function publishSnapshot(token, snapshot) {
  const url = `${API}/repos/${TARGET_REPO}/contents/${SNAPSHOT_PATH}`;
  const encoded = Buffer.from(JSON.stringify(snapshot, null, 2) + "\n").toString("base64");
  for (let attempt = 0; attempt < 3; attempt++) {
    let current = null;
    try { current = await request(url, token); } catch (error) {
      if (!String(error.message).includes("GitHub API 404")) throw error;
    }
    if (current?.content) {
      const existing = Buffer.from(current.content.replace(/\n/g, ""), "base64").toString("utf8");
      try {
        const parsed = JSON.parse(existing);
        const comparable = { ...snapshot, generatedAt: parsed.generatedAt, lastSuccessfulSyncAt: parsed.lastSuccessfulSyncAt };
        if (JSON.stringify({ ...parsed, generatedAt: null, lastSuccessfulSyncAt: null }) ===
            JSON.stringify({ ...comparable, generatedAt: null, lastSuccessfulSyncAt: null })) return false;
      } catch { /* replace malformed snapshot */ }
    }
    const body = { message: "chore(sync): refresh GitHub delivery snapshot", content: encoded, ...(current?.sha ? { sha: current.sha } : {}) };
    const response = await fetch(url, {
      method: "PUT",
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28", "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (response.ok) return true;
    if (response.status !== 409 && response.status !== 422) throw new Error(`Snapshot publish failed: GitHub API ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  throw new Error("Snapshot publish conflicted repeatedly; retry via reconciliation");
}
export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });
  const chunks = [];
  try {
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  } catch { return json(res, 400, { error: "invalid_body" }); }
  const rawBody = Buffer.concat(chunks);
  if (rawBody.length > 1024 * 1024) return json(res, 413, { error: "payload_too_large" });
  if (!verifySignature(rawBody, req.headers["x-hub-signature-256"], process.env.GITHUB_WEBHOOK_SECRET)) {
    return json(res, 401, { error: "invalid_signature" });
  }
  let payload;
  try { payload = JSON.parse(rawBody.toString("utf8")); } catch { return json(res, 400, { error: "invalid_json" }); }
  const event = req.headers["x-github-event"];
  const delivery = req.headers["x-github-delivery"];
  if (!delivery || !/^[0-9a-f-]{20,80}$/i.test(delivery)) return json(res, 400, { error: "invalid_delivery_id" });
  if (payload.repository?.full_name !== SOURCE_REPO) return json(res, 403, { error: "repository_not_allowed" });
  if (!REQUIRED_EVENTS.has(event)) return json(res, 202, { accepted: false, ignored: "event_not_subscribed" });
  try {
    const token = await installationToken();
    const snapshot = await collectSnapshot(token);
    const changed = await publishSnapshot(token, snapshot);
    return json(res, 200, { accepted: true, changed, delivery });
  } catch (error) {
    console.error("github_webhook_sync_failed", { delivery, event, message: error.message });
    return json(res, 503, { error: "sync_failed", retryable: true });
  }
}
export const config = { api: { bodyParser: false } };
