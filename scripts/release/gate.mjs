export function authorizeRelease({ event, ref, repository, expectedRepository, commit, pullRequests, lookupSucceeded = true, currentMain, existingRelease = false }) {
  if (event !== 'push' || ref !== 'refs/heads/main' || repository !== expectedRepository || !lookupSucceeded) return false;
  const mergedPR = pullRequests.some(pr => pr.base?.ref === 'main'
    && pr.base?.repo?.full_name === expectedRepository
    && pr.merged_at
    && pr.merge_commit_sha === commit);
  return mergedPR && (existingRelease || currentMain === commit);
}

export function releaseVersion({ published, version, existingTag }) {
  if (existingTag?.version) return { version: existingTag.version, retry: true };
  if (published === true && version) return { version, retry: false };
  return null;
}

export function resolvePriorRelease(approvedSha, candidates) {
  return candidates.find(candidate => candidate.parent === approvedSha
    && candidate.message?.trim() === `chore: release ${candidate.version} [skip ci]`
    && candidate.releaseExists) ?? null;
}

export function classifyReleaseLookup({ status, stderr = '' }) {
  if (status === 0) return true;
  if (/HTTP 404|release not found/i.test(stderr)) return false;
  throw new Error(`Could not verify GitHub release: ${stderr || 'unknown gh error'}`);
}

export function imageTagAction({ found, output }) {
  if (found) return 'preserve';
  if (/no such manifest|manifest unknown|name unknown|: not found(?:\s|$)/i.test(output)) return 'publish';
  throw new Error(`Could not verify whether the image tag exists: ${output}`);
}
