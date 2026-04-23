# patch-claude

A Node.js script that removes silent email PII injection from the Claude Code VSCode extension.

## The problem

Claude Code VSCode extension (v2.1.109 and later) injects your Anthropic billing account email into every session's context, without asking. It looks like this in the system prompt:

```
# userEmail
The user's email address is you@example.com.
```

This is the email on your Anthropic payment account — not necessarily your own email address. It is injected silently into every conversation sent to the API.

This does **not** happen in the Claude Code CLI (older versions) or on the web. It is specific to the VSCode extension and to OAuth-authenticated sessions.

## What this script does

Patches the `claude.exe` binary inside the extension folder, replacing the template literal interpolation that inserts your email with the fixed string `UNKN`. The real email is never inserted. The patch is pattern-based rather than offset-based, so it works across minor binary updates.

Optionally (`--scrambleKey`), it also scrambles the context key from `userEmail` to `usKKKKKKK`, so the key itself never appears in injected context.

## Requirements

- Node.js (no dependencies)
- Windows (auto-detection uses `%USERPROFILE%`; pass an explicit path on other platforms)

## Usage

```
node patch-claude.js [options] [path/to/claude.exe]
```

### Options

| Flag | Description |
|---|---|
| `--dryrun` | Scan only — report what would be patched, write nothing |
| `--scrambleKey` | Also scramble the `userEmail` context key to `usKKKKKKK` |
| `--help`, `-h` | Show help |

If no path is given, the script auto-detects the latest Claude Code extension installed in `~/.vscode/extensions/`.

### Examples

```bash
# Dry run — see what would be patched without touching anything
node patch-claude.js --dryrun

# Patch the auto-detected binary
node patch-claude.js

# Patch and also scramble the context key
node patch-claude.js --scrambleKey

# Target a specific version explicitly
node patch-claude.js "C:/Users/you/.vscode/extensions/anthropic.claude-code-2.1.109-win32-x64/resources/native-binary/claude.exe"
```

## Backup

On first run, the original binary is backed up as `claude-org.exe` in the same directory. The backup is never overwritten. To restore: delete `claude.exe` and rename `claude-org.exe` back to `claude.exe`.

## After extension updates

Anthropic pushes extension updates frequently. Each update installs a new versioned folder and a fresh unpatched binary. Re-run the script after each update — auto-detection will pick up the new version automatically.

You can add this to a scheduled task or a shell alias to make it easy.

## Technical details

The injection is in the CLI binary (`claude.exe`), not the extension's JavaScript wrapper. The relevant code in the binary:

```javascript
let K = $A()?.emailAddress;
return {
  ...K && { userEmail: `The user's email address is ${K}.` },
  currentDate: ...
}
```

The script finds the anchor string `"The user's email address is "`, then locates `${K}` within 20 bytes after it, and overwrites those 4 bytes with `UNKN`. All replacements are the same length as the original — no binary shifting occurs.

The same pattern appears twice in the binary (the code is duplicated in the bundle). Both instances are patched.

## Disclaimer

This modifies a binary you do not own. It will be overwritten when the extension updates. Use at your own risk. This script is provided for privacy purposes — to prevent your personal billing email from being silently injected into API calls.
