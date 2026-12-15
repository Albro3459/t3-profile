# t3-profile reference

## Commands

```text
t3-profile add <claude|codex> <name> [--home <path>] [--isolated] [--skip-auth] [--yes]
t3-profile auth <claude|codex> <name>
t3-profile run <claude|codex> <name> [-- provider arguments]
t3-profile list
t3-profile usage [--compact | --json] [--no-keychain-prompt]
t3-profile sync [--dry-run] [--yes]
t3-profile doctor [<claude|codex> <name>]
t3-profile remove <claude|codex> <name> [--yes]
t3-profile install --skills <agents|claude|codex>
```

Run `t3-profile help` for built-in help. `--help` and `-h` are aliases.
Run `t3-profile version` to print the installed version. `--version` and `-v`
are aliases.

Names must match `^[a-z][a-z0-9_-]{0,47}$`. Windows reserved names such as
`con`, `aux`, `com1`, and `lpt1` are rejected.

## Confirmations

`add`, a mutating `sync`, and `remove` confirm before they write. `add` and
`sync` prompt after printing their summary or plan. `remove` asks for
destructive consent. Passing `--yes` accepts those confirmations
non-interactively. Validation and drift checks still run.

`sync --dry-run`, a sync with no changes, `list`, `usage`, `doctor`, `auth`,
`run`, and `install --skills` do not ask for confirmation. `usage` may still ask to unlock a
locked macOS Keychain; see [List and usage](#list-and-usage).

T3 Code does not need to be stopped or restarted. It reads `settings.json` while
running and does not overwrite it on quit, so `add`, `sync`, and `remove` take
effect in a running T3. T3 settings are backed up before changes.

## Add

`add` creates a managed profile, configures sharing, registers it with T3, and
starts the provider's authentication flow.

```sh
t3-profile add claude personal
t3-profile add codex work
```

Use `--skip-auth` to authenticate later:

```sh
t3-profile add claude personal --skip-auth
t3-profile auth claude personal
```

Use `--home` to share from an existing custom provider home. The defaults are
`~/.claude` and `~/.codex`.

```sh
t3-profile add claude work --home /path/to/claude-home
t3-profile add codex work --home /path/to/codex-home
```

A custom home also updates T3's primary provider home setting. The source home
stays in place.

Without `--yes` or `--isolated`, `add` asks whether to use standard sharing.
Choose no for an isolated profile. `--yes` selects standard sharing.

## Authentication and provider commands

`auth` runs the provider's native login command inside the selected profile:

```text
Claude  claude auth login
Codex   codex login --device-auth
```

If authentication during `add` is cancelled or fails, the profile remains
available. Run `auth` again later.

`run` starts a provider command in the selected profile. Arguments after `--`
are passed through unchanged.

```sh
t3-profile run claude personal
t3-profile run codex work -- --model gpt-5
```

## Sharing

### Claude

Standard Claude profiles create live links from the managed profile to these
resources in the source home:

```text
settings.json
skills/
agents/
CLAUDE.md
```

Missing resources are skipped. Credentials, `.claude.json`, projects, history,
plugins, and other runtime state remain private. Settings may include hooks,
permissions, MCP configuration, and environment values, so review them before
sharing.

An isolated Claude profile has independent settings, instructions, skills,
agents, projects, authentication, and history.

### Codex

Standard Codex profiles use T3's shared home and shadow home layout:

```text
homePath       = primary Codex home
shadowHomePath = managed profile home
```

T3 shares configuration, `AGENTS.md`, skills, plugins, sessions, archived
sessions, SQLite state, shell snapshots, worktrees, cache, logs, MCP lock state,
and other non-private entries from the primary home. `auth.json` and
`models_cache.json` remain private. `log`, `memories`, and `tmp` remain local to
the managed shadow home.

Shared sessions let compatible Codex accounts switch within existing T3
threads. An isolated Codex profile shares nothing and cannot switch into T3
threads tied to the primary Codex home.

On macOS and Linux, Claude shared resources use symbolic links. Windows uses
directory junctions and file symbolic links. Enable Windows Developer Mode if
file link creation is unavailable, or use `--isolated`.

## List and usage

`list` shows every registered profile, its sharing mode, and managed home.
`usage` shows provider, profile name, usage, and reset times in a compact table.
Pass `--compact` to omit the table headings and show each profile once, which is
suited to narrow terminals and remote sessions:

```text
personal (claude)
  5h   12%  resets 9/16 at 10:30 PM
  7d   48%  resets 9/20 at 8:15 AM
```

The first usage pass is noninteractive. If unavailable profiles have matching
Claude credentials in a locked macOS Keychain, an interactive terminal asks
whether to temporarily unlock it, retries all providers and profiles, and
locks that Keychain again afterward on a best-effort basis. Declining,
cancelling, piping, CI, `usage --no-keychain-prompt`, and `usage --json`
preserve the unavailable results. Codex Keychain recovery is not implemented or tested;
its credential backend is configurable, so the orchestration remains provider-neutral.

Claude authentication writes to the macOS Keychain whenever the login Keychain
is unlocked, including over SSH. When it is locked, Claude falls back to
`.credentials.json`; SSH itself does not select the storage backend.
The recovery check confirms the exact Keychain item before classifying a locked
secret. It recognizes Security statuses `-25308` and `-25315`, macOS process
status `24`, and SSH-exposed 8-bit statuses `36` (`-25308`) and `29`
(`-25315`).

Claude reports five-hour and seven-day usage. Codex reports seven-day usage and
five-hour usage when the account has that window.
Reset times use the local timezone and are shown as `8/19 at 11:10 PM`.
Percentages from 0-33 are green, 34-66 are yellow, and 67-100 are red when
color output is enabled. Provider, credential, network, or response errors
appear as `unavailable` for the affected profile. An inactive Claude session
or Codex window shows `0` under `%` and `not started` under `RESETS` because its
reset timestamp is null until the first message starts the session.

Claude usage comes from Anthropic's OAuth usage endpoint. See
[Claude usage response schema](claude-usage-schema.md) for the supported fields.

See the [tested support matrix](support.md) for verified versions and platforms.

### JSON usage

`usage --json` prints the same usage for agents and scripts. It cannot be
combined with `--compact`.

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

- `instanceId` is the profile's T3 provider instance ID.
- A profile's `status` is `available` or `unavailable`. `reason` is
  `keychain-locked`, `rate-limited` when Claude limits the usage check, or
  `null`. An unavailable profile keeps exit status `0`.
- `window` is `5h` or `7d`. Its `status` is `active`, `not-started`, or
  `unavailable`.
- `usedPercent` is the share already used for both providers.
- `usageLevel` is `low`, `medium`, or `high`, matching the green, yellow, and red
  ranges above.
- Values that don't apply are `null`.

## Sync

`sync` compares every registered profile with T3's provider instances. It adds
missing managed instances and repairs fields owned by `t3-profile`.

```sh
t3-profile sync --dry-run
t3-profile sync
```

It preserves unmanaged provider instances and unknown fields. It does not
adopt or delete unregistered instances. It also does not change a profile's
sharing layout.

## Doctor

`doctor` checks the platform, registry, T3 settings, profile homes, sharing
links, provider CLI, and authentication status.

```sh
t3-profile doctor
t3-profile doctor claude personal
```

It is read-only. Errors produce a nonzero exit status.

## Remove

`remove` unregisters one profile from T3, removes its registry entry, and
deletes its managed profile home. This includes private files and local history
stored in that home.

```sh
t3-profile remove codex work
```

Removal does not run the provider's logout flow or revoke tokens. Credentials
may remain in macOS Keychain or another provider credential store. The primary
source home and unmanaged T3 instances are never removed.

## Agent skill

`install --skills` copies the bundled skill to the folders the chosen agents
read:

```text
agents  ~/.agents/skills/t3-profile, linked from ~/.claude/skills/t3-profile
claude  ~/.claude/skills/t3-profile
codex   ~/.agents/skills/t3-profile
```

Each target removes t3-profile from the skill folders it doesn't use, including
`~/.codex/skills/t3-profile`. Reinstalling replaces the installed skill without a
backup.

`CLAUDE_CONFIG_DIR` and `CODEX_HOME` select other Claude Code and Codex folders.
t3-profile doesn't create those homes, so `claude` fails and `agents` skips the
link until Claude Code is set up.

Claude profiles that link the primary `skills/` folder need no extra install.
For an isolated profile, or one without that link, use the `agents` target so
the shared copy stays in place:

```sh
CLAUDE_CONFIG_DIR=~/.t3-profile/profiles/claude/private t3-profile install --skills agents
```

## Storage

Managed profiles and registry:

```text
${T3_PROFILE_HOME:-~/.t3-profile}/profiles/<provider>/<name>
${T3_PROFILE_HOME:-~/.t3-profile}/profiles.json
```

T3 settings:

```text
${T3CODE_HOME:-~/.t3}/userdata/settings.json
```

Settings backups are stored in
`${T3_PROFILE_HOME:-~/.t3-profile}/backups/`.

The registry contains profile identity, paths, sharing mode, owned links, T3
instance ID, and creation time. It does not store tokens, API keys, or auth
payloads.
