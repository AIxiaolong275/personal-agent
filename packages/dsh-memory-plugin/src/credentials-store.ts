import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface MaskedCredentialStatus {
  envName: string;
  configured: boolean;
  source: 'credentials_yaml' | 'env' | 'none';
  masked: string;
}

const ENV_NAME_RE = /^[A-Z][A-Z0-9_]{2,63}$/;

export function getDshHomeDir(): string {
  return process.env.DSH_HOME || join(homedir(), '.dsh');
}

export function getCredentialsPath(dshHome = getDshHomeDir()): string {
  return join(dshHome, '.credentials.yaml');
}

export function validateEnvName(envName: string): string {
  const clean = (envName ?? '').trim();
  if (!ENV_NAME_RE.test(clean)) {
    throw new Error(`环境变量名不合法: "${clean}"（需为大写字母/数字/下划线，如 SILICONFLOW_API_KEY）`);
  }
  return clean;
}

export function maskSecret(secret: string): string {
  const s = secret.trim();
  if (!s) return '';
  if (s.length <= 10) return '已配置（****）';
  return `${s.slice(0, 5)}…${s.slice(-4)}`;
}

function unquoteYamlScalar(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return t;
}

function quoteYamlScalar(value: string): string {
  if (/^[A-Za-z0-9_./:-]+$/.test(value)) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Parse only `refs:` scalar values from ~/.dsh/.credentials.yaml without exposing `records:`.
 */
export function readRefsFromCredentialsYaml(credPath = getCredentialsPath()): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(credPath)) return map;
  const raw = readFileSync(credPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  let inRefs = false;
  for (const line of lines) {
    if (/^refs:\s*$/.test(line)) {
      inRefs = true;
      continue;
    }
    if (inRefs && /^\S/.test(line)) {
      inRefs = false;
      continue;
    }
    if (!inRefs) continue;
    const m = /^  ([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (m && m[1]) {
      const val = unquoteYamlScalar(m[2] ?? '');
      if (val) map.set(m[1], val);
    }
  }
  return map;
}

/**
 * Host-only secret lookup: prefers ~/.dsh/.credentials.yaml refs, falls back to process.env.
 * Never log or send the returned value to the browser!
 */
export function resolveCredentialSecret(envName: string, dshHome = getDshHomeDir()): string {
  const clean = (envName ?? '').trim();
  if (!clean) return '';
  try {
    const refs = readRefsFromCredentialsYaml(getCredentialsPath(dshHome));
    const fromFile = refs.get(clean);
    if (fromFile) return fromFile;
  } catch {
    // ignore read failure and fall back to env
  }
  return (process.env[clean] ?? '').trim();
}

export function getMaskedCredentialStatus(envName: string, dshHome = getDshHomeDir()): MaskedCredentialStatus {
  const clean = (envName ?? '').trim();
  if (!clean) return { envName: '', configured: false, source: 'none', masked: '' };
  try {
    const refs = readRefsFromCredentialsYaml(getCredentialsPath(dshHome));
    const fromFile = refs.get(clean);
    if (fromFile) {
      return { envName: clean, configured: true, source: 'credentials_yaml', masked: maskSecret(fromFile) };
    }
  } catch {
    // fall through
  }
  const fromEnv = (process.env[clean] ?? '').trim();
  if (fromEnv) {
    return { envName: clean, configured: true, source: 'env', masked: maskSecret(fromEnv) };
  }
  return { envName: clean, configured: false, source: 'none', masked: '' };
}

/**
 * Safely insert/update one key inside `refs:` in ~/.dsh/.credentials.yaml while
 * preserving `version:`, `records:`, and all other refs untouched.
 */
export function setCredentialRef(envName: string, secret: string, dshHome = getDshHomeDir()): void {
  const key = validateEnvName(envName);
  const value = (secret ?? '').replace(/[\r\n]/g, '').trim();
  if (!value) throw new Error('密钥不能为空。');

  const credPath = getCredentialsPath(dshHome);
  mkdirSync(dirname(credPath), { recursive: true });
  const encoded = quoteYamlScalar(value);

  if (!existsSync(credPath)) {
    writeFileSync(credPath, `version: 1\nrefs:\n  ${key}: ${encoded}\nrecords: {}\n`, 'utf8');
    return;
  }

  const raw = readFileSync(credPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const refsIdx = lines.findIndex((l) => /^refs:\s*$/.test(l));
  if (refsIdx === -1) {
    const sep = raw.endsWith('\n') ? '' : '\n';
    writeFileSync(credPath, `${raw}${sep}refs:\n  ${key}: ${encoded}\n`, 'utf8');
    return;
  }

  let endIdx = lines.length;
  for (let i = refsIdx + 1; i < lines.length; i += 1) {
    if (/^\S/.test(lines[i] ?? '')) {
      endIdx = i;
      break;
    }
  }

  const keyRe = new RegExp(`^  ${key}:\\s*`);
  let updated = false;
  for (let i = refsIdx + 1; i < endIdx; i += 1) {
    if (keyRe.test(lines[i] ?? '')) {
      lines[i] = `  ${key}: ${encoded}`;
      updated = true;
      break;
    }
  }
  if (!updated) {
    lines.splice(endIdx, 0, `  ${key}: ${encoded}`);
  }
  writeFileSync(credPath, lines.join('\n'), 'utf8');
}

export function deleteCredentialRef(envName: string, dshHome = getDshHomeDir()): boolean {
  const key = validateEnvName(envName);
  const credPath = getCredentialsPath(dshHome);
  if (!existsSync(credPath)) return false;
  const raw = readFileSync(credPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const refsIdx = lines.findIndex((l) => /^refs:\s*$/.test(l));
  if (refsIdx === -1) return false;
  let endIdx = lines.length;
  for (let i = refsIdx + 1; i < lines.length; i += 1) {
    if (/^\S/.test(lines[i] ?? '')) {
      endIdx = i;
      break;
    }
  }
  const keyRe = new RegExp(`^  ${key}:\\s*`);
  const next = lines.filter((l, i) => !(i > refsIdx && i < endIdx && keyRe.test(l)));
  if (next.length === lines.length) return false;
  writeFileSync(credPath, next.join('\n'), 'utf8');
  return true;
}
