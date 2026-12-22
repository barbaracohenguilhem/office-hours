import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PREVIEW_PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;
const STARTUP_TIMEOUT_MS = 15_000;
const POLL_INTERVAL_MS = 250;

const ENTRY_CHECKS = [
  {
    route: '/',
    file: 'index.html',
    requiredMarkers: ['<main id="app">', '<canvas id="world"'],
  },
  {
    route: '/studio.html',
    file: 'studio.html',
    requiredMarkers: ['<main id="studio-app">', '<canvas id="studio-world"'],
  },
];

function extractLocalRefs(html) {
  const refs = new Set();
  const attrPattern = /\b(?:src|href)=["']([^"']+)["']/gi;
  let match;
  while ((match = attrPattern.exec(html)) !== null) {
    const raw = match[1].trim();
    if (
      !raw ||
      raw.startsWith('#') ||
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('//') ||
      raw.startsWith('data:') ||
      raw.startsWith('mailto:') ||
      raw.startsWith('javascript:')
    ) {
      continue;
    }
    refs.add(raw);
  }
  return [...refs];
}

function verifyStaticDist() {
  if (!existsSync(DIST_DIR) || !statSync(DIST_DIR).isDirectory()) {
    throw new Error(`Missing build directory at ${DIST_DIR}. Run "npm run build" first.`);
  }

  let verifiedAssetCount = 0;

  for (const entry of ENTRY_CHECKS) {
    const filePath = path.join(DIST_DIR, entry.file);
    if (!existsSync(filePath)) {
      throw new Error(`Missing built HTML entry: dist/${entry.file}`);
    }
    const html = readFileSync(filePath, 'utf8');
    if (html.trim().length === 0) {
      throw new Error(`Built HTML entry dist/${entry.file} is empty.`);
    }
    for (const marker of entry.requiredMarkers) {
      if (!html.includes(marker)) {
        throw new Error(`Built HTML entry dist/${entry.file} is missing expected markup: ${marker}`);
      }
    }

    const refs = extractLocalRefs(html);
    if (refs.length === 0) {
      throw new Error(`Built HTML entry dist/${entry.file} references no local assets.`);
    }

    for (const ref of refs) {
      const cleanRef = ref.split(/[?#]/)[0];
      const relativePath = cleanRef.replace(/^\/+/, '').replace(/^\.\//, '');
      const resolvedPath = path.resolve(DIST_DIR, relativePath);
      if (!resolvedPath.startsWith(DIST_DIR + path.sep)) {
        throw new Error(`Asset reference "${ref}" in dist/${entry.file} escapes dist/.`);
      }
      if (!existsSync(resolvedPath)) {
        throw new Error(`Missing asset "${ref}" referenced by dist/${entry.file} (expected ${resolvedPath}).`);
      }
      if (statSync(resolvedPath).size === 0) {
        throw new Error(`Asset "${ref}" referenced by dist/${entry.file} is empty.`);
      }
      verifiedAssetCount += 1;
    }
  }

  console.log(
    `[smoke-check] Static dist verification passed (${ENTRY_CHECKS.length} HTML entries, ${verifiedAssetCount} asset references).`,
  );
}

function stopProcessTree(child) {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }
  try {
    if (process.platform !== 'win32' && child.pid) {
      process.kill(-child.pid, 'SIGTERM');
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Process may already have exited.
  }
}

function forceKillProcessTree(child) {
  if (!child || child.exitCode !== null) {
    return;
  }
  try {
    if (process.platform !== 'win32' && child.pid) {
      process.kill(-child.pid, 'SIGKILL');
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    // Process may already have exited.
  }
}

async function waitForPreview(child, getLogs) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Preview server exited early with code ${child.exitCode}.\n${getLogs()}`,
      );
    }
    try {
      const response = await fetch(`${BASE_URL}/`, { redirect: 'manual' });
      if (response.status >= 200 && response.status < 500) {
        return;
      }
    } catch {
      // Server not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(
    `Timed out after ${STARTUP_TIMEOUT_MS}ms waiting for preview server on port ${PREVIEW_PORT}.\n${getLogs()}`,
  );
}

async function verifyHttpEntry(entry) {
  const pageUrl = new URL(entry.route, BASE_URL);
  const response = await fetch(pageUrl);
  if (response.status !== 200) {
    throw new Error(`GET ${entry.route} returned HTTP ${response.status} (expected 200).`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('text/html')) {
    throw new Error(`GET ${entry.route} returned unexpected content-type "${contentType}".`);
  }

  const html = await response.text();
  if (html.trim().length === 0) {
    throw new Error(`GET ${entry.route} returned an empty response body.`);
  }
  if (!html.toLowerCase().includes('<!doctype html>')) {
    throw new Error(`GET ${entry.route} did not return a valid HTML document.`);
  }
  for (const marker of entry.requiredMarkers) {
    if (!html.includes(marker)) {
      throw new Error(`GET ${entry.route} is missing expected root markup: ${marker}`);
    }
  }

  const refs = extractLocalRefs(html);
  for (const ref of refs) {
    const assetUrl = new URL(ref, pageUrl);
    if (assetUrl.origin !== BASE_URL) {
      continue;
    }
    const assetResponse = await fetch(assetUrl);
    if (assetResponse.status !== 200) {
      throw new Error(
        `Asset GET ${assetUrl.pathname} (referenced by ${entry.route}) returned HTTP ${assetResponse.status} (expected 200).`,
      );
    }
    const buffer = await assetResponse.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error(`Asset GET ${assetUrl.pathname} (referenced by ${entry.route}) returned an empty body.`);
    }
  }

  console.log(
    `[smoke-check] HTTP 200 ${entry.route} (${html.length} bytes, ${refs.length} referenced assets verified).`,
  );
}

async function main() {
  verifyStaticDist();

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(npmCmd, ['run', 'preview', '--', '--strictPort'], {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    env: process.env,
  });

  const logs = [];
  const captureLog = (chunk) => {
    logs.push(chunk.toString('utf8'));
    if (logs.length > 100) {
      logs.shift();
    }
  };
  child.stdout?.on('data', captureLog);
  child.stderr?.on('data', captureLog);

  const handleSignal = () => {
    stopProcessTree(child);
    process.exit(1);
  };
  process.once('SIGINT', handleSignal);
  process.once('SIGTERM', handleSignal);

  try {
    await waitForPreview(child, () => logs.join('').trim());
    for (const entry of ENTRY_CHECKS) {
      await verifyHttpEntry(entry);
    }
    console.log('[smoke-check] All preview HTTP smoke checks passed.');
  } finally {
    process.off('SIGINT', handleSignal);
    process.off('SIGTERM', handleSignal);
    stopProcessTree(child);
    await new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        forceKillProcessTree(child);
        resolve();
      }, 3_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

main().catch((error) => {
  console.error(`[smoke-check] FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
