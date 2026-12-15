---
name: "t3-profile"
description: "Use when work can run on more than one Claude or Codex subscription, or when an account is near or at its usage limit. Checks 5-hour and 7-day usage for each t3-profile account, picks one with room, and finds when a limit resets."
---

# t3-profile

`t3-profile` manages separate Claude and Codex subscription accounts for T3 Code. Use it to balance work across accounts and to find out when a limited account is usable again.

If the CLI is missing, ask the user before installing it with `npm install -g @albro3459/t3-profile`.

## Check usage

```bash
t3-profile usage --json
```

`--json` never prompts, including for a locked Keychain. One call checks every account:

```json
{
  "schemaVersion": "t3-profile.usage.v1",
  "checkedAt": "2026-12-15T15:57:29.227Z",
  "profiles": [
    {
      "provider": "codex",
      "name": "work",
      "instanceId": "codex_work",
      "status": "available",
      "reason": null,
      "windows": [
        {
          "window": "5h",
          "status": "active",
          "usedPercent": 51,
          "usageLevel": "medium",
          "resetsAt": "2026-12-15T18:00:08.000Z",
          "resetsInSeconds": 7359
        }
      ]
    }
  ]
}
```

- `usedPercent` is the share already used, for both Claude and Codex. Lower is better and 100 means the limit is reached. Codex's own UI shows the percentage left, so don't compare the two directly.
- `usageLevel` is `low` through 33, `medium` through 66, and `high` above that.
- A window's `status` is `active`, `not-started`, or `unavailable`. `not-started` means nothing is used and the window begins with the next message.
- `status: "unavailable"` means the check failed. It says nothing about how much usage is left.
- Codex lists only the windows the account has, so `5h` can be missing.
- Accounts that weren't added through t3-profile aren't listed.

Write any summary for the user from this result instead of running `usage` again.

## Pick an account

1. Keep the provider and model the user asked for. Switch providers only when they allow it.
2. Skip accounts that are unavailable, or that have any window unavailable or at 100.
3. Compare accounts by their highest `usedPercent`, since either window can stop the work. Prefer the lowest.
4. When accounts are close, prefer the one whose fuller window resets sooner.
5. Spread parallel work across accounts. Check again before a new batch if the last result is older than the limits in [How often to check](#how-often-to-check).

If no account the user allows is left, tell them which checks failed and which accounts are at a limit. [Wait for a reset](#wait-for-a-reset) if any are at a limit. If every check failed, stay on the current account.

Then send the work to that account:

- **T3 Code:** pass `instanceId` as the provider instance, such as `target.providerInstanceId` in `delegate_task`.
- **Command line:** `t3-profile run <provider> <name> -- <provider arguments>` runs the provider's CLI on that account.

```bash
t3-profile run claude personal -- -p "Summarize the open TODOs"
t3-profile run codex work -- exec "Summarize the open TODOs"
```

## Wait for a reset

An account is usable again at `resetsAt` for its window at 100, or the later one if both are. With several limited accounts, wait for whichever is usable first. Schedule a single wake-up just after it with whatever scheduler you have, then check once to confirm before resuming. If you can't schedule one, tell the user the reset time and stop.

## How often to check

- **Codex:** usage comes from the local `codex app-server`, and checking it is very unlikely to hit a rate limit. Check at most once or twice a minute.
- **Claude:** usage comes from an Anthropic endpoint that can rate limit you. Wait at least five minutes between checks.

`usage` checks every account at once, so if any Claude account is listed, follow the five-minute wait and reuse the last result in between.

## When a check is unavailable

- `reason: "rate-limited"`: Claude limited the usage check itself. The account may still have usage left. Wait at least five minutes before checking again, and longer if it repeats.
- `reason: "keychain-locked"`: ask the user to run `t3-profile usage` in their own terminal, which offers to unlock the Keychain for that one check. For `--json` to work, they need to unlock the login Keychain themselves. Never ask for their password.
- `reason: null`: the check needs network access, so rule out a sandbox first. Then run `t3-profile doctor <provider> <name>`, which is read-only, and report what it finds.

## Leave account setup to the user

Run `add`, `auth`, `sync`, or `remove` only when the user asks. `remove` permanently deletes the profile's private files and local history. `t3-profile help` lists every command.
