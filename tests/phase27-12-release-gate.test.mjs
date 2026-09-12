import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import test from 'node:test';
import { requiredDeviceCases, validateDeviceEvidence } from '../scripts/phase27-release-audit.mjs';
const fingerprint = 'a'.repeat(64);
const now = new Date('2026-09-12T12:00:00Z');
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsechat-gate-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, 'fixture.apk'), 'SYNTHETIC TEST FIXTURE, NOT AN ANDROID BUILD');
  fs.writeFileSync(path.join(directory, 'fixture.txt'), 'Synthetic evidence only for validating the gate.');
  const evidence = {
    schemaVersion: 1, sourceFingerprint: fingerprint, versionName: '1.0.1', versionCode: 25,
    testedAt: now.toISOString(), apkFile: 'fixture.apk', apkSha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(directory, 'fixture.apk'))).digest('hex'),
    devices: [{ alias: 'A', model: 'Fixture A', androidVersion: '15', physical: true }, { alias: 'B', model: 'Fixture B', androidVersion: '16', physical: true }],
    deployment: { migrationsApplied: true, functionsDeployed: true, minuteWorkerVerified: true, sameApkOnBothPhones: true, noDataClearingNeeded: true },
    cases: Object.fromEntries(Object.entries(requiredDeviceCases).map(([id, runs]) => [id, { status: 'pass', runs, evidenceFile: 'fixture.txt' }])),
  };
  return { evidence, options: { fingerprint, now, evidenceDirectory: directory } };
}
test('Phase 27.12 release gate rejects an empty device evidence template', () => {
  assert.ok(validateDeviceEvidence({}, { fingerprint, now }).length > 10);
});
test('Phase 27.12 release gate checks dates, real file presence and current source', t => {
  const { evidence, options } = fixture(t);
  assert.deepEqual(validateDeviceEvidence(evidence, options), []);
  evidence.sourceFingerprint = 'b'.repeat(64);
  evidence.testedAt = '2099-01-01T00:00:00Z';
  evidence.cases['locked-incoming'].status = 'pending';
  const failures = validateDeviceEvidence(evidence, options);
  assert.ok(failures.some(f => f.includes('fingerprint')));
  assert.ok(failures.some(f => f.includes('dated')));
  assert.ok(failures.some(f => f.includes('locked-incoming')));
});
test('Phase 27.12 release gate rejects changed APK and paths outside evidence directory', t => {
  const { evidence, options } = fixture(t);
  fs.appendFileSync(path.join(options.evidenceDirectory, 'fixture.apk'), 'changed');
  evidence.cases['block-mid-call'].evidenceFile = '../outside.txt';
  const failures = validateDeviceEvidence(evidence, options);
  assert.ok(failures.some(f => f.includes('checksum')));
  assert.ok(failures.some(f => f.includes('block-mid-call')));
});
