// Every docs page the homepage (home/_index.md) and the navbar (hugo.toml's Docs entry) link to
// has an entry in nav.json, so a page renamed or dropped in object0's docs/ fails here, by name,
// before a build's link check does. The built site's link check (ci.yml) still has the last word:
// it also checks the #fragments against the real pages.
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
    ...read("hugo.toml").matchAll(/pageRef = "(\/[^"]*)"/g),
  ]
    .map((m) => m[1] ?? "")
    // the site's own files and the homepage itself are not docs pages
    .filter((link) => !link.startsWith("/brand/") && !/^\/(#.*)?$/.test(link));
  expect(links.length).toBeGreaterThan(5);
  const missing = links.filter(
    (link) => !navKeys(link).some((key) => key in nav),
  );
  expect(missing).toEqual([]);
});
