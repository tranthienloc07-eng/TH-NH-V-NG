'use strict';

const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/**
 * Resolve a custom app:// URL pathname safely inside distDir, preventing path traversal.
 * Returns null if the resolved path escapes distDir.
 */
function resolveSafeDistPath(distDir, requestUrl) {
  const rootDir = path.resolve(distDir);
  const rawStr = String(requestUrl || '');
  if (/(^|[\\/])\.\.([\\/]|$)/i.test(rawStr) || /%2e%2e/i.test(rawStr)) {
    return null;
  }

  let pathname = '/';
  try {
    const parsed = new URL(rawStr);
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch {
    pathname = '/';
  }

  if (/(^|[\\/])\.\.([\\/]|$)/.test(pathname)) {
    return null;
  }

  const normalizedRel = pathname.replace(/^\/+/, '');
  const candidateRel = normalizedRel === '' ? 'index.html' : normalizedRel;
  const resolved = path.resolve(rootDir, candidateRel);

  const relativeFromRoot = path.relative(rootDir, resolved);
  if (
    relativeFromRoot.startsWith('..') ||
    path.isAbsolute(relativeFromRoot)
  ) {
    return null;
  }

  return resolved;
}

/**
 * Return the Content-Type header for a given file path.
 */
function getMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

/**
 * Allow opening only safe external HTTP/HTTPS URLs in the OS browser.
 */
function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

module.exports = {
  MIME_TYPES,
  resolveSafeDistPath,
  getMimeType,
  isSafeExternalUrl,
};
