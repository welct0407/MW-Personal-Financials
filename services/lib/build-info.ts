/** The release (Fnnn) and source commit this image was built for; anything malformed reads as dev/unknown. */
export function buildInfo(env: NodeJS.ProcessEnv = process.env): {release: string; commit: string} {
  const release = env.MW_RELEASE_NUMBER ?? '', commit = env.MW_SOURCE_COMMIT ?? '';
  return {release: /^F\d{3}$/.test(release) ? release : 'dev', commit: /^[0-9a-f]{7,40}$/.test(commit) ? commit : 'unknown'};
}
