// What the homepage's Downloads cards and the navbar's version badge show, from the GitHub
// "latest release" API. Pure functions (no DOM, no globals): site.ts wires them to the page, and
// scripts/downloads.test.ts tests them. The rules are the old React site's (usePlatformDownloads.ts
// and useLatestRelease.ts), unchanged: object0's release assets are named
// object0_<version>_<linux|macos|windows>_<x64|arm64>_<installer|standalone>[.ext], with bare
// standalone binaries on macOS and Linux.

export type PlatformName = "macOS" | "Linux" | "Windows";

export interface DownloadLink {
  label: string;
  href: string;
}

export interface PlatformDownloadGroup {
  installers: DownloadLink[];
  standalone: DownloadLink[];
}

export type PlatformDownloads = Record<PlatformName, PlatformDownloadGroup>;

export interface GithubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export interface GithubRelease {
  tag_name?: string;
  html_url?: string;
  assets?: GithubReleaseAsset[];
}

export interface LatestRelease {
  version: string;
  url: string;
}

/** The part of localStorage these functions use. */
export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Fetches the latest release document, or null when it can't. */
export type FetchRelease = () => Promise<GithubRelease | null>;

export const PLATFORMS: readonly PlatformName[] = ["macOS", "Linux", "Windows"];
export const DOWNLOADS_CACHE_KEY = "object0-platform-downloads";
export const RELEASE_CACHE_KEY = "object0-latest-release";
export const CACHE_TTL = 1000 * 60 * 15; // 15 minutes
export const LATEST_RELEASE_API =
  "https://api.github.com/repos/sayedhfatimi/object0/releases/latest";
export const LATEST_RELEASE_PAGE =
  "https://github.com/sayedhfatimi/object0/releases/latest";
const FALLBACK_LABEL = "View release assets";

/**
 * Whether a URL from the API or the cache may go in an href: https only. React, which the old
 * site rendered with, refused javascript: URLs; plain DOM code has to refuse them itself.
 */
export function isSafeUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://");
}

const KNOWN_ARTIFACT_EXTENSIONS = [
  ".appimage",
  ".dmg",
  ".msi",
  ".exe",
  ".deb",
  ".rpm",
] as const;

/** Every card shows one "View release assets" link to `releaseUrl`. */
export function fallbackDownloads(
  releaseUrl: string = LATEST_RELEASE_PAGE,
): PlatformDownloads {
  const group = (): PlatformDownloadGroup => ({
    installers: [{ label: FALLBACK_LABEL, href: releaseUrl }],
    standalone: [{ label: FALLBACK_LABEL, href: releaseUrl }],
  });
  return { macOS: group(), Linux: group(), Windows: group() };
}

function isDownloadLink(value: unknown): value is DownloadLink {
  if (!value || typeof value !== "object") return false;
  const candidate = value as DownloadLink;
  return typeof candidate.label === "string" && isSafeUrl(candidate.href);
}

export function isPlatformDownloads(
  value: unknown,
): value is PlatformDownloads {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PlatformDownloads>;
  return PLATFORMS.every((key) => {
    const group = candidate[key];
    return (
      !!group &&
      Array.isArray(group.installers) &&
      group.installers.every(isDownloadLink) &&
      Array.isArray(group.standalone) &&
      group.standalone.every(isDownloadLink)
    );
  });
}

/** The platform a file name points at; macOS is checked first ("darwin" holds "win"). */
function inferPlatform(hint: string): PlatformName | null {
  const normalized = hint.toLowerCase();
  if (
    normalized.includes("apple-darwin") ||
    normalized.includes("darwin") ||
    normalized.includes("mac") ||
    normalized.endsWith(".dmg")
  )
    return "macOS";
  if (
    normalized.includes("pc-windows") ||
    normalized.includes("windows-msvc") ||
    normalized.includes("windows") ||
    normalized.includes("win") ||
    normalized.endsWith(".msi") ||
    normalized.endsWith(".exe")
  )
    return "Windows";
  if (
    normalized.includes("unknown-linux") ||
    normalized.includes("linux-gnu") ||
    normalized.includes("linux") ||
    normalized.includes(".appimage") ||
    normalized.endsWith(".deb") ||
    normalized.endsWith(".rpm")
  )
    return "Linux";
  return null;
}

function inferArch(hint: string): "ARM64" | "x64" | null {
  const normalized = hint.toLowerCase();
  if (normalized.includes("aarch64") || normalized.includes("arm64"))
    return "ARM64";
  if (
    normalized.includes("x86_64") ||
    normalized.includes("x64") ||
    normalized.includes("amd64")
  )
    return "x64";
  return null;
}

function detectExtension(fileName: string): string {
  const normalized = fileName.toLowerCase();
  const matched = KNOWN_ARTIFACT_EXTENSIONS.find((ext) =>
    normalized.endsWith(ext),
  );
  if (!matched) return "";
  return matched === ".appimage" ? ".AppImage" : matched;
}

function inferKind(fileName: string): "installer" | "standalone" | null {
  const normalized = fileName.toLowerCase();
  if (
    normalized.endsWith(".sig") ||
    normalized.endsWith(".json") ||
    normalized.endsWith(".tar.gz") ||
    normalized.endsWith(".zip")
  )
    return null;
  if (normalized.includes("_standalone")) return "standalone";
  if (normalized.includes("_installer")) return "installer";
  if (
    normalized.endsWith(".dmg") ||
    normalized.endsWith(".deb") ||
    normalized.endsWith(".rpm") ||
    normalized.endsWith(".msi")
  )
    return "installer";
  if (normalized.endsWith(".appimage")) return "standalone";
  if (normalized.endsWith(".exe")) {
    if (
      normalized.includes("pc-windows") ||
      normalized.includes("windows-msvc")
    )
      return "standalone";
    return "installer";
  }
  if (
    normalized.includes("apple-darwin") ||
    normalized.includes("darwin") ||
    normalized.includes("unknown-linux") ||
    normalized.includes("linux-gnu") ||
    normalized.includes("linux") ||
    normalized.includes("pc-windows") ||
    normalized.includes("windows") ||
    normalized.includes("windows-msvc")
  )
    return "standalone";
  return null;
}

function architectureLabel(
  platform: PlatformName,
  arch: "ARM64" | "x64" | null,
): string {
  if (platform === "macOS") {
    if (arch === "ARM64") return "Apple Silicon (ARM64)";
    if (arch === "x64") return "Intel CPU (x64)";
  }
  if (platform === "Windows" && arch === "x64") return "64-bit PC (x64)";
  if (platform === "Linux" && arch === "x64") return "64-bit Linux (x64)";
  if (arch === "ARM64") return "ARM64";
  if (arch === "x64") return "x64";
  return "Compatible build";
}

function labelFromArtifact(platform: PlatformName, fileName: string): string {
  const ext = detectExtension(fileName);
  const friendlyArch = architectureLabel(platform, inferArch(fileName));
  return ext ? `${friendlyArch} (${ext})` : friendlyArch;
}

/** The download links of a release document; an empty platform or kind gets the fallback link. */
export function fromGithubRelease(data: GithubRelease): PlatformDownloads {
  const page = String(data.html_url || "").trim();
  const releaseUrl = isSafeUrl(page) ? page : LATEST_RELEASE_PAGE;
  const map: PlatformDownloads = {
    macOS: { installers: [], standalone: [] },
    Linux: { installers: [], standalone: [] },
    Windows: { installers: [], standalone: [] },
  };
  let added = 0;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  for (const asset of assets) {
    const name = String(asset?.name || "").trim();
    const href = String(asset?.browser_download_url || "").trim();
    if (!name || !isSafeUrl(href)) continue;
    const kind = inferKind(name);
    if (!kind) continue;
    if (!detectExtension(name) && kind !== "standalone") continue;
    const platform = inferPlatform(name);
    if (!platform) continue;
    const bucket =
      kind === "installer"
        ? map[platform].installers
        : map[platform].standalone;
    if (!bucket.some((existing) => existing.href === href))
      bucket.push({ label: labelFromArtifact(platform, name), href });
    added += 1;
  }
  if (added === 0) return fallbackDownloads(releaseUrl);
  const fallback = fallbackDownloads(releaseUrl);
  for (const platform of PLATFORMS) {
    if (!map[platform].installers.length)
      map[platform].installers = fallback[platform].installers;
    if (!map[platform].standalone.length)
      map[platform].standalone = fallback[platform].standalone;
  }
  return map;
}

/** A JSON entry younger than CACHE_TTL, or null (missing, stale, malformed, storage refused). */
function readFresh(
  storage: Storage,
  key: string,
  now: number,
): Record<string, unknown> | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const entry = parsed as Record<string, unknown>;
    if (typeof entry.timestamp !== "number") return null;
    if (now - entry.timestamp >= CACHE_TTL) return null;
    return entry;
  } catch {
    return null;
  }
}

function write(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or refused (private mode): the next visit fetches again
  }
}

export function readCachedDownloads(
  storage: Storage,
  now: number,
): PlatformDownloads | null {
  const entry = readFresh(storage, DOWNLOADS_CACHE_KEY, now);
  return entry && isPlatformDownloads(entry.platforms) ? entry.platforms : null;
}

export function writeCachedDownloads(
  storage: Storage,
  platforms: PlatformDownloads,
  now: number,
): void {
  write(storage, DOWNLOADS_CACHE_KEY, { platforms, timestamp: now });
}

export function readCachedRelease(
  storage: Storage,
  now: number,
): LatestRelease | null {
  const entry = readFresh(storage, RELEASE_CACHE_KEY, now);
  if (!entry) return null;
  const { version, url } = entry;
  return typeof version === "string" && version && isSafeUrl(url)
    ? { version, url }
    : null;
}

export function writeCachedRelease(
  storage: Storage,
  release: LatestRelease,
  now: number,
): void {
  write(storage, RELEASE_CACHE_KEY, { ...release, timestamp: now });
}

/**
 * The Downloads cards' links: the cache when fresh; else the API's answer; else the fallback.
 * Either result is cached for CACHE_TTL, as the old site did.
 */
export async function resolveDownloads(
  storage: Storage,
  fetchRelease: FetchRelease,
  now: number,
): Promise<PlatformDownloads> {
  const cached = readCachedDownloads(storage, now);
  if (cached) return cached;
  const release = await fetchRelease();
  const platforms = release ? fromGithubRelease(release) : fallbackDownloads();
  writeCachedDownloads(storage, platforms, now);
  return platforms;
}

/**
 * The navbar badge: the cache when fresh; else the API's tag and release page (cached). Null
 * when neither is there: the badge stays hidden, and a failure isn't cached.
 */
export async function resolveRelease(
  storage: Storage,
  fetchRelease: FetchRelease,
  now: number,
): Promise<LatestRelease | null> {
  const cached = readCachedRelease(storage, now);
  if (cached) return cached;
  const release = await fetchRelease();
  if (!release?.tag_name) return null;
  const latest = {
    version: release.tag_name,
    url: isSafeUrl(release.html_url) ? release.html_url : LATEST_RELEASE_PAGE,
  };
  writeCachedRelease(storage, latest, now);
  return latest;
}
