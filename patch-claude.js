#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
patch-claude — Remove email PII injection from Claude Code VSCode extension

USAGE
  node patch-claude.js [options] [path/to/claude.exe]

OPTIONS
  --dryrun       Scan only. Report what would be patched, write nothing.
  --scrambleKey  Also scramble the context key from "userEmail" to "usKKKKKKK",
                 so the key itself never appears in injected context.
  --help, -h     Show this help.

ARGUMENTS
  path           Path to claude.exe. If omitted, the script auto-detects the
                 latest Claude Code VSCode extension on this machine.

WHAT IT DOES
  Claude Code VSCode extension (v2.1.109+) injects the billing account email
  into every session's context under the key "userEmail", labelled as
  "The user's email address is <email>". This happens silently, without user
  consent, and uses the Anthropic payment email — not the user's own email.

  This script patches the binary in-place, replacing the template literal
  interpolation \${K} with the fixed string "UNKN", so the real email is
  never inserted. An automatic backup (claude-org.exe) is created on first run.

  The patch is pattern-based, not offset-based, so it survives minor binary
  changes between releases. Re-run after each extension update.

EXAMPLES
  # Auto-detect, dry run first
  node patch-claude.js --dryrun

  # Patch auto-detected binary
  node patch-claude.js

  # Patch and also scramble the context key
  node patch-claude.js --scrambleKey

  # Target a specific binary
  node patch-claude.js "C:/Users/you/.vscode/extensions/anthropic.claude-code-2.1.109-win32-x64/resources/native-binary/claude.exe"

NOTES
  - Requires Node.js. No dependencies.
  - Re-patch after every Claude Code extension update.
  - The backup (claude-org.exe) is only created once and never overwritten.
  - Windows only (auto-detection uses %USERPROFILE%). Pass the path explicitly
    on other platforms.
`);
  process.exit(0);
}

const dryRun = args.includes('--dryrun');
const scrambleKey = args.includes('--scrambleKey');
const binaryArg = args.find(a => !a.startsWith('--'));

// Auto-detect latest Claude Code VSCode extension if no path given
function detectBinaryPath() {
  const base = path.join(process.env.USERPROFILE, '.vscode', 'extensions');
  const dir = fs.readdirSync(base)
    .filter(e => e.startsWith('anthropic.claude-code-'))
    .sort().at(-1);
  if (!dir) throw new Error('No Claude Code extension found in ' + base);
  console.log('Detected extension:', dir);
  return path.join(base, dir, 'resources', 'native-binary', 'claude.exe');
}

const binaryPath = binaryArg || detectBinaryPath();

if (!fs.existsSync(binaryPath)) {
  console.error('Binary not found:', binaryPath);
  process.exit(1);
}

console.log('Target:', binaryPath);
if (dryRun) console.log('Mode: dry run (no changes will be written)');

// --- Patterns ---
const anchor = Buffer.from("The user's email address is ");
const needle = Buffer.from('${K}');          // 4 bytes — the exploit
const patchValue = Buffer.from('UNKN');           // 4 spaces — replacement
const keyAnchor = Buffer.from('userEmail:`');    // narrow: only injection sites, not telemetry
const keyNeedle = Buffer.from('userEmail');      // 9 bytes
const keyPatch = Buffer.from('usKKKKKKK');      // 9 bytes
const keyPatched = Buffer.from('usKKKKKKK');      // same — used for dryrun already-done check

// --- Read binary ---
const buf = Buffer.from(fs.readFileSync(binaryPath));

// ── 1. Check / patch ${K} interpolation ─────────────────────────────────────
console.log('\n── Email interpolation (${K}) ──');
let pos = 0;
let exploitCount = 0;
let alreadyCount = 0;

while (true) {
  const ai = buf.indexOf(anchor, pos);
  if (ai === -1) break;

  const searchFrom = ai + anchor.length;
  const searchTo = searchFrom + 20;

  // Check for unpatched needle
  const ni = buf.indexOf(needle, searchFrom);
  if (ni !== -1 && ni < searchTo) {
    console.log('  Exploit found at 0x' + ni.toString(16));
    if (!dryRun) {
      patchValue.copy(buf, ni);
      console.log('  Patched.');
    }
    exploitCount++;
    pos = ni + needle.length;
    continue;
  }

  // Check for already-patched value at same position
  const pi = buf.indexOf(patchValue, searchFrom);
  if (pi !== -1 && pi < searchTo) {
    console.log('  Binary already patched at 0x' + pi.toString(16));
    alreadyCount++;
    pos = pi + patchValue.length;
    continue;
  }

  // Anchor found but no needle or patch nearby — false positive, skip silently
  pos = ai + 1;
}

if (exploitCount === 0 && alreadyCount === 0) {
  console.log('  Anchor string not found at all — wrong binary or pattern changed');
}

// ── 2. Check / patch userEmail key (--scrambleKey) ──────────────────────────
let keyExploitCount = 0;
if (scrambleKey) {
  console.log('\n── userEmail key scramble ──');
  pos = 0;
  let keyAlreadyCount = 0;

  while (true) {
    const ai = buf.indexOf(keyAnchor, pos);
    if (ai === -1) break;

    // keyNeedle starts at ai (userEmail is the start of keyAnchor)
    const ki = ai;
    const existing = buf.subarray(ki, ki + keyNeedle.length).toString('latin1');

    if (existing === keyNeedle.toString('latin1')) {
      console.log('  Key exploit found at 0x' + ki.toString(16));
      if (!dryRun) {
        keyPatch.copy(buf, ki);
        console.log('  Scrambled to: ' + keyPatch.toString());
      }
      keyExploitCount++;
    } else if (existing === keyPatched.toString('latin1')) {
      console.log('  Key already scrambled at 0x' + ki.toString(16));
      keyAlreadyCount++;
    } else {
      console.log('  Unexpected value at 0x' + ki.toString(16) + ': ' + existing + ' — check manually');
    }

    pos = ai + 1;
  }

  if (keyExploitCount === 0 && keyAlreadyCount === 0) {
    console.log('  Key anchor not found — wrong binary or already fully patched');
  }
}

// ── 3. Write if not dry run and changes were made ───────────────────────────
const changesApplied = exploitCount > 0 || keyExploitCount > 0;

if (!dryRun && changesApplied) {
  const backupPath = binaryPath.replace(/\.exe$/, '-org.exe');
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(binaryPath, backupPath);
    console.log('\nBackup created:', backupPath);
  }
  fs.writeFileSync(binaryPath, buf);
  console.log('Done: binary written.');
} else if (!dryRun) {
  console.log('\nNothing to write — binary unchanged.');
} else {
  console.log('\nDry run complete — binary not modified.');
}
