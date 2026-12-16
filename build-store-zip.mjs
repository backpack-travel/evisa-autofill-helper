// Builds clean, store-ready MV3 ZIP packages from tools/visa-autofill-mvp/extension/
// for ALL 4 browsers:
//   1. Chrome Web Store  -> dist/evisa-autofill-helper-v<ver>-store.zip
//   2. Microsoft Edge    -> dist/evisa-autofill-helper-v<ver>-edge.zip
//   3. Opera Add-ons     -> dist/evisa-autofill-helper-v<ver>-opera.zip
//   4. Firefox AMO       -> dist/evisa-autofill-helper-v<ver>-firefox.zip
//      (adds browser_specific_settings.gecko + data_collection_permissions:["none"],
//       switches background.service_worker -> background.scripts, side_panel -> sidebar_action,
//       removes Chrome-only use_dynamic_url)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const EXT_DIR = path.resolve('extension');
const DIST_DIR = path.resolve('dist');
const STORE_LOCALES = ['en', 'ru', 'de', 'es', 'fr', 'it', 'pt', 'tr', 'ar', 'fa', 'hi', 'zh_CN', 'ja', 'ko'];

function copyClean(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.endsWith('.map') || entry.name.endsWith('.bak')) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyClean(s, d);
    else fs.copyFileSync(s, d);
  }
}

function buildTarget(targetName, suffix, transformManifest, transformStage = null) {
  const stageDir = path.join(DIST_DIR, `stage-${targetName}`);
  fs.rmSync(stageDir, { recursive: true, force: true });
  copyClean(EXT_DIR, stageDir);

  if (typeof transformStage === 'function') {
    transformStage(stageDir);
  }

  const manifestPath = path.join(stageDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.manifest_version !== 3) throw new Error('Expected MV3');

  // Strip localhost / 127.0.0.1 everywhere
  manifest.host_permissions = (manifest.host_permissions || []).filter(
    (p) => !p.includes('127.0.0.1') && !p.includes('localhost'),
  );
  if (Array.isArray(manifest.web_accessible_resources)) {
    manifest.web_accessible_resources = manifest.web_accessible_resources.map((entry) => ({
      ...entry,
      matches: (entry.matches || []).filter((m) => !m.includes('127.0.0.1') && !m.includes('localhost')),
    }));
  }

  transformManifest(manifest);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // Verify required icons & all 14 locales
  for (const req of [
    'icons/icon16.png',
    'icons/icon32.png',
    'icons/icon48.png',
    'icons/icon128.png',
    'icons/logo-evisa.svg',
    'icons/backpack-logo-dark.svg',
    ...STORE_LOCALES.map((l) => `_locales/${l}/messages.json`),
  ]) {
    if (!fs.existsSync(path.join(stageDir, req))) {
      throw new Error(`Missing required store asset (${targetName}): ${req}`);
    }
  }

  // Strip dev mock-utopia portal from portals-catalog.js
  const catPath = path.join(stageDir, 'portals-catalog.js');
  const catSrc = fs.readFileSync(catPath, 'utf8');
  const strippedCat = catSrc.replace(/\s*\{\s*id:\s*'mock-utopia'[\s\S]*?ruPassportNote:[^\n]*\n\s*\},/, '');
  fs.writeFileSync(catPath, strippedCat, 'utf8');

  let fileCount = 0;
  let rawBytes = 0;
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else { fileCount++; rawBytes += fs.statSync(p).size; }
    }
  }
  walk(stageDir);

  const zipName = `evisa-autofill-helper-v${manifest.version}-${suffix}.zip`;
  const zipPath = path.join(DIST_DIR, zipName);
  fs.rmSync(zipPath, { force: true });

  // Pack with POSIX forward slashes ('/') so Firefox AMO, Opera, Edge & Chrome all validate 100% cleanly
  execFileSync('python', [
    '-c',
    [
      'import os, sys, zipfile',
      'src, dst = sys.argv[1], sys.argv[2]',
      'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:',
      '    for root, _, files in os.walk(src):',
      '        for f in sorted(files):',
      '            full = os.path.join(root, f)',
      '            arc = os.path.relpath(full, src).replace(os.sep, "/")',
      '            zf.write(full, arc)',
    ].join('\n'),
    stageDir,
    zipPath,
  ], { stdio: 'inherit' });

  const zipBytes = fs.statSync(zipPath).size;
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');

  fs.rmSync(stageDir, { recursive: true, force: true });

  return {
    target: targetName,
    version: manifest.version,
    zipName,
    zipPath,
    fileCount,
    uncompressedMB: +(rawBytes / 1048576).toFixed(2),
    zipMB: +(zipBytes / 1048576).toFixed(2),
    hostPermissionsCount: manifest.host_permissions.length,
    sha256: sha256.slice(0, 16) + '...',
  };
}

const results = [
  // 1) Chrome Web Store
  buildTarget('chrome', 'store', () => {}),

  // 2) Microsoft Edge Add-ons (Chromium MV3 — native sidePanel + use_dynamic_url)
  buildTarget('edge', 'edge', () => {}),

  // 3) Opera Add-ons (Chromium MV3 — wrap non-web .traineddata/.onnx assets into valid .json so Opera's strict MIME/ext validator passes!)
  buildTarget('opera', 'opera', () => {}, (stageDir) => {
    const relTargets = [
      'vendor/lang-data/eng.traineddata',
      'vendor/lang-data/ocrb.traineddata',
      'vendor/docaligner/docaligner-lcnet100.onnx',
      'vendor/paddle/det.onnx',
      'vendor/paddle/rec.onnx',
    ];
    for (const rel of relTargets) {
      const full = path.join(stageDir, rel);
      if (fs.existsSync(full)) {
        const b64 = fs.readFileSync(full).toString('base64');
        fs.writeFileSync(`${full}.json`, JSON.stringify({ b64 }), 'utf8');
        fs.rmSync(full, { force: true });
      }
    }
  }),

  // 4) Mozilla Firefox Add-ons (AMO MV3)
  buildTarget('firefox', 'firefox', (m) => {
    m.browser_specific_settings = {
      gecko: {
        id: 'evisa-autofill@backpack.travel',
        strict_min_version: '140.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    };
    m.permissions = (m.permissions || []).filter((p) => p !== 'sidePanel');
    delete m.side_panel;
    m.sidebar_action = {
      default_panel: 'sidepanel.html',
      default_title: '__MSG_actionTitle__',
      default_icon: {
        16: 'icons/icon16.png',
        32: 'icons/icon32.png',
        48: 'icons/icon48.png',
        128: 'icons/icon128.png',
      },
    };
    m.background = {
      scripts: ['background.js'],
      type: 'module',
    };
    if (Array.isArray(m.web_accessible_resources)) {
      m.web_accessible_resources = m.web_accessible_resources.map(({ use_dynamic_url, ...rest }) => rest);
    }
  }),
];

console.log(JSON.stringify({ ok: true, localesCount: STORE_LOCALES.length, builds: results }, null, 2));
