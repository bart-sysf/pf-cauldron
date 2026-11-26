// Prints the version semantic-release will publish for the commits since the last release tag.
import { execFileSync } from 'node:child_process';
import { nextVersion } from './gate.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
let tag = '';
try { tag = git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD').trim(); } catch { /* no release yet */ }
if (!tag) {
  console.log('1.0.0');
} else {
  const messages = git('log', '--format=%B%x00', `${tag}..HEAD`).split('\0').map((message) => message.trim()).filter(Boolean);
  console.log(nextVersion(tag.replace(/^v/, ''), messages));
}
