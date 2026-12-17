import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  getMimeType,
  isSafeExternalUrl,
  resolveSafeDistPath,
} = require('./desktopServerUtils.cjs');

const ROOT = path.resolve(import.meta.dirname, '..');

test('resolveSafeDistPath resolves root and nested assets safely', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.equal(
    resolveSafeDistPath(distDir, 'app://thinh-vuong/'),
    path.join(distDir, 'index.html')
  );
  assert.equal(
    resolveSafeDistPath(distDir, 'app://thinh-vuong/assets/main.js'),
    path.join(distDir, 'assets', 'main.js')
  );
});

test('resolveSafeDistPath blocks path traversal attempts', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.equal(
    resolveSafeDistPath(distDir, 'app://thinh-vuong/../../etc/passwd'),
    null
  );
  assert.equal(
    resolveSafeDistPath(distDir, 'app://thinh-vuong/%2e%2e/%2e%2e/package.json'),
    null
  );
});

test('getMimeType maps standard web & 3D asset extensions', () => {
  assert.equal(getMimeType('index.html'), 'text/html; charset=utf-8');
  assert.equal(getMimeType('assets/app.js'), 'application/javascript; charset=utf-8');
  assert.equal(getMimeType('assets/style.css'), 'text/css; charset=utf-8');
  assert.equal(getMimeType('icon.png'), 'image/png');
  assert.equal(getMimeType('icon.svg'), 'image/svg+xml');
  assert.equal(getMimeType('unknown.bin'), 'application/octet-stream');
});

test('isSafeExternalUrl allows http/https and rejects unsafe protocols', () => {
  assert.equal(isSafeExternalUrl('https://github.com/user/repo'), true);
  assert.equal(isSafeExternalUrl('http://localhost:3000'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
  assert.equal(isSafeExternalUrl('not-a-url'), false);
});

test('Desktop App folder structure, scripts, and GitHub workflow are present', () => {
  const requiredFiles = [
    'electron/main.cjs',
    'electron/preload.cjs',
    'desktop/electron-builder.yml',
    'desktop/setup-desktop.mjs',
    'desktop/desktopServerUtils.cjs',
    'desktop/start-desktop.bat',
    'desktop/start-desktop.sh',
    'desktop/resources/icon.svg',
    'desktop/resources/icon.png',
    '.github/workflows/build-desktop.yml',
    'README.md',
  ];

  for (const rel of requiredFiles) {
    assert.equal(
      fs.existsSync(path.join(ROOT, rel)),
      true,
      `Missing required Desktop App file: ${rel}`
    );
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.main, 'electron/main.cjs');
  assert.ok(pkg.scripts['desktop:setup']);
  assert.ok(pkg.scripts['desktop:dev']);
  assert.ok(pkg.scripts['desktop:build']);
  assert.ok(pkg.scripts['desktop:pack']);
});

test('desktop/resources/icon.png is a valid 512x512 PNG', () => {
  const buf = fs.readFileSync(path.join(ROOT, 'desktop/resources/icon.png'));
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buf.subarray(0, 8).equals(pngSig), true);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  assert.equal(width, 512);
  assert.equal(height, 512);
});

test('GitHub Actions desktop workflow avoids missing lockfile cache error, ERESOLVE, and Node 20 deprecation', () => {
  const workflow = fs.readFileSync(
    path.join(ROOT, '.github/workflows/build-desktop.yml'),
    'utf8'
  );
  const npmrc = fs.readFileSync(path.join(ROOT, '.npmrc'), 'utf8');
  const builderCfg = fs.readFileSync(
    path.join(ROOT, 'desktop/electron-builder.yml'),
    'utf8'
  );
  assert.equal(workflow.includes("cache: 'npm'"), false);
  assert.equal(workflow.includes('package-manager-cache: false'), true);
  assert.equal(workflow.includes('--legacy-peer-deps'), true);
  assert.equal(workflow.includes('CSC_IDENTITY_AUTO_DISCOVERY: false'), true);
  assert.equal(workflow.includes('actions/checkout@v6'), true);
  assert.equal(workflow.includes('actions/setup-node@v6'), true);
  assert.equal(workflow.includes('actions/upload-artifact@v6'), true);
  assert.equal(npmrc.includes('legacy-peer-deps=true'), true);
  assert.equal(builderCfg.includes('npmRebuild: false'), true);
  assert.equal(builderCfg.includes("'!node_modules/**/*'"), true);
});


