import packageJson from '../../package.json' with {type: 'json'};

/** Rejects anything but digits.digits.digits, so a malformed version fails the build and the API start. */
export function parseVersion(value: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error('The package.json version must look like 1.0.0');
  return value;
}
/** The app version. package.json is its only source, for the web app and the API. */
export const appVersion = parseVersion(packageJson.version);

/** The app version and the source commit this image was built for; a malformed commit reads as unknown. */
export function buildInfo(env: NodeJS.ProcessEnv = process.env): {version: string; commit: string} {
  const commit = env.MW_SOURCE_COMMIT ?? '';
  return {version: appVersion, commit: /^[0-9a-f]{7,40}$/.test(commit) ? commit : 'unknown'};
}
