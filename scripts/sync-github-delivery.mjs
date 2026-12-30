const SOURCE_REPO = "senthilkumar979/campuz360";
const TARGET_REPO = "senthilkumar979/campuz360-plan";
const SNAPSHOT_PATH = "data/github-delivery.json";
const API = "https://api.github.com";
const STORY_RE = /\b(AUT|NEX|SHL|FLW|CON|SPH|RES|PLS)-\d{2}\b/g;
const token = process.env.GH_APP_TOKEN;

if (!token) throw new Error("GH_APP_TOKEN is missing");

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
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

async function listPullRequests() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const rows = await api(`/repos/${SOURCE_REPO}/pulls?state=all&per_page=100&page=${page}`);
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

function extractIds(value) {
  return [...new Set((value || "").match(STORY_RE) || [])].sort();
}

function mapStoryLinks(prs) {
  const links = new Map();
  for (const pr of prs) {
    const candidates = [["pr_body", pr.body], ["pr_title", pr.title], ["branch", pr.head.ref]];
    let selected = null;
    for (const [source, value] of candidates) {
      const ids = extractIds(value);
      if (ids.length) { selected = { source, ids }; break; }
    }
    if (!selected) continue;
    for (const storyId of selected.ids) {
      const item = links.get(storyId) || {
        storyId, pullRequestNumbers: [], source: selected.source, verified: false
      };
      item.pullRequestNumbers.push(pr.number);
      links.set(storyId, item);
    }
  }
  return [...links.values()].map(item => ({
    ...item, pullRequestNumbers: [...new Set(item.pullRequestNumbers)]
  }));
}

const prs = await listPullRequests();
const profileCache = new Map();
async function getPublicProfile(login) {
  if (!login) return { login: null, name: null, avatarUrl: null, profileUrl: null };
  if (profileCache.has(login)) return profileCache.get(login);
  try {
    const profile = await api(`/users/${encodeURIComponent(login)}`);
    const value = {
      login,
      name: profile.name || null,
      avatarUrl: profile.avatar_url || null,
      profileUrl: profile.html_url || `https://github.com/${login}`
    };
    profileCache.set(login, value);
    return value;
  } catch (error) {
    console.warn(`Could not resolve public profile for ${login}: ${error.message}`);
    const value = { login, name: null, avatarUrl: null, profileUrl: `https://github.com/${login}` };
    profileCache.set(login, value);
    return value;
  }
}
const contributors = new Map();
const pullRequests = prs.map(pr => {
  const merged = Boolean(pr.merged_at);
  if (pr.user?.login) {
    const item = contributors.get(pr.user.login) || {
      login: pr.user.login, name: null, avatarUrl: null, profileUrl: `https://github.com/${pr.user.login}`, prAuthorCount: 0, commitCount: 0, reviewCount: 0
    };
    item.prAuthorCount++;
    contributors.set(pr.user.login, item);
  }
  const bodyIds = extractIds(pr.body);
  const titleIds = extractIds(pr.title);
  return {
    number: pr.number,
    title: pr.title,
    url: pr.html_url,
    state: merged ? "merged" : pr.state,
    draft: Boolean(pr.draft),
    author: pr.user?.login || null,
    baseBranch: pr.base.ref,
    headBranch: pr.head.ref,
    headSha: pr.head.sha,
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
    mergedAt: pr.merged_at,
    storyIds: bodyIds.length ? bodyIds : titleIds.length ? titleIds : extractIds(pr.head.ref)
  };
}).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

for (const contributor of contributors.values()) {
  Object.assign(contributor, await getPublicProfile(contributor.login));
}
const authorProfiles = new Map([...contributors.values()].map(profile => [profile.login, profile]));
for (const pr of pullRequests) {
  pr.authorProfile = pr.author ? authorProfiles.get(pr.author) || await getPublicProfile(pr.author) : null;
}

async function listCheckRuns(sha) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const result = await api(`/repos/${SOURCE_REPO}/commits/${sha}/check-runs?per_page=100&page=${page}`);
    const rows = result.check_runs || [];
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

const ci = [];
for (const pr of pullRequests.filter(item => item.state === "open")) {
  const checks = await listCheckRuns(pr.headSha);
  for (const check of checks) {
    const conclusion = check.conclusion || null;
    const overall = conclusion === "failure" || conclusion === "timed_out" || conclusion === "action_required"
      ? "failure"
      : check.status !== "completed" ? "pending"
      : conclusion === "success" || conclusion === "neutral" || conclusion === "skipped" ? "success"
      : "unknown";
    ci.push({
      pullRequestNumber: pr.number,
      pullRequestTitle: pr.title,
      headSha: pr.headSha,
      name: check.name,
      status: check.status,
      conclusion,
      url: check.html_url || check.details_url || pr.url,
      startedAt: check.started_at || null,
      completedAt: check.completed_at || null,
      gates: { overall }
    });
  }
}

const now = new Date().toISOString();
const snapshot = {
  schemaVersion: 1,
  repository: SOURCE_REPO,
  generatedAt: now,
  lastSuccessfulSyncAt: now,
  pullRequests,
  contributors: [...contributors.values()].sort((a, b) => a.login.localeCompare(b.login)),
  storyLinks: mapStoryLinks(prs),
  ci,
  sync: { status: "healthy", lastError: null }
};

const path = `/repos/${TARGET_REPO}/contents/${SNAPSHOT_PATH}`;
let current = null;
try { current = await api(path); }
catch (error) {
  if (!String(error.message).includes("GitHub API 404")) throw error;
}

if (current?.content) {
  const existingText = Buffer.from(current.content.replace(/\n/g, ""), "base64").toString("utf8");
  try {
    const existing = JSON.parse(existingText);
    const normalize = value => ({ ...value, generatedAt: null, lastSuccessfulSyncAt: null });
    if (JSON.stringify(normalize(existing)) === JSON.stringify(normalize(snapshot))) {
      console.log("Snapshot unchanged; no commit required.");
      process.exit(0);
    }
  } catch { /* replace malformed or obsolete snapshot */ }
}

await api(path, {
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    message: "chore(sync): refresh GitHub delivery snapshot",
    content: Buffer.from(JSON.stringify(snapshot, null, 2) + "\n").toString("base64"),
    ...(current?.sha ? { sha: current.sha } : {})
  })
});
console.log(`Published ${pullRequests.length} pull requests to ${TARGET_REPO}/${SNAPSHOT_PATH}`);
