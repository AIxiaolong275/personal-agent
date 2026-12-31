#!/usr/bin/env node
/** Build release tarballs. The plugin and MCP packages bundle the shared core so each is a single installable package. */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const packages = join(root, 'packages');
const coreDir = join(packages, 'memory-core');
const releaseDir = join(root, 'release');
const rootLicense = join(root, 'LICENSE');
const readManifest = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const core = readManifest(coreDir);

const requiredBuilds = [
  join(coreDir, 'dist', 'index.js'),
  join(packages, 'dsh-memory-plugin', 'dist', 'index.js'),
  join(packages, 'memory-mcp', 'dist', 'cli.js'),
];
for (const file of requiredBuilds) {
  if (!existsSync(file)) throw new Error(`Missing build output: ${file}. Run 'npm run build' first.`);
}

const targets = [
  { dir: coreDir, name: core.name, bundlesCore: false },
  { dir: join(packages, 'dsh-memory-plugin'), name: 'dsh-pa-memory', bundlesCore: true },
  { dir: join(packages, 'memory-mcp'), name: 'pa-memory-mcp', bundlesCore: true },
];

// Guard against publishing mismatched package versions.
for (const target of targets) {
  const manifest = readManifest(target.dir);
  if (manifest.name !== target.name) throw new Error(`Unexpected package name ${manifest.name} in ${target.dir}`);
  if (target.bundlesCore) {
    const version = manifest.dependencies?.[core.name];
    if (version !== core.version) throw new Error(`${manifest.name} must depend on ${core.name}@${core.version}, found ${version}`);
    if (!(manifest.bundledDependencies ?? []).includes(core.name)) throw new Error(`${manifest.name} must list ${core.name} in bundledDependencies`);
  }
}

rmSync(releaseDir, { recursive: true, force: true });
mkdirSync(releaseDir, { recursive: true });

function npmPack(cwd) {
  const args = ['pack', '--json', '--pack-destination', relative(cwd, releaseDir)];
  const npmCli = process.env.npm_execpath;
  if (npmCli && /\.(?:c?js|mjs)$/i.test(npmCli)) {
    return execFileSync(process.execPath, [npmCli, ...args], { cwd, encoding: 'utf8' });
  }
  return execFileSync('npm', args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' });
}

const summary = [];
for (const target of targets) {
  const manifest = readManifest(target.dir);
  const localCore = join(target.dir, 'node_modules', core.name);
  const packageLicense = join(target.dir, 'LICENSE');
  const copiedLicense = existsSync(rootLicense) && !existsSync(packageLicense);
  if (copiedLicense) cpSync(rootLicense, packageLicense);
  if (target.bundlesCore) {
    rmSync(localCore, { recursive: true, force: true });
    mkdirSync(localCore, { recursive: true });
    cpSync(join(coreDir, 'package.json'), join(localCore, 'package.json'));
    cpSync(join(coreDir, 'dist'), join(localCore, 'dist'), { recursive: true });
    const license = join(coreDir, 'LICENSE');
    if (existsSync(license)) cpSync(license, join(localCore, 'LICENSE'));
  }
  try {
    const output = npmPack(target.dir);
    const packed = JSON.parse(output)[0];
    if (!packed?.filename) throw new Error(`Unexpected npm pack output for ${manifest.name}`);
    const paths = new Set((packed.files ?? []).map((file) => file.path));
    if (existsSync(rootLicense) && !paths.has('LICENSE')) throw new Error(`${packed.filename} does not contain LICENSE`);
    if (target.bundlesCore) {
      const bundledEntry = `node_modules/${core.name}/dist/index.js`;
      if (!paths.has(bundledEntry)) throw new Error(`${packed.filename} does not contain ${bundledEntry}; bundledDependencies were not packed`);
    }
    summary.push({ name: manifest.name, version: manifest.version, file: packed.filename, size: packed.size, entries: paths.size, bundlesCore: target.bundlesCore });
  } finally {
    if (copiedLicense) rmSync(packageLicense, { force: true });
    if (target.bundlesCore) rmSync(localCore, { recursive: true, force: true });
  }
}
console.log(JSON.stringify({ releaseDir, packages: summary }, null, 2));
