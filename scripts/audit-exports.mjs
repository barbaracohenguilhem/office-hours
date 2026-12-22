import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');
const testsDir = path.join(rootDir, 'tests');

function collectTsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractExports(content) {
  const exports = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const declMatch = line.match(
      /^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(const|let|var|function|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/,
    );
    if (declMatch) {
      exports.push({ line: i + 1, kind: declMatch[1], name: declMatch[2] });
      continue;
    }

    const listMatch = line.match(/^\s*export\s+(type\s+)?\{([^}]*)\}/);
    if (listMatch) {
      const isTypeOnly = Boolean(listMatch[1]);
      for (const rawPart of listMatch[2].split(',')) {
        const part = rawPart.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '').trim();
        if (!part) continue;
        const itemMatch = part.match(/^(type\s+)?([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
        if (!itemMatch) continue;
        const kind = isTypeOnly || Boolean(itemMatch[1]) ? 'type' : 'value';
        const exportedName = itemMatch[3] || itemMatch[2];
        if (exportedName === 'default') continue;
        exports.push({ line: i + 1, kind, name: exportedName });
      }
    }
  }

  return exports;
}

const srcFiles = collectTsFiles(srcDir);
const testFiles = collectTsFiles(testsDir);
const allFiles = [...srcFiles, ...testFiles];
const fileContents = new Map(allFiles.map((file) => [file, fs.readFileSync(file, 'utf8')]));

const violations = [];
let checkedExports = 0;

for (const file of srcFiles) {
  const relPath = path.relative(rootDir, file).split(path.sep).join('/');
  const isContractFile = relPath.endsWith('-contract.ts');
  const exports = extractExports(fileContents.get(file));

  for (const exp of exports) {
    const isTypeExport = exp.kind === 'type' || exp.kind === 'interface';
    if (isContractFile && isTypeExport) continue;

    checkedExports++;
    const refPattern = new RegExp(`\\b${escapeRegExp(exp.name)}\\b`);
    const hasExternalReference = allFiles.some(
      (otherFile) => otherFile !== file && refPattern.test(fileContents.get(otherFile)),
    );

    if (!hasExternalReference) {
      violations.push({ relPath, ...exp });
    }
  }
}

if (violations.length > 0) {
  console.error(
    `Export audit failed: found ${violations.length} unreferenced non-contract export(s) across ${srcFiles.length} source files:`,
  );
  for (const v of violations) {
    console.error(`  ${v.relPath}:${v.line} (${v.kind}) ${v.name}`);
  }
  process.exit(1);
}

console.log(
  `Export audit passed: ${checkedExports} non-contract exports checked across ${srcFiles.length} source files and ${testFiles.length} test files (0 unreferenced).`,
);
