// The brand files are used as rendered (FleetDeck's brand rule): each one is the byte-for-byte
// output of valeon-figures 627beb3 (specs/brand/object0.yaml), pinned here by sha256, and the
// brand folders hold nothing else. To change one, re-render it in valeon-figures, copy it over
// and update its hash here; never edit or resize a brand file in this repo.
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

/** site path → sha256 of the rendered file it is a copy of (its name in the render, after #) */
const RENDERED: Record<string, string> = {
  // lockup/object0-compact.svg
  "static/brand/object0-compact.svg":
    "aeb9d6d4cbf3def5c8d37efe957211d06e336f3e41cd4e888a4ce2dfa30af2a6",
  // lockup/object0-compact.on-dark.svg
  "static/brand/object0-compact.on-dark.svg":
    "1e8ff99eb810d51e6509f08a261a12537f395121ce35f1467ae8dedfcf9c54c9",
  // lockup/object0.svg
  "static/brand/object0.svg":
    "727c4605331061e2fb21f96b29f7c3ed6b41da99d49fa22d75d4fea3484408ab",
  // lockup/object0.on-dark.svg
  "static/brand/object0.on-dark.svg":
    "36f75743f02b85cd1a51aaffa1682de287cec850ed0c55c62b2f963f1706b549",
  // social/object0-og-dark.png
  "static/brand/object0-og-dark.png":
    "a8b642114003f8b4425672338a64fc788c60b2321243027c63d729ff6480fb67",
  // icons/icon.svg
  "static/brand/icon.svg":
    "2843a6f68b21865fdd72c133b4b5987306c62561c2a6672b2be7de6b376fc616",
  // icons/apple-icon.png
  "static/brand/apple-icon.png":
    "50303095bf9a74451c1a3ecafce584cc6ce500e4ba9ce744a537c87c2a184004",
  // icons/icon-192.png
  "static/brand/icon-192.png":
    "a846270ccc366c89564496f7790afcfacda6606b6562a26720377cc8a718a451",
  // icons/favicon.ico
  "static/favicon.ico":
    "bf4d581db239cf17ccae50e21b1c6d01eda73351850ba14f08486fed556da8f6",
  // icons/icon-512.png, at the old site's /logo.png address
  "static/logo.png":
    "886f71776273cd0ee5e35801d3aa1be1de2eedb51c8ebaa8d6c66f53944a2597",
};

const sha256 = (path: string) =>
  createHash("sha256")
    .update(readFileSync(join(root, path)))
    .digest("hex");

test("every brand file is its rendered file, byte for byte", () => {
  for (const [path, hash] of Object.entries(RENDERED))
    expect([path, existsSync(join(root, path)) && sha256(path)]).toEqual([
      path,
      hash,
    ]);
});

test("the brand folders hold only rendered files, and nothing is left in assets/brand", () => {
  const listed = readdirSync(join(root, "static/brand")).map(
    (name) => `static/brand/${name}`,
  );
  expect(listed.sort()).toEqual(
    Object.keys(RENDERED)
      .filter((path) => path.startsWith("static/brand/"))
      .sort(),
  );
  expect(existsSync(join(root, "assets/brand"))).toBe(false);
});

test("static/ holds only the rendered files, the brand folder and the Workers headers", () => {
  // a stray icon or manifest at the root (apple-touch-icon.png, site.webmanifest) fails here
  expect(readdirSync(join(root, "static")).sort()).toEqual(
    [
      "_headers",
      "brand",
      ...Object.keys(RENDERED)
        .filter((path) => /^static\/[^/]+$/.test(path))
        .map((path) => path.slice("static/".length)),
    ].sort(),
  );
});
