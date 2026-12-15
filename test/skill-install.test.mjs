import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = path.join(packageRoot, "bin", "t3-profile.mjs");
const bundledSkillMd = fs.readFileSync(path.join(packageRoot, "skills", "t3-profile", "SKILL.md"), "utf8");

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "t3-profile-skill-install-"));
after(() => fs.rmSync(tempRoot, { recursive: true }));

const makeHome = ({ claude = true, codex = true } = {}) => {
  const home = fs.mkdtempSync(path.join(tempRoot, "home-"));
  if (claude) fs.mkdirSync(path.join(home, ".claude"));
  if (codex) fs.mkdirSync(path.join(home, ".codex"));
  return home;
};

const skillPaths = (home) => ({
  shared: path.join(home, ".agents", "skills", "t3-profile"),
  claude: path.join(home, ".claude", "skills", "t3-profile"),
  codex: path.join(home, ".codex", "skills", "t3-profile"),
});

// Drop the real Claude Code and Codex homes so only the temp HOME and explicit overrides apply
const run = (home, args, env = {}) => {
  const { CLAUDE_CONFIG_DIR, CODEX_HOME, ...baseEnv } = process.env;
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: packageRoot,
    encoding: "utf8",
    timeout: 10000,
    env: { ...baseEnv, HOME: home, ...env },
  });
};

const installOk = (home, target, env) => {
  const result = run(home, ["install", "--skills", target], env);
  assert.equal(result.status, 0, result.stderr);
  return result;
};

const actions = (stdout) => stdout.split("\n").filter((line) => /^(removed|installed|linked)-skill=/.test(line));

const exists = (entry) => Boolean(fs.lstatSync(entry, { throwIfNoEntry: false }));

const writeSkill = (directory, text) => {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "SKILL.md"), text);
};

const writeUnrelated = (home) => {
  const entries = [
    path.join(home, ".claude", "skills", "synced"),
    path.join(home, ".claude", "skills", ".trash", "t3-profile"),
    path.join(home, ".claude", "skills", "other"),
    path.join(home, ".codex", "skills", ".system", "t3-profile"),
    path.join(home, ".codex", "skills", "other"),
    path.join(home, ".agents", "skills", "other"),
  ];
  for (const entry of entries) writeSkill(entry, "unrelated");
  return entries;
};

const assertUnrelatedKept = (entries) => {
  for (const entry of entries) {
    assert.equal(fs.readFileSync(path.join(entry, "SKILL.md"), "utf8"), "unrelated", entry);
  }
};

const assertCopy = (directory) => {
  assert.ok(fs.lstatSync(directory).isDirectory(), `${directory} should be a real folder`);
  assert.equal(fs.readFileSync(path.join(directory, "SKILL.md"), "utf8"), bundledSkillMd);
  assert.ok(fs.existsSync(path.join(directory, "agents", "openai.yaml")));
};

const assertLink = (link, target) => {
  assert.ok(fs.lstatSync(link).isSymbolicLink(), `${link} should be a link`);
  assert.equal(fs.readlinkSync(link), target);
  assert.equal(fs.readFileSync(path.join(link, "SKILL.md"), "utf8"), bundledSkillMd);
};

test("agents installs one shared copy, links Claude Code to it and removes the legacy Codex copy", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  const unrelated = writeUnrelated(home);
  writeSkill(skills.codex, "stale");

  const result = installOk(home, "agents");

  assertCopy(skills.shared);
  assertLink(skills.claude, skills.shared);
  assert.equal(exists(skills.codex), false);
  assertUnrelatedKept(unrelated);
  assert.match(result.stdout, /^target=agents$/m);
  assert.deepEqual(actions(result.stdout), [
    `removed-skill=${skills.codex}`,
    `installed-skill=${skills.shared}`,
    `linked-skill=${skills.claude} -> ${skills.shared}`,
  ]);
});

test("claude installs into CLAUDE_CONFIG_DIR and removes the shared and legacy Codex copies", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  const unrelated = writeUnrelated(home);
  const claudeHome = path.join(home, "claude-config");
  const claudeSkill = path.join(claudeHome, "skills", "t3-profile");
  fs.mkdirSync(claudeHome);
  writeSkill(skills.shared, "stale");
  writeSkill(skills.codex, "stale");

  const result = installOk(home, "claude", { CLAUDE_CONFIG_DIR: claudeHome });

  assertCopy(claudeSkill);
  assert.equal(exists(skills.claude), false);
  assert.equal(exists(skills.shared), false);
  assert.equal(exists(skills.codex), false);
  assertUnrelatedKept(unrelated);
  assert.deepEqual(actions(result.stdout), [
    `removed-skill=${skills.codex}`,
    `removed-skill=${skills.shared}`,
    `installed-skill=${claudeSkill}`,
  ]);
});

test("codex installs the shared copy without a Claude Code link and removes the other copies", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  const unrelated = writeUnrelated(home);
  const codexHome = path.join(home, "codex-home");
  const codexSkill = path.join(codexHome, "skills", "t3-profile");
  installOk(home, "agents");
  writeSkill(codexSkill, "stale");
  // Outside CODEX_HOME, so the installer must leave it
  writeSkill(skills.codex, "default codex home");

  const result = installOk(home, "codex", { CODEX_HOME: codexHome });

  assertCopy(skills.shared);
  assert.equal(exists(skills.claude), false);
  assert.equal(exists(codexSkill), false);
  assert.equal(fs.readFileSync(path.join(skills.codex, "SKILL.md"), "utf8"), "default codex home");
  assertUnrelatedKept(unrelated);
  assert.deepEqual(actions(result.stdout), [
    `removed-skill=${codexSkill}`,
    `removed-skill=${skills.claude}`,
    `installed-skill=${skills.shared}`,
  ]);
});

test("reinstalling replaces an existing folder or link without following the link", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  const checkout = path.join(home, "checkout", "t3-profile");
  writeSkill(checkout, "checkout");
  fs.mkdirSync(path.dirname(skills.shared), { recursive: true });
  fs.symlinkSync(checkout, skills.shared);
  writeSkill(skills.claude, "stale");
  fs.writeFileSync(path.join(skills.claude, "leftover.md"), "stale");

  installOk(home, "agents");

  assertCopy(skills.shared);
  assertLink(skills.claude, skills.shared);
  assert.equal(fs.readFileSync(path.join(checkout, "SKILL.md"), "utf8"), "checkout");

  fs.writeFileSync(path.join(skills.shared, "leftover.md"), "stale");
  const again = installOk(home, "agents");

  assertCopy(skills.shared);
  assertLink(skills.claude, skills.shared);
  assert.equal(exists(path.join(skills.shared, "leftover.md")), false);
  assert.deepEqual(actions(again.stdout), [
    `installed-skill=${skills.shared}`,
    `linked-skill=${skills.claude} -> ${skills.shared}`,
  ]);

  installOk(home, "claude");

  assertCopy(skills.claude);
  assert.equal(exists(skills.shared), false);
  assert.equal(fs.readFileSync(path.join(checkout, "SKILL.md"), "utf8"), "checkout");
});

test("a missing Claude Code or Codex home is never created", () => {
  const home = makeHome({ claude: false, codex: false });
  const skills = skillPaths(home);
  const claudeHome = path.join(home, ".claude");
  const codexHome = path.join(home, ".codex");

  const agents = installOk(home, "agents");
  assertCopy(skills.shared);
  assert.match(agents.stdout, /^skipped-claude-link=Claude Code home not found at .*\.claude\b/m);
  assert.deepEqual(actions(agents.stdout), [`installed-skill=${skills.shared}`]);

  const missingConfig = path.join(home, "missing-claude-config");
  for (const env of [{}, { CLAUDE_CONFIG_DIR: missingConfig }]) {
    const claude = run(home, ["install", "--skills", "claude"], env);
    assert.notEqual(claude.status, 0);
    assert.match(claude.stderr, /Claude Code home not found/);
  }
  fs.symlinkSync(missingConfig, claudeHome);
  assert.notEqual(run(home, ["install", "--skills", "claude"]).status, 0);
  fs.unlinkSync(claudeHome);
  // A failed claude install leaves the shared copy in place
  assertCopy(skills.shared);

  installOk(home, "codex");
  assertCopy(skills.shared);

  assert.equal(exists(claudeHome), false);
  assert.equal(exists(missingConfig), false);
  assert.equal(exists(codexHome), false);
});

test("the legacy Codex copy is removed through a linked skills folder", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  const unrelated = writeUnrelated(home);
  const shadowHome = path.join(home, "shadow-codex");
  const shadowSkills = path.join(shadowHome, "skills");
  fs.mkdirSync(shadowHome);
  fs.symlinkSync(path.join(home, ".codex", "skills"), shadowSkills);

  for (const target of ["agents", "codex"]) {
    writeSkill(skills.codex, "stale");
    const result = installOk(home, target, { CODEX_HOME: shadowHome });

    assert.equal(exists(skills.codex), false);
    assert.ok(fs.lstatSync(shadowSkills).isSymbolicLink());
    assert.ok(actions(result.stdout).includes(`removed-skill=${path.join(shadowSkills, "t3-profile")}`));
    assertCopy(skills.shared);
  }
  assertUnrelatedKept(unrelated);
});

test("a Claude Code skills folder linked to the shared one keeps a readable copy", () => {
  const home = makeHome();
  const skills = skillPaths(home);
  fs.mkdirSync(path.dirname(skills.shared), { recursive: true });
  fs.symlinkSync(path.dirname(skills.shared), path.join(home, ".claude", "skills"));

  for (const target of ["agents", "agents", "claude", "codex"]) {
    const result = installOk(home, target);

    assertCopy(skills.shared);
    assert.equal(fs.readFileSync(path.join(skills.claude, "SKILL.md"), "utf8"), bundledSkillMd);
    if (target === "agents") {
      assert.match(result.stdout, /^claude-skill=.* already reads the shared copy/m);
      assert.doesNotMatch(result.stdout, /^linked-skill=/m);
    }
  }
});

test("install requires exactly one known target", () => {
  const home = makeHome();
  const cases = [
    ["install"],
    ["install", "agents"],
    ["install", "--skills"],
    ["install", "--skills", "both"],
    ["install", "--skills", "agents", "claude"],
    ["install", "--skills", "agents", "--skills", "codex"],
  ];
  for (const args of cases) {
    const result = run(home, args);
    assert.notEqual(result.status, 0, `${args.join(" ")} unexpectedly succeeded`);
    assert.match(result.stderr, /t3-profile install --skills <agents\|claude\|codex>/);
    assert.match(result.stderr, /agents\s+Claude Code and Codex/);
  }
  assert.equal(exists(path.join(home, ".agents")), false);
  assert.equal(exists(path.join(home, ".claude", "skills")), false);
});

test("help says agents means both Claude Code and Codex and shows the configured paths", () => {
  const home = makeHome();
  const claudeHome = path.join(home, "claude-config");
  const result = run(home, ["--help"], { CLAUDE_CONFIG_DIR: claudeHome });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /install --skills <agents\|claude\|codex>/);
  assert.match(result.stdout, /agents\s+Claude Code and Codex/);
  assert.ok(result.stdout.includes(path.join(claudeHome, "skills", "t3-profile")));
  assert.ok(result.stdout.includes(path.join(home, ".agents", "skills", "t3-profile")));
});
