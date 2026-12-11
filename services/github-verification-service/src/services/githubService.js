import { Octokit } from "@octokit/rest";
import{parseGithubUrl} from "../utils/parseGithubUrl.js";
const IGNORED_PATH_PATTERNS = [
  /^node_modules\//,
  /\/node_modules\//,
  /^dist\//,
  /^build\//,
  /^\.git\//,
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /\.env/i,
  /\.(png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|pdf|zip|exe|bin)$/i
];

const MAX_FILES = 10;
const MAX_TOTAL_CHARS = 20000;

function createOctokit(token) {
  return new Octokit({
    auth: token,
    userAgent: "upskilling-platform-github-verifier"
  });
}

function isRelevantFile(filePath) {
  return !IGNORED_PATH_PATTERNS.some((pattern) => pattern.test(filePath));
}

function capFilesForLlm(files) {
  const selected = [];
  let totalChars = 0;

  for (const file of files) {
    if (selected.length >= MAX_FILES) break;
    const text = file.patch || file.content || "";
    if (!text.trim()) continue;

    const remaining = MAX_TOTAL_CHARS - totalChars;
    if (remaining <= 0) break;

    const clipped = text.length > remaining ? text.slice(0, remaining) + "\n...[truncated]" : text;
    selected.push({
      filename: file.filename,
      status: file.status || "modified",
      code: clipped
    });
    totalChars += clipped.length;
  }

  return selected;
}

/**
 * Used when triggered by a GitHub `push` webhook.
 */
export async function fetchCommitDiff({ owner, repo, beforeSha, afterSha, token }) {
  const octokit = createOctokit(token);

  const { data } = await octokit.rest.repos.compareCommitsWithBasehead({
    owner,
    repo,
    basehead: `${beforeSha}...${afterSha}`
  });

  const relevant = (data.files || []).filter(
    (f) => f.status !== "removed" && isRelevantFile(f.filename) && f.patch
  );

  return capFilesForLlm(
    relevant.map((f) => ({
      filename: f.filename,
      status: f.status,
      patch: f.patch
    }))
  );
}

/**
 * Used when triggered manually (without a push diff) to inspect repo files.
 */
export async function fetchRepoSnapshot({ owner, repo, branch = "main", token }) {
  const octokit = createOctokit(token);

  const { data: treeData } = await octokit.rest.git.getTree({
    owner,
    repo,
    tree_sha: branch,
    recursive: "1"
  });

  const candidatePaths = (treeData.tree || [])
    .filter((item) => item.type === "blob" && isRelevantFile(item.path))
    .slice(0, MAX_FILES)
    .map((item) => item.path);

  const fetched = await Promise.all(
    candidatePaths.map(async (filePath) => {
      const { data } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: filePath,
        ref: branch
      });

      if (Array.isArray(data) || data.type !== "file" || !data.content) {
        return null;
      }

      return {
        filename: filePath,
        status: "existing",
        content: Buffer.from(data.content, "base64").toString("utf8")
      };
    })
  );

  return capFilesForLlm(fetched.filter(Boolean));
}

export async function fetchPublicRepoForVerification({ repoUrl, branch, token }) {
  // anni bhai yaha likhna isake andar se repo fetch krva lena
  throw new Error("fetchPublicRepoForVerification not implemented yet");
}