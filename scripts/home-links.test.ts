// Every docs page that the homepage (home/_index.md) and the navbar (hugo.toml's site-relative
// menu entries, such as Docs) link to
// has an entry in nav.json, so a page renamed or dropped in object0's docs/ fails here, by name,
// before a build's link check does. The #fragments are not checked here: only a build of a real
// object0 ref with docs/ can (ci.yml once object0 main or v2.0.0 has the docs; a local build of
// Part C's branch until then, as README.md's "Build locally" shows).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const nav: Record<string, unknown> = JSON.parse(
  readFileSync(join(root, "nav.json"), "utf8"),
);
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** The nav.json key a site path is built from: /sync/ ← sync.md, /guides/ ← guides/README.md. */
function navKeys(path: string): string[] {
  const page = path.replace(/[#?].*$/, "").replace(/^\/|\/$/g, "");
  return [`${page}.md`, `${page}/README.md`];
}

test("the homepage's and navbar's docs links are pages in nav.json", () => {
  const home = read("home/_index.md");
  const links = [
    ...home.matchAll(/(?:link|href)="(\/[^"]*)"/g),
    ...home.matchAll(/\]\((\/[^)\s]*)\)/g), // markdown links, should the copy gain any
    ...read("hugo.toml").matchAll(/(?:pageRef|url) = "(\/[^"]*)"/g),
  ]
    .map((m) => m[1] ?? "")
    // the site's own files, the homepage itself and the changelog (CHANGELOG.md, not a docs/
    // page) are not docs pages
    .filter(
      (link) =>
        !link.startsWith("/brand/") &&
        !/^\/(#.*)?$/.test(link) &&
        link !== "/changelog/",
    );
  expect(links.length).toBeGreaterThan(5);
  const missing = links.filter(
    (link) => !navKeys(link).some((key) => key in nav),
  );
  expect(missing).toEqual([]);
});
