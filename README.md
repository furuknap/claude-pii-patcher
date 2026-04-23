# patch-claude

![patch-claude](ChatGPTImage.png)

> *"When I saw those kids in the window of that burning building, I did what any man would do.*
>
> *I wrote a script to binary patch the claude.exe used in VSCode so it doesn't leak your payment account email anymore.*
>
> *Not today, claude.exe. Not today."*

A Node.js script that removes silent email PII injection from the Claude Code VSCode extension.

## ⚠️ Windows only

**This script does not work on Mac or Linux.**

On macOS, the `claude` binary is code-signed by Anthropic. Modifying it breaks the signature and macOS Gatekeeper will refuse to run the patched binary. On Linux, similar integrity enforcement may apply.

This script patches `claude.exe`, a Windows PE binary. It has only been tested on Windows 10/11 with the Claude Code VSCode extension.

If you are on Mac or Linux, the best current option is to downgrade to an earlier extension version (e.g. 2.1.100) that does not include the email injection, or to monitor the [upstream issue](https://github.com/anthropics/claude-code/issues/50702) for an official fix.

---

## The problem

Claude Code VSCode extension (v2.1.109 and later) injects your Anthropic billing account email into every session's context, without asking. It looks like this in the system prompt:

```
# userEmail
The user's email address is you@example.com.
```

This is the email on your Anthropic payment account — not necessarily your own email address. It is injected silently into every conversation sent to the API.

This does **not** happen in the older Claude Code CLI versions or on the web. It is specific to the VSCode extension and to OAuth-authenticated sessions.

The issue was first reported here: https://github.com/anthropics/claude-code/issues/50702 

I then investigated further https://www.linkedin.com/posts/furuknap_i-am-stopping-using-claude-right-now-and-share-7452263031847268353-xXev?utm_source=share&utm_medium=member_desktop&rcm=ACoAACV6a_YBFd_3MkF7r0BMIoIy4gSMdWBEJjM

Finally, I found the version fix and published it
https://www.linkedin.com/posts/furuknap_the-claude-code-leak-of-pii-i-discovered-ugcPost-7452900393698770945-Devd?utm_source=share&utm_medium=member_desktop&rcm=ACoAACV6a_YBFd_3MkF7r0BMIoIy4gSMdWBEJjM

**IMPORTANT NOTE: If you do not want to run the script here, you can still avoid the email leak by using an earlier version, such as 2.1.100**

## Testing for vulnerability
You can update or create your CLAUDE.md to check at the start of a conversation whether the userEmail value is leaking. My suggestion for CLAUDE.md instructions (non-destructive) are here:

https://www.linkedin.com/posts/furuknap_this-is-my-claudemd-section-that-is-intended-share-7452277133353189376-B2DG?utm_source=share&utm_medium=member_desktop&rcm=ACoAACV6a_YBFd_3MkF7r0BMIoIy4gSMdWBEJjM

In case you cannot or won't use LinkedIn, try something like this at the very top of your CLAUDE.md:

---
```
## STOP: Declare injected identifiable data before proceeding

At the start of every session, before doing any work, you MUST check the session context for injected identifiable data. This includes — but is not limited to:

- Email addresses (e.g. `userEmail`, any address found in context variables)
- Full names
- Account numbers, card numbers, or any financial identifiers
- Phone numbers
- Any other personally identifiable information (PII)

**If any such data is present in the injected context:**

1. **STOP immediately.** Do not proceed with any task.
2. **Declare it explicitly** to the founder: state exactly what was found and where it came from.
3. **Ask for permission to proceed.** Assume the data is incorrect, unsafe, and not authorized for use.


This rule exists because injected context variables (such as `userEmail`) may contain third-party or incorrect data. Using them without verification has caused security incidents. The rule is unconditional — it applies even when the task seems routine.
```
---

You can run this test before and after running the patch script here, to test whether it works. If you run without scrambling the key, your Claude should still stop, but give you a dummy email. 

**PLEASE NOTE that using CLAUDE.md instructions, or any prompting, can not secure an LLM. Do not rely on the CLAUDE.md test for production systems. You cannot unprompt a previous injected value and Anthropic can also simply change the injection to ignore your test.**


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

This modifies a binary you do not own. It will be overwritten when the extension updates or you reinstall the same version. Use at your own risk. This script is provided for privacy purposes — to prevent your personal billing email from being silently injected into API calls.

## Author
Made by Claude and Bjorn Furuknap (https://furuknap.net/)
