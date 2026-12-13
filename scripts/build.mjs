import { access, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(root, 'src');
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const versionPattern = /^[0-9]+[.][0-9]+[.][0-9]+(?:-[0-9A-Za-z.-]+)?(?:[+][0-9A-Za-z.-]+)?$/;
if (typeof packageJson.version !== 'string' || !versionPattern.test(packageJson.version)) {
    throw new Error(`Invalid package version: ${packageJson.version}`);
}
const jsFiles = [];

async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) await walk(fullPath);
        else if (entry.name.endsWith('.js')) jsFiles.push(fullPath);
    }
}

await walk(sourceRoot);
for (const file of jsFiles) {
    const source = await readFile(file, 'utf8');
    const importPattern = /(?:\bfrom\s*|\bimport\s*)['\"]([^'\"]+)['\"]/g;
    for (const match of source.matchAll(importPattern)) {
        const specifier = match[1];
        if (!specifier.startsWith('.')) continue;
        const target = path.resolve(path.dirname(file), specifier);
        try { await access(target); } catch {
            throw new Error(`Unresolved local import in ${path.relative(root, file)}: ${specifier}`);
        }
    }
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) {
        process.stderr.write(result.stderr || result.stdout);
        process.exit(result.status || 1);
    }
}

const dist = path.join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(path.join(root, 'index.html'), path.join(dist, 'index.html'));
await cp(path.join(root, 'style.css'), path.join(dist, 'style.css'));
await cp(sourceRoot, path.join(dist, 'src'), { recursive: true });
const soundDir = path.join(root, 'sounds');
try {
    if ((await stat(soundDir)).isDirectory()) await cp(soundDir, path.join(dist, 'sounds'), { recursive: true });
} catch {
    // Sound assets are optional; procedural SFX keep the game playable without them.
}

await writeFile(
    path.join(dist, 'version.json'),
    `${JSON.stringify({ name: packageJson.name, version: packageJson.version }, null, 2)}${String.fromCharCode(10)}`,
);

console.log(`Build complete for ${packageJson.name}@${packageJson.version}: ${jsFiles.length} JavaScript modules validated and copied to dist/.`);
