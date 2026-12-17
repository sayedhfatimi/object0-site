// The browser side of every page: the navbar's latest-version badge, and on the homepage the
// Downloads cards' links. Both come from one GitHub "latest release" request (each cached for 15
// minutes in localStorage, as the old site did); assets/js/downloads.ts holds the rules.
// Built by Hugo (js.Build) and loaded with defer from layouts/_partials/custom/head-end.html.
import {
  type DownloadLink,
  type GithubRelease,
  LATEST_RELEASE_API,
  PLATFORMS,
  type PlatformDownloads,
  resolveDownloads,
  resolveRelease,
  type Storage,
} from "./downloads";

const noStorage: Storage = { getItem: () => null, setItem: () => {} };

function storage(): Storage {
  try {
    return window.localStorage;
  } catch {
    return noStorage; // localStorage refused (a sandboxed frame, some private modes)
  }
}

/** One request per page load, shared by the badge and the Downloads cards. */
let pending: Promise<GithubRelease | null> | undefined;
function fetchRelease(): Promise<GithubRelease | null> {
  pending ??= fetch(LATEST_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  })
    .then((response) =>
      response.ok ? (response.json() as Promise<GithubRelease>) : null,
    )
    .catch(() => null);
  return pending;
}

function downloadLink(link: DownloadLink, outline: boolean): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = outline ? "o0-dl o0-dl-outline" : "o0-dl";
  a.href = link.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.textContent = link.label;
  return a;
}

function renderDownloads(root: HTMLElement, platforms: PlatformDownloads) {
  for (const platform of PLATFORMS) {
    const card = root.querySelector(`[data-platform="${platform}"]`);
    if (!card) continue;
    for (const kind of ["installers", "standalone"] as const) {
      const list = card.querySelector(`[data-kind="${kind}"]`);
      if (!list) continue;
      list.replaceChildren(
        ...platforms[platform][kind].map((link) =>
          downloadLink(link, kind === "standalone"),
        ),
      );
    }
  }
}

async function main() {
  const store = storage();
  const badge = document.getElementById("o0-version");
  if (badge instanceof HTMLAnchorElement) {
    const latest = await resolveRelease(store, fetchRelease, Date.now());
    if (latest) {
      badge.textContent = latest.version;
      badge.href = latest.url;
      badge.hidden = false;
    }
  }
  const downloads = document.getElementById("o0-downloads");
  if (downloads) {
    renderDownloads(
      downloads,
      await resolveDownloads(store, fetchRelease, Date.now()),
    );
  }
}

void main();
