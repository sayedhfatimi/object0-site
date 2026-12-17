import { afterAll, describe, expect, test } from "bun:test";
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
          "The code is [`x.ts`](../../src-tauri/src/x.ts). Install as in [the README](../../README.md#install); see [the changelog](../../CHANGELOG.md), [time limits](../sync.md#time-limits), [the section](README.md).",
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

      // the footer: the release these docs are for, and the commits they were built from
      const footer = `<a href="https://github.com/sayedhfatimi/object0/tree/main" target="_blank" rel="noreferrer">Docs for v9.9.9</a>`;
      const home = pub("index.html");
      expect(home).toContain(
        `<meta property="og:image" content="https://object0.dev/brand/logo.png">`,
      );
      expect(home).toContain(footer);
      expect(home).toContain("site <code>unknown</code>"); // a temp copy isn't a checkout
      expect(home).toContain("A Valeon project");

      const check = pub("getting-started/install/index.html");
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/src-tauri/src/x.ts"`,
      );
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/README.md#install"`,
      );
      expect(check).toContain(
        `href="https://github.com/sayedhfatimi/object0/blob/main/CHANGELOG.md"`,
      );
      expect(check).toContain(`href="/sync/#time-limits"`);
      expect(check).toContain(`href="/getting-started/"`);
      expect(check).toContain("<title>Buckets – object0</title>");
      expect(check).toContain(
        `<meta property="og:image" content="https://object0.dev/brand/logo.png">`,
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

      expect(pub("changelog/index.html")).toContain(
        "<title>Changelog – object0</title>",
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
      expect(description("changelog")).toBe(
        "Every object0 release and what changed.",
      );
    },
    { timeout: 60_000 },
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
function fixtureRepo(files: Record<string, string>, version = "9.9.9"): string {
  const repo = fixture({
    "package.json": `{ "version": "${version}" }\n`,
    "CHANGELOG.md": "# Changelog\n",
    ...files,
  });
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
        `<meta property="og:image" content="${base}brand/logo.png">`,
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
  /** Runs resolve-version.sh against a registry document on disk and a local repo. */
  function resolve(registry: string | undefined, repo: string) {
    const dir = tempDir();
    const url = `file://${join(dir, "latest.json")}`;
    if (registry !== undefined)
      writeFileSync(join(dir, "latest.json"), registry);
    const run = Bun.spawnSync([join(root, "scripts/resolve-version.sh")], {
      env: { ...process.env, NPM_LATEST_URL: url, O0_REPO: repo },
    });
    return {
      code: run.exitCode,
      stdout: run.stdout.toString(),
      stderr: run.stderr.toString(),
    };
  }

  /**
   * Runs resolve-version.sh against an in-process registry that answers `status` with `body`.
   * Async: Bun.spawnSync would block the event loop the server answers on.
   */
  async function resolveHttp(status: number, body: string, repo: string) {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: () =>
        new Response(body, {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    });
    try {
      const proc = Bun.spawn([join(root, "scripts/resolve-version.sh")], {
        env: {
          ...process.env,
          NPM_LATEST_URL: `http://127.0.0.1:${server.port}/@sayedhfatimi%2fobject0/latest`,
          O0_REPO: repo,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      return { code, stdout, stderr };
    } finally {
      server.stop(true);
    }
  }

  const tagged = () => {
    const repo = fixtureRepo({}, "1.2.3");
    git(repo, "tag", "-a", "v1.2.3", "-m", "v1.2.3");
    return repo;
  };

  test("prints v<version> when the tag exists", () => {
    const { code, stdout } = resolve(
      `{"name":"@sayedhfatimi/object0","version":"1.2.3"}`,
      tagged(),
    );
    expect(code).toBe(0);
    expect(stdout).toBe("v1.2.3\n");
  });

  test("fails with 'no tag' when only a branch has the name, or a longer tag ends with it", () => {
    const repo = fixtureRepo({});
    branchWith(repo, "v1.2.3", { "x.txt": "x\n" });
    git(repo, "tag", "-a", "old/v1.2.3", "-m", "x");
    const { code, stdout, stderr } = resolve(`{"version":"1.2.3"}`, repo);
    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("no tag v1.2.3");
  });

  test("fails with 'no tag' when the repo can't be read", () => {
    const { code, stderr } = resolve(
      `{"version":"1.2.3"}`,
      "/nonexistent/repo",
    );
    expect(code).toBe(1);
    expect(stderr).toContain("no tag v1.2.3");
  });

  test("fails with 'registry' when the registry can't be read or answers nonsense", () => {
    const repo = tagged();
    for (const doc of [
      undefined,
      "<html>oops</html>",
      `{"error":"x"}`,
      `{"version":"1.2.3; rm -rf /"}`,
    ]) {
      const { code, stdout, stderr } = resolve(doc, repo);
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("registry");
    }
  });

  test("prints v<version> when the registry answers 200 over HTTP", async () => {
    const { code, stdout } = await resolveHttp(
      200,
      `{"name":"@sayedhfatimi/object0","version":"1.2.3"}`,
      tagged(),
    );
    expect(code).toBe(0);
    expect(stdout).toBe("v1.2.3\n");
  });

  test("exits 3 'not on npm yet' when the registry answers 404 and there is no release tag", async () => {
    const { code, stdout, stderr } = await resolveHttp(
      404,
      `"Not Found"`,
      fixtureRepo({}),
    );
    expect(code).toBe(3);
    expect(stdout).toBe("");
    expect(stderr).toContain("not on npm yet");
  });

  test("a 404 after a release (a v* tag exists) fails with 'registry', never a green skip", async () => {
    const { code, stdout, stderr } = await resolveHttp(
      404,
      `"Not Found"`,
      tagged(),
    );
    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("registry");
  });

  test("exits 3 when latest is the 0.0.0-stage holding version", () => {
    const repo = fixtureRepo({}, "0.0.0-stage");
    git(repo, "tag", "-a", "v0.0.0-stage", "-m", "x"); // even with a tag of that name
    const { code, stdout, stderr } = resolve(
      `{"name":"@sayedhfatimi/object0","version":"0.0.0-stage"}`,
      repo,
    );
    expect(code).toBe(3);
    expect(stdout).toBe("");
    expect(stderr).toContain("not on npm yet");
  });

  test(
    "exits 1 'registry' on a 500",
    async () => {
      const { code, stdout, stderr } = await resolveHttp(
        500,
        `{"version":"1.2.3"}`,
        tagged(),
      );
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("registry");
      expect(stderr).not.toContain("not on npm yet");
    },
    { timeout: 30_000 }, // curl retries a 5xx (--retry 3) before giving up
  );
});
