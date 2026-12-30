export function parseGithubUrl(repoUrl) {
  if (!repoUrl || typeof repoUrl !== "string") {
    throw new Error("Repository URL or full name is required");
  }

  const trimmed = repoUrl.trim();
  let pathPart = trimmed;

  const sshMatch = trimmed.match(/^git@([^:]+):([^/]+)\/(.+)$/i);
  if (sshMatch) {
    if (sshMatch[1].toLowerCase() !== "github.com") {
      throw new Error("Only github.com URLs are supported");
    }
    pathPart = `${sshMatch[2]}/${sshMatch[3]}`;
  } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const parsed = new URL(trimmed);
    if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") {
      throw new Error("Only github.com URLs are supported");
    }
    pathPart = parsed.pathname;
  }

  const segments = pathPart.replace(/^\/+|\/+$/g, "").split("/");
  if (segments.length < 2 || !segments[0] || !segments[1]) {
    throw new Error(`Invalid GitHub repository identifier: "${repoUrl}"`);
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");

  let branch = null;
  let targetPath = "";
  if ((segments[2] === "tree" || segments[2] === "blob") && segments[3]) {
    branch = decodeURIComponent(segments[3]);
    targetPath = segments.slice(4).map(decodeURIComponent).join("/");
  }

  return { owner, repo, branch, targetPath };
}
