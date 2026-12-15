#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const rateLimits = JSON.parse(fs.readFileSync(path.join(process.env.CODEX_HOME, "rate-limits.json"), "utf8"));

for await (const line of readline.createInterface({ input: process.stdin })) {
  const { id, method } = JSON.parse(line);
  if (id === undefined) continue;
  console.log(JSON.stringify({ id, result: method === "account/rateLimits/read" ? { rateLimits } : {} }));
}
