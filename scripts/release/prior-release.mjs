import { execFileSync, spawnSync } from 'node:child_process';
import { classifyReleaseLookup, resolvePriorRelease } from './gate.mjs';

const approvedSha = process.argv[2];
if (!approvedSha) throw new Error('Expected the approved source commit SHA');
const tags = execFileSync('git', ['tag', '--points-at', approvedSha, '--list', 'v*', '--sort=-version:refname'], { encoding: 'utf8' })
  .trim().split('\n').filter(tag => /^v\d+\.\d+\.\d+$/.test(tag));
const candidates = tags.map(tag => {
  const result = spawnSync('gh', ['release', 'view', tag], { encoding: 'utf8' });
  const releaseExists = classifyReleaseLookup({ status: result.status, stderr: result.stderr ?? result.error?.message ?? '' });
  return { tag, version: tag.replace(/^v/, ''), commit: approvedSha, releaseExists };
});
console.log(JSON.stringify(resolvePriorRelease(approvedSha, candidates)));
