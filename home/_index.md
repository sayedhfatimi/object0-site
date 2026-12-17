---
title: "object0: a free and open-source desktop S3 bucket manager"
description: "Manage AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO, Backblaze B2, Google Cloud Storage and any S3-compatible provider from one fast, cross-platform desktop app. Free and open-source."
layout: hextra-home
toc: false
---

<div class="o0-home">

<div class="o0-hero">

<h1 class="o0-hero-lockup">
  <img class="hx:block hx:dark:hidden" src="/brand/object0.svg" alt="object0, a Valeon project" width="378" height="120">
  <img class="hx:hidden hx:dark:block" src="/brand/object0.on-dark.svg" alt="object0, a Valeon project" width="378" height="120">
</h1>

<div class="o0-hero-lead">

{{< hextra/hero-subtitle >}}
A free and open-source desktop S3 bucket manager.
{{< /hextra/hero-subtitle >}}

<p class="o0-hero-providers">Manage AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO, Backblaze B2, Google Cloud Storage, and any S3-compatible provider, from one fast, cross-platform desktop app.</p>

</div>

<div class="o0-ctas">

{{< hextra/hero-button text="Download now" link="#downloads" >}}
{{< hextra/hero-button text="Read the docs" link="/getting-started/" >}}
{{< hextra/hero-button text="View source" link="https://github.com/sayedhfatimi/object0" >}}

</div>

<ul class="o0-badges">
  <li>MIT License</li>
  <li>macOS, Linux and Windows</li>
  <li>Encrypted credential vault</li>
</ul>

</div>

<section id="providers" class="o0-section">

{{< hextra/hero-section >}}
One app. Every provider.
{{< /hextra/hero-section >}}

<p class="o0-section-lead">Connect to any S3-compatible storage provider. Switch between accounts and providers instantly. <a href="/providers/">What each provider needs</a>.</p>

<ul class="o0-providers">
  <li>AWS S3</li>
  <li>Cloudflare R2</li>
  <li>DigitalOcean Spaces</li>
  <li>Google Cloud Storage</li>
  <li>Backblaze B2</li>
  <li>MinIO</li>
  <li>S3-compatible</li>
</ul>

</section>

<section id="features" class="o0-section">

{{< hextra/hero-section >}}
Everything you need to manage your storage.
{{< /hextra/hero-section >}}

<p class="o0-section-lead">A set of tools for developers, teams, and anyone who works with S3-compatible object storage.</p>

{{< hextra/feature-grid >}}
  {{< hextra/feature-card
    icon="folder-open"
    title="Object browser"
    link="/browsing-and-transfers/"
    subtitle="Browse, search and manage objects in table and grid views, with multi-select, breadcrumb navigation and icons for over 40 file types."
  >}}
  {{< hextra/feature-card
    icon="refresh"
    title="Folder sync"
    link="/sync/"
    subtitle="Live sync between a local folder and a bucket, one way or both. Each pass compares both sides with the last sync, settles conflicts the way you choose, and rules start when you unlock."
  >}}
  {{< hextra/feature-card
    icon="cloud-upload"
    title="Fast transfers"
    link="/browsing-and-transfers/"
    subtitle="Streaming multipart uploads for large files. Upload, download, copy, move and rename, through a concurrent job queue."
  >}}
  {{< hextra/feature-card
    icon="clipboard-list"
    title="Job queue"
    link="/jobs/"
    subtitle="Configurable concurrency (1 to 10), live progress, transfer speed, time remaining and a persistent history."
  >}}
  {{< hextra/feature-card
    icon="share"
    title="Presigned sharing"
    link="/sharing/"
    subtitle="Presigned links with the expiry you choose. Copy them, show them as a QR code, and keep a share history."
  >}}
  {{< hextra/feature-card
    icon="view-boards"
    title="Tabbed browsing"
    link="/browsing-and-transfers/"
    subtitle="Open buckets from different profiles in tabs. Your tabs are still there after a restart."
  >}}
  {{< hextra/feature-card
    icon="switch-horizontal"
    title="Bucket sync"
    link="/sync/"
    subtitle="Additive, overwrite or mirror sync between buckets and profiles, with a preview of the changes before anything runs."
  >}}
  {{< hextra/feature-card
    icon="bell"
    title="Updates"
    link="/updates/"
    subtitle="object0 checks for new versions. The AppImage and the macOS and Windows builds download them in the background; installs from a package manager say to update there."
  >}}
{{< /hextra/feature-grid >}}

</section>

<section id="security" class="o0-section">

{{< hextra/hero-section >}}
Built with security in mind.
{{< /hextra/hero-section >}}

<p class="o0-section-lead">Your credentials are encrypted at rest and kept away from the interface. No cloud accounts, no telemetry, no tracking.</p>

{{< hextra/feature-grid cols="2" >}}
  {{< hextra/feature-card
    icon="shield-check"
    title="AES-256-GCM encryption"
    link="/security/#the-vault"
    subtitle="Your access keys are encrypted with AES-256-GCM under a key derived with PBKDF2. They never leave the app's core process."
  >}}
  {{< hextra/feature-card
    icon="key"
    title="OS keychain"
    link="/security/#the-os-keychain"
    subtitle="Optionally keep your vault passphrase in the operating system's keychain, to unlock automatically on start-up."
  >}}
  {{< hextra/feature-card
    icon="lock-open"
    title="Recovery key"
    link="/security/#the-recovery-key"
    subtitle="Generate a recovery key to get back in if you forget your passphrase. Change your passphrase at any time."
  >}}
  {{< hextra/feature-card
    icon="eye-off"
    title="Stored keys stay in the core"
    link="/security/#what-the-interface-sees"
    subtitle="Saved keys are decrypted only in the app's Rust core. The interface lists profiles without their keys, and the core makes every request, share link and transfer."
  >}}
{{< /hextra/feature-grid >}}

</section>

<section id="downloads" class="o0-section">

{{< hextra/hero-section >}}
Download object0
{{< /hextra/hero-section >}}

<p class="o0-section-lead">Free and open-source installers and standalone binaries for macOS, Linux and Windows.</p>

{{< downloads >}}

</section>

<section id="docs" class="o0-section o0-docs-cta">

{{< hextra/hero-section >}}
Read the docs
{{< /hextra/hero-section >}}

<p>Start with <a href="/getting-started/">Get started</a>: install object0, create the vault and add a first profile. Then <a href="/providers/">Providers</a>, the <a href="/security/">Security model</a> and <a href="/sync/">Sync</a>.</p>

</section>

</div>
