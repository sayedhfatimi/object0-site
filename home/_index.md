---
title: "object0: a free and open-source desktop S3 bucket manager"
description: "Manage AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO, Backblaze B2, Google Cloud Storage and any S3-compatible provider from one fast, cross-platform desktop app. Free and open-source."
layout: hextra-home
toc: false
---

<div class="o0-home">

<div class="o0-hero">

<img class="o0-hero-logo" src="/brand/icon-512.png" alt="" width="112" height="112">

{{< hextra/hero-headline >}}
object<span class="o0-zero">0</span>
{{< /hextra/hero-headline >}}

<div class="o0-hero-lead">

{{< hextra/hero-subtitle >}}
A free and open-source desktop S3 bucket manager.
{{< /hextra/hero-subtitle >}}

<p class="o0-hero-providers">Manage AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO, Backblaze B2, Google Cloud Storage, and any S3-compatible provider, from one fast, cross-platform desktop app.</p>

</div>

<div class="o0-ctas">

{{< hextra/hero-button text="Download now" link="#downloads" >}}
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

<p class="o0-section-lead">Connect to any S3-compatible storage provider. Switch between accounts and providers instantly.</p>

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
    subtitle="Browse, search and manage objects in table and grid views, with multi-select, breadcrumb navigation and icons for over 40 file types."
  >}}
  {{< hextra/feature-card
    icon="refresh"
    title="Folder sync"
    subtitle="Two-way sync between a local folder and a bucket, with a three-way diff, conflict resolution and sync on unlock."
  >}}
  {{< hextra/feature-card
    icon="cloud-upload"
    title="Fast transfers"
    subtitle="Streaming multipart uploads for large files. Upload, download, copy, move and rename, through a concurrent job queue."
  >}}
  {{< hextra/feature-card
    icon="clipboard-list"
    title="Job queue"
    subtitle="Configurable concurrency (1 to 10), live progress, transfer speed, time remaining and a persistent history."
  >}}
  {{< hextra/feature-card
    icon="share"
    title="Presigned sharing"
    subtitle="Presigned links with the expiry you choose. Copy them, show them as a QR code, and keep a share history."
  >}}
  {{< hextra/feature-card
    icon="view-boards"
    title="Tabbed browsing"
    subtitle="Open buckets from different profiles in tabs. Your tabs are still there after a restart."
  >}}
  {{< hextra/feature-card
    icon="switch-horizontal"
    title="Bucket sync"
    subtitle="Additive, overwrite or mirror sync between buckets and profiles, with a preview of the changes before anything runs."
  >}}
  {{< hextra/feature-card
    icon="bell"
    title="Updates"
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
    subtitle="Your access keys are encrypted with AES-256-GCM under a key derived with PBKDF2. They never leave the app's core process."
  >}}
  {{< hextra/feature-card
    icon="key"
    title="OS keychain"
    subtitle="Optionally keep your vault passphrase in the operating system's keychain, to unlock automatically on start-up."
  >}}
  {{< hextra/feature-card
    icon="lock-open"
    title="Recovery key"
    subtitle="Generate a recovery key to get back in if you forget your passphrase. Change your passphrase at any time."
  >}}
  {{< hextra/feature-card
    icon="eye-off"
    title="Keys never reach the interface"
    subtitle="Access keys stay in the app's Rust core. The interface never sees a raw credential."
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

</div>
