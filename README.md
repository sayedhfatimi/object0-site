# object0.dev (Hugo + Hextra)

The website of [object0](https://github.com/sayedhfatimi/object0), a free and open-source desktop S3 bucket manager: a landing page with the downloads, and the user documentation beneath it. This repo holds only the site. Every docs page is written in the object0 repo (`docs/`) and copied in at build time from one ref, a release tag in production. Pages stay plain, GitHub-readable markdown there; titles, sidebar order and edit links come from `nav.json` here. The landing page is `home/_index.md`, here.

Hugo **v0.171.0** (extended) lives in `.bin/` (not committed), installed by `scripts/install-hugo.sh` from the official GitHub release and checked against the SHA-256 pinned there. The **Hextra** theme is pinned at **v0.13.0** (copied into `themes/hextra/`, unmodified). It ships precompiled CSS, so no Node, npm or Dart Sass is needed. The site is served by a static-assets Cloudflare Worker (`wrangler.jsonc`).

This site mirrors [convex-objects-site](https://github.com/sayedhfatimi/convex-objects-site) at `6830e92`, renamed for object0, without its API reference layout; a fix there ports here by hand.
