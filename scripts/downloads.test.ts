// The downloads module (assets/js/downloads.ts): the asset rules the old site's
// usePlatformDownloads.ts and useLatestRelease.ts hooks applied, as pure functions.
import { describe, expect, test } from "bun:test";
import {
  CACHE_TTL,
  DOWNLOADS_CACHE_KEY,
  fallbackDownloads,
  fromGithubRelease,
  type GithubRelease,
  isPlatformDownloads,
  LATEST_RELEASE_PAGE,
  RELEASE_CACHE_KEY,
  readCachedDownloads,
  readCachedRelease,
  resolveDownloads,
  resolveRelease,
  type Storage,
  writeCachedDownloads,
  writeCachedRelease,
} from "../assets/js/downloads";

const URL_BASE =
  "https://github.com/sayedhfatimi/object0/releases/download/v1.5.0/";

/** object0 v1.5.0's assets, as the GitHub API lists them. */
const V150_ASSETS = [
  "latest.json",
  "object0_1.5.0_linux_x64_installer.deb",
  "object0_1.5.0_linux_x64_installer.deb.sig",
  "object0_1.5.0_linux_x64_installer.rpm",
  "object0_1.5.0_linux_x64_installer.rpm.sig",
  "object0_1.5.0_linux_x64_standalone",
  "object0_1.5.0_linux_x64_standalone.AppImage",
  "object0_1.5.0_linux_x64_standalone.AppImage.sig",
  "object0_1.5.0_macos_arm64_installer.dmg",
  "object0_1.5.0_macos_arm64_standalone",
  "object0_1.5.0_macos_x64_installer.dmg",
  "object0_1.5.0_macos_x64_standalone",
  "object0_1.5.0_windows_x64_installer.exe",
  "object0_1.5.0_windows_x64_installer.exe.sig",
  "object0_1.5.0_windows_x64_installer.msi",
  "object0_1.5.0_windows_x64_installer.msi.sig",
  "object0_1.5.0_windows_x64_standalone.exe",
];

const release = (names: string[]): GithubRelease => ({
  tag_name: "v1.5.0",
  html_url: "https://github.com/sayedhfatimi/object0/releases/tag/v1.5.0",
  assets: names.map((name) => ({
    name,
    browser_download_url: `${URL_BASE}${name}`,
  })),
});

const link = (label: string, name: string) => ({
  label,
  href: `${URL_BASE}${name}`,
});

describe("fromGithubRelease", () => {
  test("sorts object0 v1.5.0's assets into the three platforms, skipping signatures and latest.json", () => {
    expect(fromGithubRelease(release(V150_ASSETS))).toEqual({
      macOS: {
        installers: [
          link(
            "Apple Silicon (ARM64) (.dmg)",
            "object0_1.5.0_macos_arm64_installer.dmg",
          ),
          link(
            "Intel CPU (x64) (.dmg)",
            "object0_1.5.0_macos_x64_installer.dmg",
          ),
        ],
        standalone: [
          link("Apple Silicon (ARM64)", "object0_1.5.0_macos_arm64_standalone"),
          link("Intel CPU (x64)", "object0_1.5.0_macos_x64_standalone"),
        ],
      },
      Linux: {
        installers: [
          link(
            "64-bit Linux (x64) (.deb)",
            "object0_1.5.0_linux_x64_installer.deb",
          ),
          link(
            "64-bit Linux (x64) (.rpm)",
            "object0_1.5.0_linux_x64_installer.rpm",
          ),
        ],
        standalone: [
          link("64-bit Linux (x64)", "object0_1.5.0_linux_x64_standalone"),
          link(
            "64-bit Linux (x64) (.AppImage)",
            "object0_1.5.0_linux_x64_standalone.AppImage",
          ),
        ],
      },
      Windows: {
        installers: [
          link(
            "64-bit PC (x64) (.exe)",
            "object0_1.5.0_windows_x64_installer.exe",
          ),
          link(
            "64-bit PC (x64) (.msi)",
            "object0_1.5.0_windows_x64_installer.msi",
          ),
        ],
        standalone: [
          link(
            "64-bit PC (x64) (.exe)",
            "object0_1.5.0_windows_x64_standalone.exe",
          ),
        ],
      },
    });
  });

  test("a platform or kind with no asset falls back to the release page", () => {
    const got = fromGithubRelease(
      release(["object0_2.0.0_linux_x64_installer.deb"]),
    );
    const page = {
      label: "View release assets",
      href: "https://github.com/sayedhfatimi/object0/releases/tag/v1.5.0",
    };
    expect(got.Linux.installers).toEqual([
      link(
        "64-bit Linux (x64) (.deb)",
        "object0_2.0.0_linux_x64_installer.deb",
      ),
    ]);
    expect(got.Linux.standalone).toEqual([page]);
    expect(got.macOS).toEqual({ installers: [page], standalone: [page] });
    expect(got.Windows).toEqual({ installers: [page], standalone: [page] });
  });

  test("a release with no usable asset is all fallback links; without html_url, to releases/latest", () => {
    const page = (href: string) => ({ label: "View release assets", href });
    const onlySignatures = fromGithubRelease(
      release(["latest.json", "object0_1.5.0_linux_x64_installer.deb.sig"]),
    );
    expect(onlySignatures).toEqual(
      fallbackDownloads(
        "https://github.com/sayedhfatimi/object0/releases/tag/v1.5.0",
      ),
    );
    expect(onlySignatures.Windows.installers).toEqual([
      page("https://github.com/sayedhfatimi/object0/releases/tag/v1.5.0"),
    ]);
    expect(fromGithubRelease({})).toEqual(
      fallbackDownloads(LATEST_RELEASE_PAGE),
    );
    expect(fromGithubRelease({}).macOS.standalone).toEqual([
      page("https://github.com/sayedhfatimi/object0/releases/latest"),
    ]);
  });

  test("skips .sig, .json, .tar.gz and .zip files, and names it can't place", () => {
    const got = fromGithubRelease(
      release([
        "object0_1.5.0_macos_arm64_standalone.tar.gz",
        "object0_1.5.0_windows_x64_standalone.zip",
        "object0_1.5.0_linux_x64.json",
        "object0_1.5.0_linux_x64_installer.deb.sig",
        "README.txt",
        "checksums_installer.txt",
      ]),
    );
    expect(got).toEqual(
      fallbackDownloads(
        "https://github.com/sayedhfatimi/object0/releases/tag/v1.5.0",
      ),
    );
  });

  test("platform from substrings, macOS checked before Windows; kind from the extension when the name has no _installer/_standalone", () => {
    const got = fromGithubRelease(
      release([
        "object0-aarch64-apple-darwin", // a bare binary: standalone
        "object0.dmg", // macOS by extension, installer
        "object0_x86_64-pc-windows-msvc.exe", // a pc-windows .exe: standalone
        "object0-setup-win.exe", // any other .exe: installer
        "object0_amd64.AppImage", // AppImage: standalone
        "object0-x86_64-unknown-linux-gnu", // bare Linux binary
      ]),
    );
    expect(got.macOS.standalone).toEqual([
      link("Apple Silicon (ARM64)", "object0-aarch64-apple-darwin"),
    ]);
    expect(got.macOS.installers).toEqual([
      link("Compatible build (.dmg)", "object0.dmg"),
    ]);
    expect(got.Windows.standalone).toEqual([
      link("64-bit PC (x64) (.exe)", "object0_x86_64-pc-windows-msvc.exe"),
    ]);
    expect(got.Windows.installers).toEqual([
      link("Compatible build (.exe)", "object0-setup-win.exe"),
    ]);
    expect(got.Linux.standalone).toEqual([
      link("64-bit Linux (x64) (.AppImage)", "object0_amd64.AppImage"),
      link("64-bit Linux (x64)", "object0-x86_64-unknown-linux-gnu"),
    ]);
  });

  test("architecture labels: ARM64 off macOS is bare; the same link twice is listed once", () => {
    const got = fromGithubRelease(
      release([
        "object0_2.0.0_linux_arm64_installer.deb",
        "object0_2.0.0_windows_arm64_installer.msi",
        "object0_2.0.0_linux_arm64_installer.deb",
      ]),
    );
    expect(got.Linux.installers).toEqual([
      link("ARM64 (.deb)", "object0_2.0.0_linux_arm64_installer.deb"),
    ]);
    expect(got.Windows.installers).toEqual([
      link("ARM64 (.msi)", "object0_2.0.0_windows_arm64_installer.msi"),
    ]);
  });

  test("assets without a name or a download URL are skipped", () => {
    const got = fromGithubRelease({
      html_url: "https://example.invalid/r",
      assets: [
        { name: "object0_1.5.0_macos_x64_installer.dmg" },
        { browser_download_url: `${URL_BASE}x.dmg` },
        { name: "  ", browser_download_url: "  " },
      ],
    });
    expect(got).toEqual(fallbackDownloads("https://example.invalid/r"));
  });
});

/** An in-memory localStorage. */
function memory(initial: Record<string, string> = {}): Storage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe("the 15-minute caches", () => {
  const now = 1_000_000_000_000;
  const platforms = fromGithubRelease(release(V150_ASSETS));

  test("downloads: a fresh, well-formed entry is used; a stale, malformed or foreign one is not", () => {
    const fresh = memory();
    writeCachedDownloads(fresh, platforms, now);
    expect(JSON.parse(fresh.data[DOWNLOADS_CACHE_KEY] ?? "")).toEqual({
      platforms,
      timestamp: now,
    });
    expect(readCachedDownloads(fresh, now + CACHE_TTL - 1)).toEqual(platforms);
    expect(readCachedDownloads(fresh, now + CACHE_TTL)).toBeNull();
    expect(readCachedDownloads(memory(), now)).toBeNull();
    for (const raw of [
      "not json",
      "null",
      `{"timestamp":${now}}`,
      `{"platforms":${JSON.stringify(platforms)},"timestamp":"${now}"}`,
      `{"platforms":{"macOS":{"installers":[],"standalone":[]}},"timestamp":${now}}`,
      `{"platforms":{"macOS":{"installers":[{"label":1,"href":"x"}],"standalone":[]},"Linux":{"installers":[],"standalone":[]},"Windows":{"installers":[],"standalone":[]}},"timestamp":${now}}`,
    ])
      expect(
        readCachedDownloads(memory({ [DOWNLOADS_CACHE_KEY]: raw }), now),
      ).toBeNull();
  });

  test("the release badge: version and URL, fresh only", () => {
    const store = memory();
    writeCachedRelease(
      store,
      { version: "v1.5.0", url: "https://example.invalid/r" },
      now,
    );
    expect(JSON.parse(store.data[RELEASE_CACHE_KEY] ?? "")).toEqual({
      version: "v1.5.0",
      url: "https://example.invalid/r",
      timestamp: now,
    });
    expect(readCachedRelease(store, now + 60_000)).toEqual({
      version: "v1.5.0",
      url: "https://example.invalid/r",
    });
    expect(readCachedRelease(store, now + CACHE_TTL)).toBeNull();
    expect(
      readCachedRelease(memory({ [RELEASE_CACHE_KEY]: "{oops" }), now),
    ).toBeNull();
  });

  test("a storage that throws (private mode) reads as empty and ignores writes", () => {
    const broken: Storage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readCachedDownloads(broken, now)).toBeNull();
    expect(readCachedRelease(broken, now)).toBeNull();
    expect(() => writeCachedDownloads(broken, platforms, now)).not.toThrow();
    expect(() =>
      writeCachedRelease(broken, { version: "v1", url: "u" }, now),
    ).not.toThrow();
  });

  test("isPlatformDownloads accepts the fallback and a parsed release", () => {
    expect(isPlatformDownloads(fallbackDownloads())).toBe(true);
    expect(isPlatformDownloads(platforms)).toBe(true);
    expect(isPlatformDownloads([])).toBe(false);
  });
});

describe("resolving against the API", () => {
  const now = 1_000_000_000_000;

  test("downloads: the cache when fresh, else the API (cached), else the fallback (also cached)", async () => {
    let calls = 0;
    const answer = release(V150_ASSETS);
    const ok = async () => {
      calls++;
      return answer;
    };
    const store = memory();
    const first = await resolveDownloads(store, ok, now);
    expect(first).toEqual(fromGithubRelease(answer));
    expect(calls).toBe(1);
    expect(await resolveDownloads(store, ok, now + 1000)).toEqual(first);
    expect(calls).toBe(1); // served from the cache

    const down = memory();
    const failed = await resolveDownloads(down, async () => null, now);
    expect(failed).toEqual(fallbackDownloads());
    expect(readCachedDownloads(down, now)).toEqual(fallbackDownloads());
  });

  test("the badge: the API's tag_name and html_url, cached; nothing when the API fails or has no tag", async () => {
    const store = memory();
    const got = await resolveRelease(
      store,
      async () => ({
        tag_name: "v2.0.0",
        html_url: "https://example.invalid/v2",
      }),
      now,
    );
    expect(got).toEqual({
      version: "v2.0.0",
      url: "https://example.invalid/v2",
    });
    expect(readCachedRelease(store, now)).toEqual(got);

    const empty = memory();
    expect(await resolveRelease(empty, async () => null, now)).toBeNull();
    expect(await resolveRelease(empty, async () => ({}), now)).toBeNull();
    expect(empty.data).toEqual({}); // a failure isn't cached: the badge just doesn't show
  });
});

describe("only https links reach the page", () => {
  const now = 1_000_000_000_000;

  test("an asset or release page that isn't https is dropped or replaced", () => {
    const got = fromGithubRelease({
      html_url: "javascript:alert(1)",
      assets: [
        {
          name: "object0_2.0.0_linux_x64_installer.deb",
          browser_download_url: "javascript:alert(1)",
        },
        {
          name: "object0_2.0.0_linux_x64_installer.rpm",
          browser_download_url: "http://example.invalid/x.rpm",
        },
      ],
    });
    expect(got).toEqual(fallbackDownloads(LATEST_RELEASE_PAGE));
  });

  test("a cached link or badge URL that isn't https is ignored", () => {
    const bad = { label: "x", href: "javascript:alert(1)" };
    const platforms = fallbackDownloads();
    platforms.Linux.installers = [bad];
    const store = memory({
      [DOWNLOADS_CACHE_KEY]: JSON.stringify({ platforms, timestamp: now }),
      [RELEASE_CACHE_KEY]: JSON.stringify({
        version: "v2.0.0",
        url: "javascript:alert(1)",
        timestamp: now,
      }),
    });
    expect(readCachedDownloads(store, now)).toBeNull();
    expect(readCachedRelease(store, now)).toBeNull();
  });

  test("a badge whose html_url isn't https links the latest release page", async () => {
    const got = await resolveRelease(
      memory(),
      async () => ({ tag_name: "v2.0.0", html_url: "javascript:alert(1)" }),
      now,
    );
    expect(got).toEqual({ version: "v2.0.0", url: LATEST_RELEASE_PAGE });
    const missing = await resolveRelease(
      memory(),
      async () => ({ tag_name: "v2.0.0" }),
      now,
    );
    expect(missing).toEqual({ version: "v2.0.0", url: LATEST_RELEASE_PAGE });
  });
});
