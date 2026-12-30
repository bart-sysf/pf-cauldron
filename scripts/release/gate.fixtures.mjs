import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authorizeRelease, classifyReleaseLookup, imageTagAction, nextVersion, releaseVersion, resolvePriorRelease } from './gate.mjs';

const good = { base: { ref: 'main', repo: { full_name: 'bart-sysf/pf-cauldron' } }, merged_at: '2026-11-22T00:00:00Z', merge_commit_sha: 'abc' };

test('release gate accepts only a merged PR whose merge SHA is this main push', () => {
  const common = { event: 'push', ref: 'refs/heads/main', repository: 'bart-sysf/pf-cauldron', expectedRepository: 'bart-sysf/pf-cauldron', commit: 'abc', currentMain: 'abc' };
  assert.equal(authorizeRelease({ ...common, pullRequests: [good] }), true);
  for (const change of [
    { event: 'pull_request' }, { event: 'workflow_dispatch' }, { ref: 'refs/heads/topic' },
    { repository: 'fork/pf-cauldron' }, { commit: 'unrelated' }, { lookupSucceeded: false }
  ]) assert.equal(authorizeRelease({ ...common, ...change, pullRequests: [good] }), false);
  assert.equal(authorizeRelease({ ...common, pullRequests: [{ ...good, base: { ...good.base, ref: 'develop' } }] }), false);
  assert.equal(authorizeRelease({ ...common, currentMain: 'newer', existingRelease: false, pullRequests: [good] }), false);
  assert.equal(authorizeRelease({ ...common, currentMain: 'newer', existingRelease: true, pullRequests: [good] }), true);
});

test('retry identity requires a released version tag on the approved commit itself', () => {
  const valid = { tag: 'v1.2.3', version: '1.2.3', commit: 'abc', releaseExists: true };
  assert.deepEqual(resolvePriorRelease('abc', [valid]), valid);
  assert.equal(resolvePriorRelease('abc', [{ ...valid, commit: 'unrelated' }]), null);
  assert.equal(resolvePriorRelease('abc', [{ ...valid, releaseExists: false }]), null);
  assert.equal(resolvePriorRelease('abc', [{ ...valid, tag: 'v1.2.3-beta', version: '1.2.3-beta' }]), null);
  assert.equal(resolvePriorRelease('abc', []), null);
});

test('release lookup fails closed except for a confirmed missing release', () => {
  assert.equal(classifyReleaseLookup({ status: 0 }), true);
  assert.equal(classifyReleaseLookup({ status: 1, stderr: 'HTTP 404: Not Found' }), false);
  assert.throws(() => classifyReleaseLookup({ status: 1, stderr: 'could not resolve host' }), /Could not verify GitHub release/);
  assert.throws(() => classifyReleaseLookup({ status: 1, stderr: 'HTTP 403: Forbidden' }), /Could not verify GitHub release/);
});

test('configured release rules map breaking, feat, fix, chore, and default tags', () => {
  const config = JSON.parse(readFileSync(new URL('../../.releaserc.json', import.meta.url), 'utf8'));
  const analyzer = config.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === '@semantic-release/commit-analyzer')[1];
  const rules = Object.fromEntries(analyzer.releaseRules.map(rule => [rule.type, rule.release]));
  assert.deepEqual(rules, { breaking: 'major', feat: 'minor', fix: 'patch', chore: 'patch' });
  assert.equal(config.tagFormat, 'v${version}');
  assert.equal(analyzer.preset, 'angular');
});

test('an existing release wins over a new semantic version; otherwise no release means no image', () => {
  assert.deepEqual(releaseVersion({ published: true, version: '1.2.3' }), { version: '1.2.3', retry: false });
  assert.deepEqual(releaseVersion({ published: false, existingTag: { version: '1.2.3' } }), { version: '1.2.3', retry: true });
  assert.equal(releaseVersion({ published: false }), null);
});

test('an original run can recover its own Git tag after main advances and publish only a missing image', () => {
  const repo = mkdtempSync(join(tmpdir(), 'featforge-release-'));
  try {
    const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false',
      '-c', 'tag.gpgsign=false', '-c', 'user.name=Release Fixtures', '-c', 'user.email=release@example.invalid',
      ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    git('init', '--initial-branch=main');
    git('commit', '--allow-empty', '-m', 'feat: approved merge');
    const approved = git('rev-parse', 'HEAD');
    // Two released tags, one tag without a release and a pre-release tag, all on the approved commit.
    for (const tag of ['v1.9.0', 'v1.10.0', 'v1.11.0', 'v2.0.0-beta']) git('tag', tag);
    git('commit', '--allow-empty', '-m', 'docs: later main');
    const gh = join(repo, 'gh');
    writeFileSync(gh, '#!/bin/sh\ncase "$3" in v1.9.0|v1.10.0|v2.0.0-beta) exit 0 ;; esac\necho "release not found" >&2\nexit 1\n');
    chmodSync(gh, 0o755);
    const lookup = (sha) => JSON.parse(execFileSync(process.execPath,
      [fileURLToPath(new URL('./prior-release.mjs', import.meta.url)), sha],
      { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: repo + delimiter + process.env.PATH } }));
    assert.equal(lookup(approved)?.version, '1.10.0');
    assert.equal(lookup(git('rev-parse', 'HEAD')), null);
    assert.equal(imageTagAction({ found: false, output: 'no such manifest: ghcr.io/test/featforge:1.0.0' }), 'publish');
    assert.equal(imageTagAction({ found: true, output: '{}' }), 'preserve');
    assert.throws(() => imageTagAction({ found: false, output: 'denied' }), /Could not verify/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('next version follows the release rules', () => {
  for (const [last, messages, expected] of [
    ['1.12.0', ['fix: a', 'Merge pull request #19 from x'], '1.12.1'],
    ['1.12.0', ['feat: x', 'fix: y'], '1.13.0'],
    ['1.12.0', ['breaking: drop'], '2.0.0'],
    ['1.12.0', ['feat: x\n\nBREAKING CHANGE: y'], '2.0.0'],
    ['1.12.0', ['chore(deps): bump'], '1.12.1'],
    ['1.12.0', ['docs: x'], '1.12.0'],
    ['1.9.3', ['feat: x'], '1.10.0'],
  ]) assert.equal(nextVersion(last, messages), expected, JSON.stringify(messages));
});
