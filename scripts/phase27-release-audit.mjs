#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const requiredDeviceCases = {
  'cold-reopen-signed-in': 20,
  'repeat-voice-video-calls': 10,
  'foreground-answer-decline': 2,
  'background-incoming': 2,
  'locked-incoming': 2,
  'process-killed-not-force-stopped': 2,
  'force-stop-limitation': 1,
  'microphone-camera-denied': 1,
  'mute-speaker-bluetooth': 1,
  'physical-camera-switch': 2,
  'video-background-camera-off': 2,
  'wifi-mobile-reconnect': 2,
  'airplane-recovery': 1,
  'caller-cancels-while-answering': 2,
  'history-all-outcomes': 1,
  'history-pagination': 1,
  'history-account-switch': 1,
  'privacy-calls-off': 1,
  'block-mid-call': 1,
  'worker-revokes-room': 1,
  'navigation-and-keyboard': 2,
  'chat-regression': 1,
};
const evidenceConfirmations = [
  'migrationsApplied', 'functionsDeployed', 'minuteWorkerVerified',
  'sameApkOnBothPhones', 'noDataClearingNeeded',
];
const fingerprintInputs = [
  'src', 'supabase', 'plugins', 'scripts', 'tests', 'assets',
  'package.json', 'package-lock.json', 'app.json', 'app.config.js', 'eas.json',
  'tsconfig.json', 'release/android-release-baseline.json',
];
export function sourceFingerprint(projectRoot = root) {
  const files = [];
  function collect(relative) {
    const absolute = path.join(projectRoot, relative);
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink()) throw new Error(`Source fingerprint does not accept symlinks: ${relative}`);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(absolute).sort()) {
        if (name.startsWith('.') || name === 'node_modules') continue;
        collect(`${relative}/${name}`);
      }
    } else if (stat.isFile()) files.push(relative);
  }
  fingerprintInputs.forEach(collect);
  const hash = crypto.createHash('sha256');
  for (const file of files.sort()) {
    let content = fs.readFileSync(path.join(projectRoot, file));
    if (/\.(?:[cm]?js|jsx|ts|tsx|json|sql|toml|md|txt|xml|svg|ya?ml)$/i.test(file)) {
      content = Buffer.from(content.toString('utf8').replaceAll('\r\n', '\n'));
    }
    hash.update(file); hash.update('\0'); hash.update(String(content.length)); hash.update('\0'); hash.update(content);
  }
  return hash.digest('hex');
}

export function auditCallSource(projectRoot = root, phase = 'all') {
  const failures = [];
  const historyFiles = [
    'src/app/(app)/calls.tsx', 'src/services/call-history-service.ts',
    'src/utils/call-history.ts', 'src/types/call-history.ts',
    'supabase/migrations/202609120027_phase27_10_call_history.sql',
    'supabase/phase27_10_verify.sql', 'docs/PHASE27_10_ACCEPTANCE.md',
  ];
  const securityFiles = [
    'supabase/migrations/202609120028_phase27_11_call_security.sql',
    'supabase/functions/reconcile-call-rooms/index.ts',
    'supabase/functions/_shared/livekit-room-admin.mjs',
    'supabase/functions/_shared/read-call-request.mjs',
    'supabase/phase27_11_verify.sql', 'supabase/phase27_12_schedule.sql',
    'docs/PHASE27_11_ACCEPTANCE.md',
  ];
  const releaseFiles = [
    'src/utils/session-restorer.ts', 'src/app/index.tsx',
    'tests/phase27-12-call-lifecycle.test.mjs', 'tests/phase27-12-startup.test.mjs',
    'tests/phase27-12-call-database.test.mjs', 'tests/phase27-12-provider-cleanup.test.mjs',
    'tests/phase27-12-release-gate.test.mjs', 'scripts/generate-route-types.mjs',
    'docs/PHASE27_12_DEVICE_QA.md', 'docs/PHASE27_9_TO_12_RUNBOOK.md',
    'release/calls/device-evidence.example.json',
  ];
  for (const file of [...historyFiles, ...(phase !== '27.10' ? securityFiles : []), ...(phase === 'all' ? releaseFiles : [])]) {
    if (!fs.existsSync(path.join(projectRoot, file)) || !fs.statSync(path.join(projectRoot, file)).size) failures.push(`Missing ${file}`);
  }
  const read = relative => fs.readFileSync(path.join(projectRoot, relative), 'utf8');
  const app = JSON.parse(read('app.json')).expo;
  if (app.android.package !== 'com.prakashdash.pulsechat' || app.version !== '1.0.1' || app.android.versionCode !== 25) failures.push('Expected PulseChat Android identity 1.0.1 (25).');
  const scripts = JSON.parse(read('package.json')).scripts;
  if (!scripts.typecheck.includes('routes:generate')) failures.push('Typecheck must regenerate Expo routes on clean installs.');
  const runtime = read('src/services/call-room-runtime.native.ts');
  if (runtime.includes('const sharedRoom = new Room') || !runtime.includes('signal?.aborted')) failures.push('Native call startup must be lazy and cancellable.');
  if (!runtime.includes('cameraTrack.restartTrack({ facingMode: expectedNativeFacing })')) failures.push('Camera switch must change the physical camera.');
  if (phase !== '27.10' && !read('supabase/functions/issue-call-token/index.ts').includes("rpc('authorize_my_call_token'")) failures.push('Token issuance must recheck server authorization.');
  return failures;
}

function actualEvidenceFile(directory, relative) {
  if (typeof relative !== 'string' || !relative.trim() || path.isAbsolute(relative)) return null;
  try {
    const base = fs.realpathSync(directory);
    const file = fs.realpathSync(path.resolve(base, relative));
    const within = path.relative(base, file);
    if (within.startsWith('..') || path.isAbsolute(within) || !fs.statSync(file).isFile() || !fs.statSync(file).size) return null;
    return file;
  } catch { return null; }
}
export function validateDeviceEvidence(evidence, { fingerprint, evidenceDirectory, now = new Date() } = {}) {
  const failures = [];
  if (evidence?.schemaVersion !== 1) failures.push('Use the version 1 device evidence form.');
  if (!/^[a-f0-9]{64}$/i.test(evidence?.sourceFingerprint ?? '') || evidence.sourceFingerprint !== fingerprint) failures.push('Device evidence must match the current source fingerprint.');
  if (evidence?.versionName !== '1.0.1' || evidence?.versionCode !== 25) failures.push('Device QA must use version 1.0.1 (25).');
  const age = now.getTime() - Date.parse(evidence?.testedAt ?? '');
  if (!Number.isFinite(age) || age < 0 || age > 30 * 86400000) failures.push('Device evidence must be dated within the past 30 days.');
  const devices = evidence?.devices;
  if (!Array.isArray(devices) || devices.length < 2 || new Set(devices.map(d => d?.alias)).size < 2 || devices.some(d => !d?.alias?.trim() || !d?.model?.trim() || !d?.androidVersion?.trim() || d?.physical !== true)) failures.push('Record two distinct physical Android phones.');
  for (const name of evidenceConfirmations) if (evidence?.deployment?.[name] !== true) failures.push(`Confirm ${name} with actual results.`);
  const apk = evidenceDirectory && actualEvidenceFile(evidenceDirectory, evidence?.apkFile);
  if (!apk || !apk.toLowerCase().endsWith('.apk')) failures.push('Keep the tested APK inside release/calls/evidence and record its relative filename.');
  else if (crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex') !== evidence?.apkSha256) failures.push('Tested APK checksum does not match the evidence.');
  for (const [id, runs] of Object.entries(requiredDeviceCases)) {
    const result = evidence?.cases?.[id];
    if (result?.status !== 'pass' || !Number.isInteger(result?.runs) || result.runs < runs) failures.push(`${id}: record at least ${runs} successful run(s).`);
    if (!evidenceDirectory || !actualEvidenceFile(evidenceDirectory, result?.evidenceFile)) failures.push(`${id}: attach a nonempty local evidence file.`);
  }
  return failures;
}
function run() {
  const arguments_ = process.argv.slice(2);
  if (arguments_.includes('--fingerprint')) { process.stdout.write(`${sourceFingerprint()}\n`); return; }
  const phase = arguments_.includes('--phase') ? arguments_[arguments_.indexOf('--phase') + 1] : 'all';
  if (!['all', '27.10', '27.11'].includes(phase)) throw new Error('Use --phase 27.10, --phase 27.11, --source-only, --fingerprint or no arguments for the device gate.');
  const failures = auditCallSource(root, phase);
  const sourceOnly = arguments_.includes('--source-only') || phase !== 'all';
  if (!sourceOnly) {
    const evidenceFile = path.join(root, 'release/calls/device-evidence.json');
    if (!fs.existsSync(evidenceFile)) failures.push('Two-phone device evidence is pending. Follow docs/PHASE27_12_DEVICE_QA.md; do not mark Phase 27.12 complete.');
    else failures.push(...validateDeviceEvidence(JSON.parse(fs.readFileSync(evidenceFile, 'utf8')), { fingerprint: sourceFingerprint(), evidenceDirectory: path.join(root, 'release/calls/evidence') }));
  }
  failures.forEach(f => process.stdout.write(`[FAIL] ${f}\n`));
  if (!failures.length) process.stdout.write(sourceOnly ? '[PASS] Call source contracts are present. Physical-device QA is a separate release gate.\n' : '[PASS] Source identity and owner-supplied device evidence are consistent. Evidence content requires human review.\n');
  process.stdout.write(`Phase 27 call ${sourceOnly ? 'source audit' : 'release gate'}: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
