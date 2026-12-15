# t3-profile

`t3-profile` lets you use multiple Claude and Codex subscriptions in T3 Code at
the same time. Each profile has its own authentication while optionally sharing
your existing configuration.

## Install

```sh
npm install --global @albro3459/t3-profile
```

Node.js 20.10.0 or newer is required.

## Quick start

```sh
# Add a profile and authenticate it
t3-profile add claude personal
t3-profile add codex work

# Show profiles
t3-profile list

# Show only provider usage
t3-profile usage

# Show usage in a narrow SSH-friendly format
t3-profile usage --compact

# Show usage as JSON for agents and scripts
t3-profile usage --json

# Re-authenticate an existing profile
t3-profile auth claude personal
t3-profile auth codex work

# Restore all registered profiles to T3 settings
t3-profile sync

# Remove a profile, its private auth files, and local history
t3-profile remove claude personal

# Check your setup and find problems
t3-profile doctor

# Show every command and option
t3-profile help

# Show the installed version
t3-profile version
```

Profile names must start with a lowercase letter. They may contain lowercase
letters, numbers, underscores, and hyphens.

## Agent skill

The bundled skill teaches Claude Code and Codex to check usage, pick an account
with room, and find out when a limit resets:

```sh
t3-profile install --skills agents
```

`install --skills` needs exactly one target:

- `agents`: Claude Code and Codex. Installs the skill at
  `~/.agents/skills/t3-profile`, which Codex reads, and links
  `~/.claude/skills/t3-profile` to it for Claude Code.
- `claude`: Claude Code only. Installs the skill at
  `~/.claude/skills/t3-profile`.
- `codex`: Codex only. Installs the skill at `~/.agents/skills/t3-profile`.

Run it again after updating t3-profile to update the skill.

## Sharing

Profiles use standard sharing unless you choose an isolated profile during
`add`.

Claude profiles use live symbolic links for these resources when present:

```text
CLAUDE.md
settings.json
skills/
agents/
```

Authentication, projects, history, plugins, and other runtime state stay
private to the profile.

Codex profiles use T3's shared home and shadow home support. T3 shares
configuration, `AGENTS.md`, skills, plugins, sessions, and other non-private
state from your primary Codex home. Authentication and selected runtime files
stay in the profile's managed shadow home.

Use `--isolated` to share nothing:

```sh
t3-profile add claude private --isolated
t3-profile add codex private --isolated
```

## Custom provider homes

Use `--home` when your primary Claude or Codex home is in a custom location:

```sh
t3-profile add claude work --home /path/to/claude-home
t3-profile add codex work --home /path/to/codex-home
```

Defaults are `~/.claude` for Claude and `~/.codex` for Codex. The source home
stays in place.

## Common options

```text
--home <path>  Share from a custom primary provider home
--isolated     Create a profile without shared resources
--skip-auth    Add the profile without starting authentication
--dry-run      Preview what sync would change
--compact      Show usage without table headings or repeated profile fields
--json         Show usage as JSON without prompting
--yes          Accept the command's confirmations
```

`sync` checks every registered profile. Use `t3-profile sync --dry-run` to
preview settings changes.

`doctor` is read-only. Pass a provider and name to check one profile:

```sh
t3-profile doctor codex work
```

`list` shows each profile's home and sharing mode. `usage` shows provider,
profile name, usage, and reset times. Claude shows five-hour and seven-day
usage. Codex shows seven-day usage and five-hour usage when the account has
that window. A failed usage check appears as
`unavailable` without hiding the profile.

See the [tested support matrix](docs/support.md) for verified versions and
platforms.

For command details, sharing behavior, storage paths, and removal behavior, see
[the reference guide](docs/reference.md).
