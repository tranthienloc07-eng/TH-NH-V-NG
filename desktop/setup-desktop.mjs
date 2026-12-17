import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const requiredPackages = [
  'electron',
  'electron-builder',
  'concurrently',
  'wait-on',
  'cross-env',
];

const installedDevDeps = pkg.devDependencies || {};
const missing = requiredPackages.filter((name) => {
  const inPkg = Boolean(installedDevDeps[name]);
  const inNodeModules = fs.existsSync(path.join(rootDir, 'node_modules', name));
  return !inPkg || !inNodeModules;
});

if (missing.length > 0) {
  console.log(`Installing Desktop App dependencies: ${missing.join(', ')}`);
  execSync(
    `npm install -D --legacy-peer-deps --no-audit --no-fund ${missing.join(' ')}`,
    { stdio: 'inherit', cwd: rootDir }
  );
} else {
  console.log('Desktop App dependencies are already installed.');
}

console.log('Desktop setup complete. Available commands:');
console.log('  npm run desktop:dev   - Run Desktop App in development mode');
console.log('  npm run desktop:build - Build Desktop App installer (.exe / .dmg / .AppImage)');
