import { execFileSync, spawnSync } from 'node:child_process';
import { classifyReleaseLookup, resolvePriorRelease } from './gate.mjs';

const approvedSha = process.argv[2];
if (!approvedSha) throw new Error('Expected the approved source commit SHA');
const tags = execFileSync('git', ['tag', '--list', 'v*', '--sort=-version:refname'], { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean);
const candidates = tags.map(tag => {
  const releaseCommit = execFileSync('git', ['rev-list', '-n', '1', tag], { encoding: 'utf8' }).trim();
  let parent = '';
  try { parent = execFileSync('git', ['rev-parse', `${releaseCommit}^`], { encoding: 'utf8' }).trim(); } catch {}
  const message = execFileSync('git', ['show', '-s', '--format=%B', releaseCommit], { encoding: 'utf8' });
  const version = tag.replace(/^v/, '');
  if (parent !== approvedSha || message.trim() !== `chore: release ${version} [skip ci]`) {
    return { tag, version, parent, message, releaseExists: false };
  }
  const result = spawnSync('gh', ['release', 'view', tag], { encoding: 'utf8' });
  const releaseExists = classifyReleaseLookup({ status: result.status, stderr: result.stderr ?? result.error?.message ?? '' });
  return { tag, version, parent, message, releaseExists };
});
console.log(JSON.stringify(resolvePriorRelease(approvedSha, candidates)));
