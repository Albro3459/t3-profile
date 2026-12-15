import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { claudeUsageAdapter } from "../src/usage-claude.mjs";
import { collectUsageWithDiagnostics, registerUsageAdapter } from "../src/usage.mjs";

const testRoot = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.join(testRoot, "..", "bin", "t3-profile.mjs");
const fakeAnthropic = pathToFileURL(path.join(testRoot, "fixtures", "fake-anthropic.mjs")).href;

const tempRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "t3-profile-usage-")));
after(() => fs.rmSync(tempRoot, { recursive: true }));

const makeHome = () => {
  const home = fs.mkdtempSync(path.join(tempRoot, "home-"));
  for (const directory of [".claude", ".codex", ".t3/userdata", "bin"]) {
    fs.mkdirSync(path.join(home, directory), { recursive: true });
  }
  fs.writeFileSync(path.join(home, ".t3", "userdata", "settings.json"), "{}");
  fs.symlinkSync(path.join(testRoot, "fixtures", "fake-codex.mjs"), path.join(home, "bin", "codex"));
  return home;
};

const run = (home, args, anthropicResponses = {}) => {
  const { T3_PROFILE_HOME, T3CODE_HOME, CLAUDE_CONFIG_DIR, CODEX_HOME, ...baseEnv } = process.env;
  return spawnSync(process.execPath, ["--import", fakeAnthropic, cliPath, ...args], {
    encoding: "utf8",
    timeout: 20000,
    env: {
      ...baseEnv,
      HOME: home,
      PATH: `${path.join(home, "bin")}${path.delimiter}${process.env.PATH}`,
      FAKE_ANTHROPIC_RESPONSES: JSON.stringify(anthropicResponses),
    },
  });
};

const addProfile = (home, provider, name, file, contents) => {
  const result = run(home, ["add", provider, name, "--yes", "--skip-auth"]);
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(path.join(home, ".t3-profile", "profiles", provider, name, file), JSON.stringify(contents));
};

const addClaude = (home, name) =>
  addProfile(home, "claude", name, ".credentials.json", { claudeAiOauth: { accessToken: name } });
const addCodex = (home, name, rateLimits) => addProfile(home, "codex", name, "rate-limits.json", rateLimits);

const usageJson = (home, anthropicResponses) => {
  const result = run(home, ["usage", "--json"], anthropicResponses);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return JSON.parse(result.stdout);
};

test("usage --json reports every account in one shape with used percentages and reset times", () => {
  const home = makeHome();
  const fiveHourReset = new Date(Math.floor(Date.now() / 1000) * 1000 + 3_600_000);
  const weekReset = new Date(fiveHourReset.getTime() + 86_400_000);
  addCodex(home, "work", {
    primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: fiveHourReset.getTime() / 1000 },
    secondary: { usedPercent: 66, windowDurationMins: 10080, resetsAt: weekReset.getTime() / 1000 },
  });
  addClaude(home, "personal");
  addClaude(home, "limited");

  const usage = usageJson(home, {
    personal: {
      status: 200,
      body: {
        five_hour: { utilization: 0, resets_at: null },
        seven_day: { utilization: 33, resets_at: weekReset.toISOString() },
      },
    },
    limited: { status: 429, body: {} },
  });

  const checkedAt = new Date(usage.checkedAt);
  assert.ok(Math.abs(Date.now() - checkedAt) < 20_000);
  const secondsUntil = (reset) => Math.ceil((reset - checkedAt) / 1000);
  assert.deepEqual(usage, {
    schemaVersion: "t3-profile.usage.v1",
    checkedAt: usage.checkedAt,
    profiles: [
      {
        provider: "claude",
        name: "limited",
        instanceId: "claude_limited",
        status: "unavailable",
        reason: "rate-limited",
        windows: [],
      },
      {
        provider: "claude",
        name: "personal",
        instanceId: "claude_personal",
        status: "available",
        reason: null,
        windows: [
          { window: "5h", status: "not-started", usedPercent: 0, usageLevel: "low", resetsAt: null, resetsInSeconds: null },
          { window: "7d", status: "active", usedPercent: 33, usageLevel: "low", resetsAt: weekReset.toISOString(), resetsInSeconds: secondsUntil(weekReset) },
        ],
      },
      {
        provider: "codex",
        name: "work",
        instanceId: "codex_work",
        status: "available",
        reason: null,
        windows: [
          { window: "5h", status: "active", usedPercent: 100, usageLevel: "high", resetsAt: fiveHourReset.toISOString(), resetsInSeconds: secondsUntil(fiveHourReset) },
          { window: "7d", status: "active", usedPercent: 66, usageLevel: "medium", resetsAt: weekReset.toISOString(), resetsInSeconds: secondsUntil(weekReset) },
        ],
      },
    ],
  });
});

test("usage --json keeps a window it can't read and never reports a negative wait", () => {
  const home = makeHome();
  addClaude(home, "personal");

  const { profiles } = usageJson(home, {
    personal: {
      status: 200,
      body: {
        five_hour: { utilization: "high", resets_at: null },
        seven_day: { utilization: 67, resets_at: "2020-01-01T00:00:00.000Z" },
      },
    },
  });

  assert.deepEqual(profiles[0].windows, [
    { window: "5h", status: "unavailable", usedPercent: null, usageLevel: null, resetsAt: null, resetsInSeconds: null },
    { window: "7d", status: "active", usedPercent: 67, usageLevel: "high", resetsAt: "2020-01-01T00:00:00.000Z", resetsInSeconds: 0 },
  ]);
});

test("usage --json returns an empty list when no accounts are configured", () => {
  assert.deepEqual(usageJson(makeHome()).profiles, []);
});

test("an unused Codex account is available with windows that have not started", () => {
  const home = makeHome();
  addCodex(home, "fresh", {
    primary: { usedPercent: 0, windowDurationMins: 300, resetsAt: null },
    secondary: { usedPercent: 0, windowDurationMins: 10080, resetsAt: null },
  });

  const { profiles } = usageJson(home);

  assert.equal(profiles[0].status, "available");
  assert.deepEqual(profiles[0].windows.map(({ window, status }) => [window, status]), [
    ["5h", "not-started"],
    ["7d", "not-started"],
  ]);
});

test("a Codex account without a 5h window lists only 7d", () => {
  const home = makeHome();
  const reset = new Date("2099-01-01T00:00:00.000Z");
  addCodex(home, "work", {
    primary: { usedPercent: 34, windowDurationMins: 10080, resetsAt: reset.getTime() / 1000 },
    secondary: null,
  });

  const { profiles } = usageJson(home);

  assert.deepEqual(profiles[0].windows.map(({ window, usedPercent, usageLevel }) => [window, usedPercent, usageLevel]), [
    ["7d", 34, "medium"],
  ]);
});

test("usage rejects --json with --compact", () => {
  const result = run(makeHome(), ["usage", "--json", "--compact"]);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /--compact and --json cannot be combined/);
});

test("a locked Keychain is reported as the reason Claude usage is unavailable", async () => {
  const result = await claudeUsageAdapter({
    canonicalProfileHome: makeHome(),
    environment: { USER: "tester" },
    platform: "darwin",
    keychainPath: "/tmp/login.keychain-db",
    inspect: async (_binary, args) => ({
      found: true,
      code: args.includes("-w") ? 36 : 0,
      stdout: "",
      stderr: "",
      timedOut: false,
    }),
  });
  assert.deepEqual(result, { status: "unavailable", windows: [], reason: "keychain-locked" });
});

test("locked Claude profiles keep their reason and are offered for unlocking", { skip: process.platform !== "darwin" }, async () => {
  const home = makeHome();
  addClaude(home, "personal");
  const managedRoot = path.join(home, ".t3-profile");
  const { profiles } = JSON.parse(fs.readFileSync(path.join(managedRoot, "profiles.json"), "utf8"));
  registerUsageAdapter("claude", async () => ({ status: "unavailable", windows: [], reason: "keychain-locked" }));

  const { results, lockedProfiles } = await collectUsageWithDiagnostics(profiles, managedRoot);

  assert.equal(results[0].reason, "keychain-locked");
  assert.deepEqual(lockedProfiles, [0]);
});
