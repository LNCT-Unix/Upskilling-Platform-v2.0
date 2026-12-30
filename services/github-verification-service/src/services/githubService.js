import { Octokit } from "@octokit/rest";

const IGNORED_PATH_PATTERNS = [
  /^node_modules\//,
  /\/node_modules\//,
  /^dist\//,
  /^build\//,
  /^target\//,
  /^\.git\//,
  /^\.github\//,
  /^\.mvn\//,
  /^\.gradle\//,
  /(^|\/)(mvnw|mvnw\.cmd|gradlew|gradlew\.bat)$/i,
  /^\.(editorconfig|gitignore|gitattributes)$/i,
  /\/LICENSE(\..*)?$/i,
  /^LICENSE(\..*)?$/i,
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /\.env/i,
  /\.(png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|pdf|zip|exe|bin|jar|class)$/i,
];

const SOURCE_CODE_EXT = /\.(java|kt|scala|js|jsx|mjs|cjs|ts|tsx|py|go|rs|c|h|cpp|hpp|cs|rb|php|swift|sql)$/i;

const MAX_FILES = 6;
const MAX_TOTAL_CHARS = 8000;

function createOctokit(token) {
  return new Octokit({
    auth: token,
    userAgent: "upskilling-platform-github-verifier",
  });
}

export function normalizeTargetPath(rawPath) {
  if (!rawPath || typeof rawPath !== "string") return "";
  const cleaned = rawPath.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!cleaned) return "";

  if (cleaned.split("/").some((part) => part === "..")) {
    const err = new Error("Invalid targetPath: path traversal is not allowed");
    err.statusCode = 400;
    throw err;
  }
  return cleaned;
}

export function matchesTargetPath(filePath, targetPath) {
  if (!targetPath) return true;
  return filePath === targetPath || filePath.startsWith(`${targetPath}/`);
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
      code: clipped,
    });
    totalChars += clipped.length;
  }

  return selected;
}

async function resolveBranchAndPath(octokit, owner, repo, requestedBranch, rawTargetPath) {
  if (!requestedBranch) {
    return { branch: null, commitSha: null, targetPath: rawTargetPath };
  }

  const parts = rawTargetPath ? rawTargetPath.split("/").filter(Boolean) : [];
  for (let i = 0; i <= parts.length; i++) {
    const candidateBranch = [requestedBranch, ...parts.slice(0, i)].join("/");
    const remainingPath = parts.slice(i).join("/");
    try {
      const { data: branchData } = await octokit.rest.repos.getBranch({
        owner,
        repo,
        branch: candidateBranch,
      });
      return {
        branch: candidateBranch,
        commitSha: branchData.commit.sha,
        targetPath: remainingPath,
      };
    } catch (err) {
      if (err?.status !== 404 || i === parts.length) throw err;
    }
  }
}

export async function fetchRepoFiles(octokit, { owner, repo, branch, candidatePaths }) {
  const fetched = [];
  for (const filePath of candidatePaths) {
    if (fetched.length >= MAX_FILES) break;
    try {
      const { data } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: filePath,
        ref: branch,
      });
      if (!Array.isArray(data) && data.type === "file" && data.content) {
        const content = Buffer.from(data.content, "base64").toString("utf8");
        if (content.trim()) {
          fetched.push({ filename: filePath, status: "existing", content });
        }
      }
    } catch (err) {
      // Skip unreadable/missing individual files unless rate-limited
      if (err?.status === 403 && /rate limit/i.test(err?.message || "")) {
        throw err;
      }
    }
  }
  return capFilesForLlm(fetched);
}

export async function fetchPublicRepoForVerification({
  owner,
  repo,
  branch: requestedBranch = null,
  targetPath: rawTargetPath = "",
  token,
}) {
  const octokit = createOctokit(token);
  let targetPath = normalizeTargetPath(rawTargetPath);

  const { data: repoData } = await octokit.rest.repos.get({ owner, repo });
  const initialBranch = (requestedBranch && String(requestedBranch).trim()) || repoData.default_branch;

  const resolved = await resolveBranchAndPath(octokit, owner, repo, initialBranch, targetPath);
  const branch = resolved.branch;
  const commitSha = resolved.commitSha;
  targetPath = resolved.targetPath;

  // Fast path: when targeting a single file or verifying a target directory exists
  if (targetPath) {
    let targetData;
    try {
      ({ data: targetData } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: targetPath,
        ref: branch,
      }));
    } catch (err) {
      if (err?.status === 404) {
        const notFound = new Error(`Target path not found in repository: "${targetPath}"`);
        notFound.statusCode = 404;
        throw notFound;
      }
      throw err;
    }

    if (!Array.isArray(targetData) && targetData.type === "file") {
      if (!isRelevantFile(targetData.path) || !targetData.content) {
        const invalidFile = new Error(`Target file is not a readable code file: "${targetPath}"`);
        invalidFile.statusCode = 400;
        throw invalidFile;
      }

      const files = capFilesForLlm([
        {
          filename: targetData.path,
          status: "existing",
          content: Buffer.from(targetData.content, "base64").toString("utf8"),
        },
      ]);

      return {
        repositoryFullName: `${owner}/${repo}`,
        branch,
        commitSha,
        targetPath,
        files,
      };
    }
  }

  const { data: treeData } = await octokit.rest.git.getTree({
    owner,
    repo,
    tree_sha: branch,
    recursive: "1",
  });

  const allRelevant = (treeData.tree || [])
    .filter((item) => item.type === "blob" && matchesTargetPath(item.path, targetPath) && isRelevantFile(item.path))
    .map((item) => item.path);

  const sourceFiles = allRelevant.filter((p) => SOURCE_CODE_EXT.test(p));
  const otherFiles = allRelevant.filter((p) => !SOURCE_CODE_EXT.test(p));
  const candidatePaths = [...sourceFiles, ...otherFiles];

  const files = await fetchRepoFiles(octokit, { owner, repo, branch, candidatePaths });

  return {
    repositoryFullName: `${owner}/${repo}`,
    branch,
    commitSha,
    targetPath,
    files,
  };
}
