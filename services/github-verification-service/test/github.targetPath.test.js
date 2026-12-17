import test from "node:test";
import assert from "node:assert/strict";
import { parseGithubUrl } from "../src/utils/parseGithubUrl.js";
import { matchesTargetPath, normalizeTargetPath } from "../src/services/githubService.js";

test("parseGithubUrl extracts owner, repo, branch, and folder/file targetPath", () => {
  assert.deepEqual(parseGithubUrl("https://github.com/developit/mitt"), {
    owner: "developit",
    repo: "mitt",
    branch: null,
    targetPath: "",
  });

  assert.deepEqual(parseGithubUrl("https://github.com/developit/mitt/tree/main/src"), {
    owner: "developit",
    repo: "mitt",
    branch: "main",
    targetPath: "src",
  });

  assert.deepEqual(parseGithubUrl("https://github.com/developit/mitt/blob/dev/src/index.ts"), {
    owner: "developit",
    repo: "mitt",
    branch: "dev",
    targetPath: "src/index.ts",
  });
});

test("normalizeTargetPath cleans slashes and rejects path traversal", () => {
  assert.equal(normalizeTargetPath("/src/controllers/"), "src/controllers");
  assert.equal(normalizeTargetPath("src\\index.ts"), "src/index.ts");
  assert.equal(normalizeTargetPath(""), "");

  assert.throws(
    () => normalizeTargetPath("../secrets.js"),
    (err) => err.statusCode === 400
  );
});

test("matchesTargetPath matches exact file or folder prefix without sibling collisions", () => {
  assert.equal(matchesTargetPath("src/auth/login.js", "src/auth"), true);
  assert.equal(matchesTargetPath("src/auth-v2/login.js", "src/auth"), false);
  assert.equal(matchesTargetPath("src/index.ts", "src/index.ts"), true);
  assert.equal(matchesTargetPath("src/index.ts.bak", "src/index.ts"), false);
  assert.equal(matchesTargetPath("anything.js", ""), true);
});
