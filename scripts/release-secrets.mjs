// Release secrets in the operating system's own store, so publishing a
// release or the docs needs nothing pasted on the command line
// (docs/updates.md › Secrets in the keychain).
//
//   macOS    Keychain, by /usr/bin/security
//   Linux    the Secret Service (GNOME Keyring, KWallet), by secret-tool
//   Windows  Credential Manager, by PowerShell calling advapi32's Cred* API
//
// A secret never goes in a command's arguments (other processes can read
// those): it is written to the tool's stdin and read from its stdout.
//
// As a command, `npm run secrets -- <set|get|delete|list> [name]`.
// As a module, `secretEnv(names)` gives the environment variables of the
// secrets stored, without overriding one already set.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { askHidden } from './release-prompt.mjs';

const SERVICE = 'relay-release';

/** Each secret: its name in the store, and the variable the tools read. */
export const SECRETS = {
  'github-token': {
    env: 'GITHUB_TOKEN',
    about:
      'Fine-grained token, Contents: read and write on nicu/relay (releases and the docs site) and, until the move’s release is out, nicu/relay-releases.',
  },
  'release-key': {
    env: 'RELAY_RELEASE_KEY',
    about: 'Path to the release signing key, e.g. ~/relay-keys/release-1.pem.',
  },
  'release-key-passphrase': {
    env: 'RELAY_RELEASE_KEY_PASSPHRASE',
    about: "The release key's passphrase.",
  },
};

function run(command, args, input) {
  const result = spawnSync(command, args, {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT')
      throw new Error(
        `${command} isn't installed${command === 'secret-tool' ? ' (Debian/Ubuntu: apt install libsecret-tools)' : ''}.`,
      );
    throw result.error;
  }
  return result;
}

// --- macOS -----------------------------------------------------------------

const mac = {
  read(name) {
    const r = run('/usr/bin/security', [
      'find-generic-password',
      '-s',
      SERVICE,
      '-a',
      name,
      '-w',
    ]);
    // 44: no such item.
    if (r.status === 44) return null;
    if (r.status !== 0) throw new Error(r.stderr.trim());
    return r.stdout.replace(/\n$/, '');
  },
  write(name, value) {
    // `security -i` reads its commands from stdin; -X takes the value as hex,
    // so nothing in it needs quoting and it never reaches argv.
    const hex = Buffer.from(value, 'utf8').toString('hex');
    const r = run(
      '/usr/bin/security',
      ['-i'],
      `add-generic-password -U -s ${SERVICE} -a ${name} -l "Relay release: ${name}" -X ${hex}\n`,
    );
    if (r.status !== 0 || /error/i.test(r.stderr))
      throw new Error(r.stderr.trim() || 'security failed.');
  },
  remove(name) {
    const r = run('/usr/bin/security', [
      'delete-generic-password',
      '-s',
      SERVICE,
      '-a',
      name,
    ]);
    if (r.status === 44) return false;
    if (r.status !== 0) throw new Error(r.stderr.trim());
    return true;
  },
};

// --- Linux -----------------------------------------------------------------

const linux = {
  read(name) {
    const r = run('secret-tool', [
      'lookup',
      'service',
      SERVICE,
      'account',
      name,
    ]);
    // secret-tool exits 1 with nothing printed when there is no such item.
    if (r.status !== 0) {
      if (!r.stderr.trim()) return null;
      throw new Error(r.stderr.trim());
    }
    return r.stdout.replace(/\n$/, '');
  },
  write(name, value) {
    const r = run(
      'secret-tool',
      [
        'store',
        `--label=Relay release: ${name}`,
        'service',
        SERVICE,
        'account',
        name,
      ],
      value,
    );
    if (r.status !== 0)
      throw new Error(r.stderr.trim() || 'secret-tool failed.');
  },
  remove(name) {
    if (linux.read(name) === null) return false;
    const r = run('secret-tool', [
      'clear',
      'service',
      SERVICE,
      'account',
      name,
    ]);
    if (r.status !== 0) throw new Error(r.stderr.trim());
    return true;
  },
};

// --- Windows ---------------------------------------------------------------

// Credential Manager has no command that reads a password back, so a small
// PowerShell script calls the Win32 API. The value travels on stdin and
// stdout as base64, so encodings can't mangle it.
const WIN_API = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RelayCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public long LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes;
    public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredReadW(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredWriteW(ref CREDENTIAL cred, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")]
  public static extern void CredFree(IntPtr cred);
}
'@
$ErrorActionPreference = 'Stop'
$target = $env:RELAY_CRED_TARGET
`;

const WIN_SCRIPTS = {
  read: `${WIN_API}
$p = [IntPtr]::Zero
if (-not [RelayCred]::CredReadW($target, 1, 0, [ref]$p)) {
  if ([Runtime.InteropServices.Marshal]::GetLastWin32Error() -eq 1168) { exit 44 }
  throw "CredRead failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
}
$c = [Runtime.InteropServices.Marshal]::PtrToStructure($p, [type][RelayCred+CREDENTIAL])
$bytes = New-Object byte[] $c.CredentialBlobSize
[Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $bytes, 0, $c.CredentialBlobSize)
[RelayCred]::CredFree($p)
[Console]::Out.Write([Convert]::ToBase64String($bytes))
`,
  write: `${WIN_API}
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
$c = New-Object RelayCred+CREDENTIAL
$c.Type = 1; $c.TargetName = $target; $c.UserName = $env:USERNAME; $c.Persist = 2
$c.CredentialBlobSize = $bytes.Length
$c.CredentialBlob = [Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
[Runtime.InteropServices.Marshal]::Copy($bytes, 0, $c.CredentialBlob, $bytes.Length)
try {
  if (-not [RelayCred]::CredWriteW([ref]$c, 0)) { throw "CredWrite failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
} finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($c.CredentialBlob) }
`,
  remove: `${WIN_API}
if (-not [RelayCred]::CredDeleteW($target, 1, 0)) {
  if ([Runtime.InteropServices.Marshal]::GetLastWin32Error() -eq 1168) { exit 44 }
  throw "CredDelete failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
}
`,
};

function powershell(script, name, input) {
  const r = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(script, 'utf16le').toString('base64'),
    ],
    {
      input,
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, RELAY_CRED_TARGET: `${SERVICE}:${name}` },
    },
  );
  if (r.error) throw r.error;
  return r;
}

const windows = {
  read(name) {
    const r = powershell(WIN_SCRIPTS.read, name);
    if (r.status === 44) return null;
    if (r.status !== 0) throw new Error(r.stderr.trim());
    // Stored as UTF-8 bytes by write() below.
    return Buffer.from(r.stdout.trim(), 'base64').toString('utf8');
  },
  write(name, value) {
    const r = powershell(
      WIN_SCRIPTS.write,
      name,
      Buffer.from(value, 'utf8').toString('base64'),
    );
    if (r.status !== 0) throw new Error(r.stderr.trim());
  },
  remove(name) {
    const r = powershell(WIN_SCRIPTS.remove, name);
    if (r.status === 44) return false;
    if (r.status !== 0) throw new Error(r.stderr.trim());
    return true;
  },
};

const store = { darwin: mac, linux, win32: windows }[process.platform];

function known(name) {
  if (!SECRETS[name])
    throw new Error(
      `unknown secret "${name}". Known: ${Object.keys(SECRETS).join(', ')}.`,
    );
}

/** The stored value, or null when there is none (or no store here). */
export function readSecret(name) {
  known(name);
  return store ? store.read(name) : null;
}

export function writeSecret(name, value) {
  known(name);
  if (!store) throw new Error(`no secret store on ${process.platform}.`);
  store.write(name, value);
}

export function deleteSecret(name) {
  known(name);
  if (!store) throw new Error(`no secret store on ${process.platform}.`);
  return store.remove(name);
}

/**
 * The environment variables for `names`, read from the store, leaving out any
 * already set in `env` (an explicit variable wins) and any not stored.
 */
export function secretEnv(names, env = process.env) {
  const out = {};
  for (const name of names) {
    const variable = SECRETS[name].env;
    if (env[variable]) continue;
    const value = readSecret(name);
    if (value) out[variable] = value;
  }
  return out;
}

// --- Command line ----------------------------------------------------------

async function main([action, name]) {
  const usage = `Usage: npm run secrets -- <set|get|delete|list> [name]\n\nSecrets:\n${Object.entries(
    SECRETS,
  )
    .map(
      ([key, { env, about }]) =>
        `  ${key.padEnd(24)} ${env}\n  ${''.padEnd(24)} ${about}`,
    )
    .join('\n')}`;
  switch (action) {
    case 'list':
      for (const key of Object.keys(SECRETS))
        console.log(
          `${readSecret(key) === null ? '  ' : '✓ '}${key.padEnd(24)} ${SECRETS[key].env}`,
        );
      return;
    case 'set': {
      known(name);
      console.log(SECRETS[name].about);
      const value = await askHidden(`${name}: `);
      if (!value) throw new Error('nothing typed; nothing stored.');
      writeSecret(name, value);
      console.log(`Stored ${name}.`);
      return;
    }
    case 'get': {
      known(name);
      const value = readSecret(name);
      if (value === null) throw new Error(`${name} isn't stored.`);
      // Only to a pipe or file, never echoed onto the screen by accident.
      if (process.stdout.isTTY)
        throw new Error(`refusing to print ${name} to the terminal; pipe it.`);
      process.stdout.write(value);
      return;
    }
    case 'delete':
      console.log(
        deleteSecret(name) ? `Deleted ${name}.` : `${name} wasn't stored.`,
      );
      return;
    default:
      console.log(usage);
      if (action && action !== 'help') process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch((error) => {
    console.error(`secrets: ${error.message}`);
    process.exit(1);
  });
