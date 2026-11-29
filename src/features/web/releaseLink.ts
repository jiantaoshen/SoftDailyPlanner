// Public build-time settings: never put a GitHub access token here.
// A stable asset filename enables direct downloads across release versions.
export function githubReleaseUrl(repository: string, assetName = ''): string | null {
  const slug = repository.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(slug) || /\/(?:\.|\.\.)$/.test(slug)) return null;
  const release = `https://github.com/${slug}/releases/latest`;
  const asset = assetName.trim();
  return /^[A-Za-z0-9][A-Za-z0-9_.-]*\.apk$/i.test(asset)
    ? `${release}/download/${asset}` : release;
}
export const apkReleaseUrl = githubReleaseUrl(
  process.env.EXPO_PUBLIC_GITHUB_REPOSITORY ?? '',
  process.env.EXPO_PUBLIC_GITHUB_APK_ASSET ?? '',
);
