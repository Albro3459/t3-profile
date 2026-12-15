import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { error } from "./errors.mjs";
import { lstatOrNull } from "./paths.mjs";

const BUNDLED_SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "t3-profile");

export const SKILL_TARGETS = ["agents", "claude", "codex"];

function claudeHomePath() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
}

function skillPaths() {
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  return {
    shared: path.join(os.homedir(), ".agents", "skills", "t3-profile"),
    claude: path.join(claudeHomePath(), "skills", "t3-profile"),
    legacyCodex: path.join(codexHome, "skills", "t3-profile"),
  };
}

export function skillTargetsHelp() {
  const skills = skillPaths();
  return `Skill install targets (pick one):
  agents  Claude Code and Codex. Installs ${skills.shared} and links ${skills.claude} to it.
  claude  Claude Code only. Installs ${skills.claude}.
  codex   Codex only. Installs ${skills.shared}.
  Each target removes t3-profile from the skill folders it doesn't use, including ${skills.legacyCodex}.`;
}

async function copyTree(source, destination) {
  await fs.mkdir(destination, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyTree(from, to);
    else await fs.copyFile(from, to);
  }
}

export async function installSkill(target) {
  const claudeHome = claudeHomePath();
  const claudeHomeExists = existsSync(claudeHome);
  if (target === "claude" && !claudeHomeExists) {
    throw error(
      `Claude Code home not found at ${claudeHome}.`,
      "Set up Claude Code or set CLAUDE_CONFIG_DIR, then retry.",
    );
  }

  const skills = skillPaths();
  const installed = target === "claude" ? skills.claude : skills.shared;
  const unused = {
    agents: [skills.legacyCodex],
    claude: [skills.legacyCodex, skills.shared],
    codex: [skills.legacyCodex, skills.claude],
  }[target];
  const actions = [`target=${target}`];

  // Remove before installing so a skills folder linked to another one can't delete the new copy
  for (const skill of unused) {
    if (await lstatOrNull(skill) === null) continue;
    await fs.rm(skill, { recursive: true, force: true });
    actions.push(`removed-skill=${skill}`);
  }
  if (target === "agents") await fs.rm(skills.claude, { recursive: true, force: true });
  await fs.rm(installed, { recursive: true, force: true });
  await copyTree(BUNDLED_SKILL, installed);
  actions.push(`installed-skill=${installed}`);

  if (target !== "agents") return actions;
  if (!claudeHomeExists) {
    actions.push(`skipped-claude-link=Claude Code home not found at ${claudeHome}. Set up Claude Code, then run this again to link the skill`);
  } else if (await lstatOrNull(skills.claude) !== null) {
    actions.push(`claude-skill=${skills.claude} already reads the shared copy through a linked skills folder`);
  } else {
    await fs.mkdir(path.dirname(skills.claude), { recursive: true });
    await fs.symlink(skills.shared, skills.claude, "dir");
    actions.push(`linked-skill=${skills.claude} -> ${skills.shared}`);
  }
  return actions;
}
