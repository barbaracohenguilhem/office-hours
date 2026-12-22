import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), process.argv[2] ?? 'dist');
const requiredFiles = ['index.html', 'studio.html', 'favicon.svg'];
const htmlEntries = ['index.html', 'studio.html'];

const errors = [];
const verifiedAssets = new Set();

function isNonEmptyFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

function isExternalOrSpecialRef(ref) {
  return (
    ref === '' ||
    ref.startsWith('#') ||
    ref.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ref)
  );
}

function extractLocalRefs(html) {
  const refs = [];
  const attrPattern = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match;
  while ((match = attrPattern.exec(html)) !== null) {
    const raw = (match[1] ?? match[2] ?? '').trim();
    if (isExternalOrSpecialRef(raw)) {
      continue;
    }
    const clean = raw.split(/[?#]/, 1)[0];
    if (clean) {
      refs.push(clean);
    }
  }
  return refs;
}

if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
  console.error(`Build output directory not found: ${distDir}`);
  process.exit(1);
}

for (const relPath of requiredFiles) {
  const fullPath = path.join(distDir, relPath);
  if (!isNonEmptyFile(fullPath)) {
    errors.push(`Missing or empty required file: ${relPath}`);
  }
}

for (const entry of htmlEntries) {
  const entryPath = path.join(distDir, entry);
  if (!isNonEmptyFile(entryPath)) {
    continue;
  }

  const html = fs.readFileSync(entryPath, 'utf8');
  const refs = extractLocalRefs(html);

  if (refs.length === 0) {
    errors.push(`No local asset references found in ${entry}`);
    continue;
  }

  for (const ref of refs) {
    const normalized = ref.replace(/^\/+/, '');
    const resolved = path.resolve(distDir, normalized);
    const withinDist =
      resolved === distDir || resolved.startsWith(`${distDir}${path.sep}`);

    if (!withinDist) {
      errors.push(`Asset reference escapes dist/ in ${entry}: ${ref}`);
      continue;
    }

    if (!isNonEmptyFile(resolved)) {
      errors.push(
        `Missing or empty asset referenced by ${entry}: ${ref} (expected ${path.relative(distDir, resolved)})`,
      );
      continue;
    }

    verifiedAssets.add(path.relative(distDir, resolved));
  }
}

if (errors.length > 0) {
  console.error('Post-build verification failed:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `Verified dist/ build output: ${requiredFiles.join(', ')} and ${verifiedAssets.size} referenced local assets.`,
);
