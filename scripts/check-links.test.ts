import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

// Fixture builds and resolve-version runs spawn git, curl and Hugo: on a loaded machine they can
// take longer than bun's default 5 seconds (bunfig.toml's [test] timeout isn't read by bun 1.4).
setDefaultTimeout(30_000);

const root = join(import.meta.dir, "..");
const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "o0-site-test-"));
  temps.push(dir);
  return dir;
}

/** Writes `files` (path → contents) under a fresh temp dir and returns the dir. */
function fixture(files: Record<string, string>): string {
  const dir = tempDir();
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), contents);
  }
  return dir;
}

function checkLinks(dir: string) {
  const run = Bun.spawnSync(["bun", "scripts/check-links.ts", dir], {
    cwd: root,
  });
  return {
    code: run.exitCode,
    out: run.stdout.toString() + run.stderr.toString(),
  };
}

const page = (body: string) =>
  `<!doctype html><html><body>${body}</body></html>`;

describe("check-links", () => {
  test("reports a missing page", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/guides/">ok</a><a href="/nope/">missing</a><img src="/img/gone.png">`,
      ),
      "guides/index.html": page("guides"),
    });
    const { code, out } = checkLinks(dir);
    expect(code).not.toBe(0);
    expect(out).toContain("/nope/");
    expect(out).toContain("/img/gone.png");
    expect(out).not.toContain(`"/guides/"`);
  });

  test("reports a missing fragment", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/a/#here">ok</a><a href="/a/#gone">missing</a><a href="#top">self</a>`,
      ),
      "a/index.html": page(`<h2 id="here">Here</h2>`),
    });
    const { code, out } = checkLinks(dir);
    expect(code).not.toBe(0);
    expect(out).toContain("/a/#gone");
    expect(out).toContain("#top");
    expect(out).not.toContain("/a/#here");
  });

  test("accepts trailing-slash folders", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/a/">slash</a><a href="/a">bare</a><a href="a/b/">relative</a>`,
      ),
      "a/index.html": page(`<a href="../">up</a><a href="b/#x">down</a>`),
      "a/b/index.html": page(`<p id="x">x</p>`),
    });
    const { code, out } = checkLinks(dir);
    expect(out).toStartWith("ok:");
    expect(code).toBe(0);
  });

  test("ignores external links", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="https://example.com/nope/">a</a><a href="http://example.com">b</a>` +
          `<a href="mailto:x@example.com">c</a><script src="//cdn.example.com/x.js"></script>`,
      ),
    });
    const { code, out } = checkLinks(dir);
    expect(out).toStartWith("ok:");
    expect(code).toBe(0);
  });
});

const SITE_FILES = [
  "hugo.toml",
  "nav.json",
  "layouts",
  "scripts",
  "themes",
  "home",
  "assets",
  "static",
];

/**
 * The nav.json the fixture builds use, so they don't follow the real one (Part C's page list):
 * every docs page the fixture repos below hold.
 */
const TEST_NAV = `${JSON.stringify(
  {
    "getting-started/README.md": { title: "Get started", weight: 10 },
    "getting-started/install.md": { title: "Buckets", weight: 20 },
    "getting-started/first-run.md": { title: "First run", weight: 30 },
    "sync.md": { title: "Housekeeping", weight: 120 },
    "sharing.md": { title: "Sharing", weight: 130 },
    "providers/README.md": { title: "Providers", weight: 200 },
  },
  null,
  2,
)}\n`;

/**
 * Runs scripts/build.sh in a temp copy of the site, so the repo's own src/, content/, public/,
 * static/brand/ and data/ are never touched. `files` (path → contents) are written into the copy
 * before the build, over the site's own; nav.json is TEST_NAV unless `files` has one. Returns the
 * copy's dir with the build's output.
 */
function build(
  env: Record<string, string>,
  overrides: Record<string, string> = {},
) {
  const files = { "nav.json": TEST_NAV, ...overrides };
  const site = tempDir();
  for (const name of SITE_FILES) {
    if (existsSync(join(root, name))) {
      cpSync(join(root, name), join(site, name), { recursive: true });
    }
  }
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    writeFileSync(join(site, path), contents);
  }
  const pinned = join(root, ".bin/hugo");
  const run = Bun.spawnSync([join(site, "scripts/build.sh")], {
    cwd: site,
    env: {
      ...process.env,
      ...(existsSync(pinned) ? { HUGO: pinned } : {}),
      // no analytics from the caller's shell: a test that wants them passes them
      HUGO_ANALYTICS: "",
      HUGO_CF_BEACON_TOKEN: "",
      ...env,
    },
  });
  return {
    code: run.exitCode,
    out: run.stdout.toString() + run.stderr.toString(),
    site,
  };
}

describe("build", () => {
  test(
    "renders a docs tree: links that leave docs/ point at GitHub at the ref, the rest stay on the site",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md": [
          "# Grants",
          "",
          "A grant lends a role for a while.",
          "",
          "## Time limits",
          "",
          "Every grant ends.",
          "",
        ].join("\n"),
        "docs/getting-started/README.md":
          "# Get started\n\nInstall, then check.\n",
        "docs/getting-started/install.md": [
          "# Buckets",
          "",
          "The code is [`x.ts`](../../src-tauri/src/x.ts). Install as in [the README](../../README.md#install); see [the licence](../../LICENSE), [time limits](../sync.md#time-limits), [the section](README.md).",
          "",
        ].join("\n"),
        "CHANGELOG.md": [
          "# Changelog",
          "",
          "<!-- entries before 2.0.0 were written later -->",
          "## 2.0.0 — 2026-12-17",
          "",
          "### Added",
          "",
          "- Docs at object0.dev: [sync](docs/sync.md#time-limits), [get started](docs/getting-started/README.md); see [the README](README.md).",
          "",
          "## 1.5.0 — 2026-11-01",
          "",
          "### Fixed",
          "",
          "- A fix.",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({
        O0_REF: "main",
        O0_REPO: repo,
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");

      // the docs pages' links resolve, fragments included, and so does the navbar's /#downloads
      // (the real homepage links pages this fixture doesn't have: "the real homepage" test)
      const docsOnly = build(
        { O0_REF: "main", O0_REPO: repo },
        {
          "home/_index.md":
            '---\ntitle: "object0"\nlayout: hextra-home\n---\n\n<section id="downloads">Home.</section>\n',
        },
      );
      expect(docsOnly.code).toBe(0);
      const docsLinks = checkLinks(join(docsOnly.site, "public"));
      expect(docsLinks.out).toStartWith("ok:");
      expect(docsLinks.code).toBe(0);

      // the footer: the release these docs are for, and the commits they were built from
      const footer = `<a href="https://github.com/sayedhfatimi/object0/tree/main" target="_blank" rel="noreferrer">Docs for v9.9.9</a>`;
      const home = pub("index.html");
      expect(home).toContain(
        `<meta property="og:image" content="https://object0.dev/brand/object0-og-dark.png">`,
      );
      expect(home).toContain(footer);
      expect(home).toContain("site <code>unknown</code>"); // a temp copy isn't a checkout
      expect(home).toContain(
        `<a href="https://github.com/sayedhfatimi/object0/issues" target="_blank" rel="noreferrer">Issues</a>`,
      );
      expect(home).toMatch(/© \d{4} Sayed Hamid Fatimi/);
      expect(home).toContain(
        `<p class="o0-footer-valeon">A Valeon project</p>`,
      );

      // the homepage: the old landing's sections, the Downloads cards with their no-JavaScript
      // links, the AUR card, and the script that fills the cards and the navbar badge
      for (const id of ["providers", "features", "security", "downloads"])
        expect(home).toContain(`<section id="${id}" class="o0-section">`);
      for (const platform of ["macOS", "Linux", "Windows"])
        expect(home).toContain(
          `<div class="o0-platform" data-platform="${platform}">`,
        );
      // installers filled, standalone builds outlined, as the old site drew them
      expect(
        home.match(
          /<a class="o0-dl" href="https:\/\/github.com\/sayedhfatimi\/object0\/releases\/latest"[^>]*>View release assets<\/a>/g,
        ),
      ).toHaveLength(3);
      expect(
        home.match(
          /<a class="o0-dl o0-dl-outline" href="https:\/\/github.com\/sayedhfatimi\/object0\/releases\/latest"[^>]*>View release assets<\/a>/g,
        ),
      ).toHaveLength(3);
      expect(home).toContain("yay -S object0-bin");
      expect(home).toContain(
        `href="https://aur.archlinux.org/packages/object0-bin"`,
      );
      expect(home).toContain(
        `<a id="o0-version" class="o0-version" href="https://github.com/sayedhfatimi/object0/releases/latest" target="_blank" rel="noopener noreferrer" hidden></a>`,
      );
      const script = home.match(
        /<script defer src="(\/js\/site\.[0-9a-f]+\.js)" integrity="sha256-[^"]+"><\/script>/,
      );
      expect(script).not.toBeNull();
      const bundle = pub(script?.[1] ?? "missing");
      expect(bundle).toContain(
        "api.github.com/repos/sayedhfatimi/object0/releases/latest",
      );
      expect(bundle).toContain("object0-platform-downloads");
      // no analytics without HUGO_ANALYTICS=true and HUGO_CF_BEACON_TOKEN
      expect(home).not.toContain("rybbit");
      expect(home).not.toContain("cloudflareinsights");

      const check = pub("getting-started/install/index.html");
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/src-tauri/src/x.ts"`,
      );
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/README.md#install"`,
      );
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/LICENSE"`,
      );
      expect(check).toContain(`href="/sync/#time-limits"`);
      expect(check).toContain(`href="/getting-started/"`);
      expect(check).toContain("<title>Buckets – object0</title>");
      expect(check).toContain(
        `<meta property="og:image" content="https://object0.dev/brand/object0-og-dark.png">`,
      );
      expect(check).toContain(footer);
      expect(check).toContain(
        "https://github.com/sayedhfatimi/object0/edit/main/docs/getting-started/install.md",
      );

      expect(pub("getting-started/index.html")).toContain(
        "https://github.com/sayedhfatimi/object0/edit/main/docs/getting-started/README.md",
      );
      expect(pub("sync/index.html")).toContain(
        "https://github.com/sayedhfatimi/object0/edit/main/docs/sync.md",
      );

      // the changelog: CHANGELOG.md at the ref, titled by its first heading, with its links
      // resolved from the repo root (docs/ → the page, anything else → GitHub at the ref), its
      // comment lines dropped, its edit link on CHANGELOG.md and its own description
      const changelog = pub("changelog/index.html");
      expect(changelog).toContain("<title>Changelog – object0</title>");
      expect(changelog).toContain(`id="200--2026-12-17"`);
      expect(changelog).toContain(`href="/sync/#time-limits"`);
      expect(changelog).toContain(`href="/getting-started/"`);
      expect(changelog).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/README.md"`,
      );
      expect(changelog).not.toContain("written later");
      expect(changelog).toContain(
        "https://github.com/sayedhfatimi/object0/edit/main/CHANGELOG.md",
      );
      expect(changelog).toContain(
        `<meta name="description" content="Every object0 release and what changed." />`,
      );
      // the navbar links it in place of GitHub Releases; the footer keeps a Releases link
      const releases = `href="https://github.com/sayedhfatimi/object0/releases"`;
      for (const html of [home, changelog]) {
        const [top = "", bottom = ""] = html.split("<footer");
        // the navbar's link (desktop: md:inline-flex), not the sidebar's section entry
        expect(top).toMatch(
          /<a\s+title=""\s+href="\/changelog\/"[^>]*hx:md:inline-flex[^>]*>\s*<span[^>]*>Changelog<\/span>/,
        );
        expect(top).not.toContain(releases);
        expect(bottom).toContain(releases);
      }

      // the brand files are the site's own (static/), rendered from valeon-figures
      // and copied byte for byte, not the ref's
      for (const file of [
        "brand/object0-compact.svg",
        "brand/object0-compact.on-dark.svg",
        "brand/object0.svg",
        "brand/object0.on-dark.svg",
        "brand/object0-og-dark.png",
        "brand/icon.svg",
        "brand/apple-icon.png",
        "brand/icon-192.png",
        "favicon.ico",
      ])
        expect([file, existsSync(join(site, "public", file))]).toEqual([
          file,
          true,
        ]);
      // the navbar: the compact lockup, a variant per mode, no title text beside it
      expect(home).toContain(
        `<img class="hx:mr-2 hx:block hx:dark:hidden" src="/brand/object0-compact.svg" alt="object0" height="32" width="101" />`,
      );
      expect(home).toContain(
        `<img class="hx:mr-2 hx:hidden hx:dark:block" src="/brand/object0-compact.on-dark.svg" alt="object0" height="32" width="101" />`,
      );
      expect(home).not.toContain(
        `<span class="hx:mr-2 hx:font-extrabold hx:inline hx:select-none">object0</span>`,
      );
      // the hero: the full lockup (with "A Valeon project"), a variant per mode, as the page's h1
      expect(home).toMatch(
        /<h1 class="o0-hero-lockup">\s*<img class="hx:block hx:dark:hidden" src="\/brand\/object0\.svg" alt="object0, a Valeon project"[^>]*>\s*<img class="hx:hidden hx:dark:block" src="\/brand\/object0\.on-dark\.svg" alt="object0, a Valeon project"[^>]*>\s*<\/h1>/,
      );
      expect(home.match(/<h1[\s>]/g)).toHaveLength(1);
      // favicons: the rendered .ico, SVG, 192 px PNG and apple icon, linked as they are
      for (const link of [
        `<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />`,
        `<link rel="icon" href="/brand/icon.svg" type="image/svg+xml" />`,
        `<link rel="icon" href="/brand/icon-192.png" type="image/png" sizes="192x192" />`,
        `<link rel="apple-touch-icon" href="/brand/apple-icon.png" sizes="180x180" />`,
      ])
        expect(home).toContain(link);
      // nothing resized by Hugo
      expect(home).not.toMatch(/\/brand\/[^"]*_hu_/);
      expect(home).toContain(
        `<meta property="og:image:width" content="1200" />`,
      );
      expect(home).toContain(
        `<meta property="og:image:height" content="630" />`,
      );
      // the old site's /logo.png serves the new icon (its hash: brand.test.ts)
      expect(readFileSync(join(site, "public/logo.png"))).toEqual(
        readFileSync(join(root, "static/logo.png")),
      );

      const data = JSON.parse(
        readFileSync(join(site, "data/build.json"), "utf8"),
      );
      expect(data).toMatchObject({
        ref: "main",
        version: "9.9.9",
        siteCommit: "unknown",
      });
      expect(data.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(data.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      // what deploy.yml compares with the live site, and the Workers headers file
      expect(pub("version.txt")).toBe("9.9.9\n");
      const headers = pub("_headers");
      expect(headers).toContain(
        "/*.md\n  Content-Type: text/plain; charset=utf-8\n",
      );
      expect(headers).toContain(
        "/llms*.txt\n  Content-Type: text/plain; charset=utf-8\n",
      );
      expect(headers).not.toContain("X-Robots-Tag");
    },
    { timeout: 60_000 },
  );

  test(
    "a docs page missing from nav.json fails the build",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md": "# Grants\n",
        "docs/not-in-nav.md": "# Not in nav\n",
      });
      const { code, out } = build({ O0_REF: "main", O0_REPO: repo });
      expect(code).not.toBe(0);
      expect(out).toContain("docs/not-in-nav.md");
    },
    { timeout: 60_000 },
  );

  test(
    "a ref without docs pages (no docs/, or only docs/README.md) fails the build",
    () => {
      for (const files of [
        { "README.md": "# object0\n" },
        { "docs/README.md": "# Docs\n" },
      ]) {
        const { code, out } = build({
          O0_REF: "main",
          O0_REPO: fixtureRepo(files),
        });
        expect(code).not.toBe(0);
        expect(out).toContain("no docs pages");
      }
    },
    { timeout: 60_000 },
  );

  test(
    "a ref without CHANGELOG.md fails the build, by name",
    () => {
      const { code, out, site } = build({
        O0_REF: "main",
        O0_REPO: fixtureRepo({
          "docs/sync.md": "# Grants\n",
          "CHANGELOG.md": null,
        }),
      });
      expect(code).not.toBe(0);
      expect(out).toContain("object0 main has no CHANGELOG.md");
      expect(existsSync(join(site, "public/index.html"))).toBe(false);
    },
    { timeout: 60_000 },
  );

  test(
    "the changelog page is titled by CHANGELOG.md's first heading, else 'Changelog'",
    () => {
      for (const [contents, title] of [
        [
          "Intro line\n\n# Release history\n\n## 2.0.0\n\n# Later\n",
          "Release history",
        ],
        ["## 2.0.0 — 2026-12-17\n\n- A change.\n", "Changelog"],
      ] as const) {
        const { code, out, site } = build({
          O0_REF: "main",
          O0_REPO: fixtureRepo({
            "docs/sync.md": "# Grants\n",
            "CHANGELOG.md": contents,
          }),
        });
        expect(out).not.toContain("ERROR");
        expect(code).toBe(0);
        const html = readFileSync(
          join(site, "public/changelog/index.html"),
          "utf8",
        );
        expect(html).toContain(`<title>${title} – object0</title>`);
      }
    },
    { timeout: 60_000 },
  );

  test(
    "HTML comment lines in the docs stay out of the site, except inside code blocks",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md": [
          "# Grants",
          "",
          "<!-- sample: condensed -->",
          "```ts",
          "const x = 1;",
          "```",
          "",
          "```html",
          "<!-- kept: inside a code block -->",
          "```",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ O0_REF: "main", O0_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const grants = readFileSync(join(site, "public/sync/index.html"), "utf8");
      expect(grants).not.toContain("sample: condensed");
      expect(grants).toContain("kept: inside a code block");
    },
    { timeout: 60_000 },
  );
});

describe("descriptions", () => {
  test(
    "each page's description is its first paragraph's opening sentences as plain text, never its heading or a table",
    () => {
      const long = `${"A sentence that goes on and on ".repeat(10)}until it ends.`;
      const repo = fixtureRepo({
        "docs/sync.md": [
          "# Grants",
          "",
          "This page covers [grants](reference/grants.md#grant) and `openGrant`. It is **short**.",
          "",
          "A second paragraph, never in the description.",
          "",
        ].join("\n"),
        "docs/providers/README.md": [
          "# Capabilities",
          "",
          "This page compares what the three adapters support.",
          "",
          "| | Clerk | WorkOS |",
          "| --- | --- | --- |",
          "| Organizations | yes | yes |",
          "",
        ].join("\n"),
        "docs/getting-started/first-run.md": [
          "# Clerk set-up",
          "",
          "<!-- sample: condensed -->",
          "1. **Identity.** A list item.",
          "",
          "```ts",
          "const notProse = 1;",
          "```",
          "",
          "After the list, the prose.",
          "",
        ].join("\n"),
        "docs/sharing.md": `# Staff reach\n\n${long}\n`,
      });
      const { code, out, site } = build({ O0_REF: "main", O0_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const description = (path: string) =>
        readFileSync(join(site, "public", path, "index.html"), "utf8").match(
          /<meta name="description" content="([^"]*)"/,
        )?.[1];

      expect(description("sync")).toBe(
        "This page covers grants and openGrant. It is short.",
      );
      expect(description("sync")).not.toStartWith("Grants This");
      expect(description("providers")).toBe(
        "This page compares what the three adapters support.",
      );
      expect(description("getting-started/first-run")).toBe(
        "After the list, the prose.",
      );
      const cut = description("sharing") ?? "";
      expect(cut).toEndWith("…");
      expect(cut.length).toBeLessThanOrEqual(200);
    },
    { timeout: 60_000 },
  );
});

describe("the real homepage", () => {
  test(
    "every page it links is built from a ref holding the pages nav.json lists (its #fragments are written into the fixture, so only a real ref's build checks those)",
    () => {
      // one page per nav.json entry, with a heading for every #fragment the homepage links
      const nav: Record<string, { title: string }> = JSON.parse(
        readFileSync(join(root, "nav.json"), "utf8"),
      );
      const home = readFileSync(join(root, "home/_index.md"), "utf8");
      const fragments = new Map<string, string[]>();
      for (const [, page, id] of home.matchAll(/"\/([^"#]*)\/#([^"]+)"/g))
        fragments.set(`${page}.md`, [
          ...(fragments.get(`${page}.md`) ?? []),
          id ?? "",
        ]);
      const docs = Object.fromEntries(
        Object.entries(nav).map(([path, { title }]) => [
          `docs/${path}`,
          [
            `# ${title}`,
            "",
            `About ${title}.`,
            "",
            ...(fragments.get(path) ?? []).flatMap((id) => [
              `## ${id.replaceAll("-", " ")}`,
              "",
              "Text.",
              "",
            ]),
          ].join("\n"),
        ]),
      );
      const { code, out, site } = build(
        { O0_REF: "main", O0_REPO: fixtureRepo(docs) },
        { "nav.json": readFileSync(join(root, "nav.json"), "utf8") },
      );
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const links = checkLinks(join(site, "public"));
      expect(links.out).toStartWith("ok:");
      expect(links.code).toBe(0);
    },
    { timeout: 60_000 },
  );
});

describe("analytics", () => {
  test(
    "the Rybbit snippet is on every page only when HUGO_ANALYTICS is true",
    () => {
      const repo = fixtureRepo({ "docs/sync.md": "# Grants\n" });
      const snippet = `<script src="https://rybbit.ltd4.dev/api/script.js" data-site-id="7dcfb0fc0ef5" defer></script>`;
      for (const [value, present] of [
        ["true", true],
        ["", false],
        ["1", false],
        ["false", false],
      ] as const) {
        const { code, out, site } = build({
          O0_REF: "main",
          O0_REPO: repo,
          HUGO_ANALYTICS: value,
        });
        expect(out).not.toContain("ERROR");
        expect(code).toBe(0);
        for (const path of ["index.html", "sync/index.html"]) {
          const html = readFileSync(join(site, "public", path), "utf8");
          expect(html.includes(snippet)).toBe(present);
          expect(html).not.toContain("cloudflareinsights");
        }
      }
    },
    { timeout: 120_000 },
  );

  test(
    "the Cloudflare beacon is on every page only when HUGO_CF_BEACON_TOKEN is set, once, without integrity=",
    () => {
      const repo = fixtureRepo({ "docs/sync.md": "# Grants\n" });
      const beacon = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "t0ken"}'></script>`;
      for (const [token, analytics] of [
        ["t0ken", ""],
        ["t0ken", "true"],
        ["", "true"],
      ] as const) {
        const { code, out, site } = build({
          O0_REF: "main",
          O0_REPO: repo,
          HUGO_CF_BEACON_TOKEN: token,
          HUGO_ANALYTICS: analytics,
        });
        expect(out).not.toContain("ERROR");
        expect(code).toBe(0);
        for (const path of ["index.html", "sync/index.html"]) {
          const html = readFileSync(join(site, "public", path), "utf8");
          const tags =
            html.match(/<script[^>]*cloudflareinsights[^>]*>/g) ?? [];
          expect([path, token, tags.length]).toEqual([
            path,
            token,
            token ? 1 : 0,
          ]);
          if (token) {
            expect(html).toContain(beacon);
            expect(tags[0]).not.toContain("integrity=");
          }
          // the two are independent: the token never turns Rybbit on, nor off
          expect(html.includes("rybbit.ltd4.dev")).toBe(analytics === "true");
        }
      }
    },
    { timeout: 120_000 },
  );
});

describe("pages for AI coding assistants", () => {
  test(
    "llms.txt lists every page, llms-full.txt has them all in nav order, and each page has an index.md with absolute links",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md":
          "# Grants\n\nA grant lends a role for a while. More text.\n\n## Time limits\n\nEvery grant ends.\n",
        "docs/getting-started/README.md":
          "# Get started\n\nInstall, then check.\n",
        "docs/getting-started/install.md": [
          "# First check",
          "",
          "A check asks one question. Then it answers.",
          "",
          "Code is [`firstCheck.ts`](../../src-tauri/src/firstCheck.ts); see [Time limits](../sync.md#time-limits), [the section](README.md) and [the top](#top).",
          "",
          "```ts",
          "const kept = list[0](../not-a-link.md);",
          "```",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ O0_REF: "main", O0_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");

      // llms.txt: title, summary, then one entry per page
      const llms = pub("llms.txt");
      const lines = llms.split("\n");
      expect(lines[0]).toBe("# object0");
      expect(lines[2]).toStartWith(
        "> A free and open-source desktop S3 bucket manager.",
      );
      const entries = lines.filter((line) => line.startsWith("- ["));
      const pages = [
        "getting-started",
        "getting-started/install",
        "sync",
        "changelog",
      ];
      expect(entries).toHaveLength(pages.length);
      // the title is nav.json's, not the page's own heading
      expect(llms).toContain(
        "- [Buckets](https://object0.dev/getting-started/install/index.md): A check asks one question.",
      );
      expect(llms).toContain("\n## Get started\n");
      // every entry's markdown copy is a built file; the homepage is not listed
      for (const entry of entries) {
        const url = entry.match(/\]\(https:\/\/object0\.dev\/([^)]*)\)/)?.[1];
        expect(existsSync(join(site, "public", url ?? "missing"))).toBe(true);
      }
      expect(existsSync(join(site, "public/index.md"))).toBe(false);

      // llms-full.txt: every title, in nav order, no homepage shortcodes
      const full = pub("llms-full.txt");
      expect(llms).toContain(
        "\n## Changelog\n\n- [Changelog](https://object0.dev/changelog/index.md): Every object0 release and what changed.",
      );
      const at = ["Get started", "Buckets", "Housekeeping", "Changelog"].map(
        (t) => full.indexOf(`\ntitle: "${t}"\nurl: https://object0.dev/`),
      );
      expect(at.every((i) => i > 0)).toBe(true);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(full).not.toContain("{{<");
      expect(full).not.toContain("hextra/");

      // the markdown copy: absolute links, code blocks untouched, docs links point at pages
      const md = pub("getting-started/install/index.md");
      expect(md).toStartWith("# First check\n");
      expect(md.replace(/```[\s\S]*?```/g, "")).not.toMatch(
        /\]\((?!https?:\/\/)[^)#][^)]*\)/,
      );
      expect(md).toContain(
        "](https://github.com/sayedhfatimi/object0/blob/main/src-tauri/src/firstCheck.ts)",
      );
      expect(md).toContain("](https://object0.dev/sync/#time-limits)");
      expect(md).toContain("](https://object0.dev/getting-started/)");
      expect(md).toContain(
        "](https://object0.dev/getting-started/install/#top)",
      );
      expect(md).toContain("list[0](../not-a-link.md)");
      expect(full).toContain("](https://object0.dev/sync/#time-limits)");

      // no feed (the fixture has no pages for the homepage's links, so check-links is not run here)
      expect(existsSync(join(site, "public/index.xml"))).toBe(false);
    },
    { timeout: 60_000 },
  );

  test(
    "every page links llms.txt and llms-full.txt (a head link and the footer), and the sitemap lists both",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md": "# Grants\n\nA grant lends a role.\n",
        "docs/getting-started/README.md":
          "# Get started\n\nInstall, then check.\n",
        "docs/getting-started/install.md":
          "# Buckets\n\nA bucket holds files.\n",
      });
      const { code, out, site } = build({ O0_REF: "main", O0_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");

      // AI browsers open only addresses they have seen: the home page and an inner page both carry them
      for (const path of ["index.html", "getting-started/install/index.html"]) {
        const html = pub(path);
        const head = html.slice(0, html.indexOf("</head>"));
        expect(head).toContain(
          `<link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt">`,
        );
        const footer = html.slice(html.indexOf(`<div class="o0-footer">`));
        expect(footer).toContain(
          `For AI assistants: <a href="/llms.txt">llms.txt</a> · <a href="/llms-full.txt">llms-full.txt</a>`,
        );
      }

      // the sitemap: every page, plus the two text files
      const sitemap = pub("sitemap.xml");
      expect(sitemap).toContain(
        "<loc>https://object0.dev/getting-started/install/</loc>",
      );
      expect(sitemap).toContain("<loc>https://object0.dev/llms.txt</loc>");
      expect(sitemap).toContain("<loc>https://object0.dev/llms-full.txt</loc>");
      expect(sitemap.match(/<loc>[^<]*llms/g)).toHaveLength(2);
    },
    { timeout: 60_000 },
  );
});

/** Runs git in `repo` as a throwaway identity; throws when git fails. */
function git(repo: string, ...args: string[]): string {
  const run = Bun.spawnSync(
    ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    { cwd: repo },
  );
  if (run.exitCode !== 0)
    throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString();
}

/** A one-commit git repo (branch `main`) shaped like object0, plus `files`. */
function fixtureRepo(
  files: Record<string, string | null>,
  version = "9.9.9",
): string {
  const all: Record<string, string | null> = {
    "package.json": `{ "version": "${version}" }\n`,
    "CHANGELOG.md": "# Changelog\n",
    ...files,
  };
  // a null leaves the file out (CHANGELOG.md, which every object0 ref from v2.0.0 has)
  const repo = fixture(
    Object.fromEntries(
      Object.entries(all).filter((e): e is [string, string] => e[1] !== null),
    ),
  );
  git(repo, "init", "--quiet", "--initial-branch=main");
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", "fixture");
  return repo;
}

/** Commits `files` on a new branch `name` off main, then returns to main. */
function branchWith(repo: string, name: string, files: Record<string, string>) {
  git(repo, "checkout", "--quiet", "-b", name);
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), contents);
  }
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", `on ${name}`);
  git(repo, "checkout", "--quiet", "main");
}

describe("production ref", () => {
  test(
    "refs/tags/v<version> builds the tag, never a branch of the same name; the site sees v<version>",
    () => {
      const repo = fixtureRepo(
        {
          "docs/sync.md": "# Grants\n\nFrom the tag.\n",
        },
        "1.0.0",
      );
      git(repo, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
      branchWith(repo, "v1.0.0", {
        "docs/sync.md": "# Grants\n\nFrom the branch.\n",
        "package.json": `{ "version": "6.6.6" }\n`,
      });
      const { code, out, site } = build({
        O0_REF: "refs/tags/v1.0.0",
        O0_REPO: repo,
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const grants = readFileSync(join(site, "public/sync/index.html"), "utf8");
      expect(grants).toContain("From the tag.");
      expect(grants).not.toContain("From the branch.");
      const data = JSON.parse(
        readFileSync(join(site, "data/build.json"), "utf8"),
      );
      expect(data).toMatchObject({ ref: "v1.0.0", version: "1.0.0" });
      expect(readFileSync(join(site, "public/version.txt"), "utf8")).toBe(
        "1.0.0\n",
      );
      expect(grants).toContain(
        `<a href="https://github.com/sayedhfatimi/object0/tree/v1.0.0" target="_blank" rel="noreferrer">Docs for v1.0.0</a>`,
      );
    },
    { timeout: 60_000 },
  );

  test(
    "refs/tags/v<version> fails when only a branch of that name exists",
    () => {
      const repo = fixtureRepo({
        "docs/sync.md": "# Grants\n",
      });
      branchWith(repo, "v2.0.0", { "x.txt": "x\n" });
      const { code, out, site } = build({
        O0_REF: "refs/tags/v2.0.0",
        O0_REPO: repo,
      });
      expect(code).not.toBe(0);
      // the fetch failed, not something later (a missing Hugo would also exit non-zero)
      expect(out).toContain("couldn't find remote ref refs/tags/v2.0.0");
      expect(existsSync(join(site, "public"))).toBe(false);
    },
    { timeout: 60_000 },
  );

  test("a O0_REF that isn't a ref name is refused before any fetch", () => {
    for (const ref of ["--upload-pack=touch x", "main:main", "+main", "v1^"]) {
      const { code, out } = build({ O0_REF: ref, O0_REPO: "/nonexistent" });
      expect(code).not.toBe(0);
      expect(out).toContain("is not a branch or tag name");
    }
  });
});

describe("preview builds", () => {
  test(
    "PREVIEW_BASE_URL becomes the base URL everywhere and every response is noindex",
    () => {
      const repo = fixtureRepo({
        "docs/getting-started/README.md":
          "# Get started\n\nInstall, then check.\n",
        "docs/sync.md": "# Grants\n\nA grant lends a role.\n",
      });
      const base = "https://docs-object0-site.example.workers.dev/";
      const { code, out, site } = build({
        O0_REF: "main",
        O0_REPO: repo,
        PREVIEW_BASE_URL: base,
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");
      const grants = pub("sync/index.html");
      expect(grants).toContain(`<link rel="canonical" href="${base}sync/"`);
      expect(grants).toContain(
        `<meta property="og:image" content="${base}brand/object0-og-dark.png">`,
      );
      expect(grants).not.toContain("https://object0.dev/");
      expect(pub("llms.txt")).toContain(`${base}sync/index.md`);
      expect(pub("_headers")).toEndWith("/*\n  X-Robots-Tag: noindex\n");
      expect(pub("_headers")).toContain("/*.md\n");
    },
    { timeout: 60_000 },
  );

  test("a PREVIEW_BASE_URL without https:// or the trailing slash is refused", () => {
    for (const url of ["http://x.example/", "https://x.example"]) {
      const { code, out } = build({
        O0_REF: "main",
        O0_REPO: "/nonexistent",
        PREVIEW_BASE_URL: url,
      });
      expect(code).not.toBe(0);
      expect(out).toContain("PREVIEW_BASE_URL");
    }
  });
});

describe("resolve-version", () => {
  /** Runs resolve-version.sh against a "latest release" document on disk and a local repo. */
  function resolve(
    release: string | undefined,
    repo: string,
    env: Record<string, string> = {},
  ) {
    const dir = tempDir();
    const url = `file://${join(dir, "latest.json")}`;
    if (release !== undefined) writeFileSync(join(dir, "latest.json"), release);
    const run = Bun.spawnSync([join(root, "scripts/resolve-version.sh")], {
      env: {
        ...process.env,
        GITHUB_TOKEN: "",
        LATEST_RELEASE_URL: url,
        O0_REPO: repo,
        ...env,
      },
    });
    return {
      code: run.exitCode,
      stdout: run.stdout.toString(),
      stderr: run.stderr.toString(),
    };
  }

  /**
   * Runs resolve-version.sh against an in-process releases API that answers `status` with
   * `body`, and returns the request headers it saw. Async: Bun.spawnSync would block the event
   * loop the server answers on.
   */
  async function resolveHttp(
    status: number,
    body: string,
    repo: string,
    env: Record<string, string> = {},
  ) {
    const seen: Headers[] = [];
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (request) => {
        seen.push(request.headers);
        return new Response(body, {
          status,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    try {
      const proc = Bun.spawn([join(root, "scripts/resolve-version.sh")], {
        env: {
          ...process.env,
          GITHUB_TOKEN: "",
          LATEST_RELEASE_URL: `http://127.0.0.1:${server.port}/repos/sayedhfatimi/object0/releases/latest`,
          O0_REPO: repo,
          ...env,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      return { code, stdout, stderr, seen };
    } finally {
      server.stop(true);
    }
  }

  /** A repo tagged `v<version>` (annotated), as object0's release workflow tags. */
  const tagged = (version: string) => {
    const repo = fixtureRepo({}, version);
    git(repo, "tag", "-a", `v${version}`, "-m", `v${version}`);
    return repo;
  };

  /** GitHub's "latest release" answer, trimmed to the fields that matter. */
  const latest = (tag: string) =>
    JSON.stringify({
      tag_name: tag,
      html_url: `https://github.com/sayedhfatimi/object0/releases/tag/${tag}`,
      draft: false,
      prerelease: false,
    });

  test("prints the tag of the latest release when it is v2.0.0 or later and the tag exists", () => {
    for (const version of ["2.0.0", "2.0.1", "2.10.0", "10.0.0"]) {
      const { code, stdout, stderr } = resolve(
        latest(`v${version}`),
        tagged(version),
      );
      expect(stderr).toBe("");
      expect(code).toBe(0);
      expect(stdout).toBe(`v${version}\n`);
    }
  });

  test("exits 3 'no docs release yet' when the latest release is below v2.0.0 and no v2.0.0 or later tag exists", () => {
    const repo = tagged("1.5.0");
    git(repo, "tag", "-a", "v2.0.0-rc.1", "-m", "rc"); // a prerelease tag doesn't count
    for (const tag of ["v1.5.0", "v1.99.99", "v0.9.0", "v2.0.0-rc.1"]) {
      const { code, stdout, stderr } = resolve(latest(tag), repo);
      expect(code).toBe(3);
      expect(stdout).toBe("");
      expect(stderr).toContain("no docs release yet");
      expect(stderr).toContain(tag);
    }
  });

  test("a latest release below v2.0.0 once a v2.0.0 or later tag exists (a 1.x fix published after 2.0) fails, never a green skip", () => {
    for (const later of ["2.0.0", "2.3.0", "10.0.0"]) {
      const repo = tagged("1.5.0");
      git(repo, "tag", "-a", `v${later}`, "-m", "x");
      const { code, stdout, stderr } = resolve(latest("v1.5.1"), repo);
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain(`v${later}`);
      expect(stderr).not.toContain("no docs release yet");
    }
  });

  test("a latest release below v2.0.0 fails when the repo's tags can't be listed", () => {
    const { code, stdout, stderr } = resolve(
      latest("v1.5.0"),
      "/nonexistent/repo",
    );
    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).not.toContain("no docs release yet");
  });

  test("compares numerically: leading zeros, and a prerelease above v2.0.0 builds", () => {
    for (const [tag, version] of [
      ["v2.08.0", "2.08.0"],
      ["v02.0.0", "02.0.0"],
      ["v2.0.1-rc.1", "2.0.1-rc.1"],
    ]) {
      const { code, stdout } = resolve(latest(tag), tagged(version));
      expect(code).toBe(0);
      expect(stdout).toBe(`${tag}\n`);
    }
    const { code } = resolve(latest("v01.9.9"), tagged("01.9.9"));
    expect(code).toBe(3);
  });

  test("fails with 'no tag' when only a branch has the name, or a longer tag ends with it", () => {
    const repo = fixtureRepo({});
    branchWith(repo, "v2.0.0", { "x.txt": "x\n" });
    git(repo, "tag", "-a", "old/v2.0.0", "-m", "x");
    const { code, stdout, stderr } = resolve(latest("v2.0.0"), repo);
    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("no tag v2.0.0");
  });

  test("fails with 'no tag' when the repo can't be read", () => {
    const { code, stderr } = resolve(latest("v2.0.0"), "/nonexistent/repo");
    expect(code).toBe(1);
    expect(stderr).toContain("no tag v2.0.0");
  });

  test("fails with 'releases' when the answer can't be read or has no usable tag", () => {
    const repo = tagged("2.0.0");
    for (const doc of [
      undefined,
      "<html>oops</html>",
      `{"message":"Not Found"}`,
      `{"tag_name":"2.0.0"}`,
      `{"tag_name":"v2.0.0; rm -rf /"}`,
      `{"tag_name":"v2.0"}`,
    ]) {
      const { code, stdout, stderr } = resolve(doc, repo);
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("releases");
    }
  });

  test("prints the tag when the API answers 200 over HTTP, sending GITHUB_TOKEN only when set", async () => {
    const repo = tagged("2.0.0");
    const anonymous = await resolveHttp(200, latest("v2.0.0"), repo);
    expect(anonymous.code).toBe(0);
    expect(anonymous.stdout).toBe("v2.0.0\n");
    expect(anonymous.seen[0]?.get("authorization")).toBeNull();
    expect(anonymous.seen[0]?.get("accept")).toBe(
      "application/vnd.github+json",
    );

    const withToken = await resolveHttp(200, latest("v2.0.0"), repo, {
      GITHUB_TOKEN: "t0ken",
    });
    expect(withToken.code).toBe(0);
    expect(withToken.stdout).toBe("v2.0.0\n");
    expect(withToken.seen[0]?.get("authorization")).toBe("Bearer t0ken");
    // the token never reaches the output
    expect(withToken.stdout + withToken.stderr).not.toContain("t0ken");
  });

  test("exits 3 over HTTP when the latest release is v1.5.0", async () => {
    const { code, stdout, stderr } = await resolveHttp(
      200,
      latest("v1.5.0"),
      tagged("1.5.0"),
    );
    expect(code).toBe(3);
    expect(stdout).toBe("");
    expect(stderr).toContain("no docs release yet");
  });

  test("a 404 (no release at all, or a wrong URL) fails with 'releases', never a green skip", async () => {
    const { code, stdout, stderr } = await resolveHttp(
      404,
      `{"message":"Not Found"}`,
      fixtureRepo({}),
    );
    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("releases");
    expect(stderr).toContain("404");
    expect(stderr).not.toContain("no docs release yet");
  });

  test(
    "exits 1 'releases' on a 500",
    async () => {
      const { code, stdout, stderr } = await resolveHttp(
        500,
        latest("v2.0.0"),
        tagged("2.0.0"),
      );
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("releases");
      expect(stderr).not.toContain("no docs release yet");
    },
    { timeout: 30_000 }, // curl retries a 5xx (--retry 3) before giving up
  );
});
