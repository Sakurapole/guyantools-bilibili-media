# GuYanTools Bilibili Media Plugin

This repository owns Bilibili-specific URL parsing, API response handling, stream selection, metadata mapping, and plugin UI.

The host remains site-agnostic. The plugin only uses the typed `pluginAPI` bridge for network requests, direct URL downloads, FileGrants, Jobs, FFmpeg/media primitives, and logging. It does not import Electron or Node APIs, spawn processes, or ship a second downloader.

The worker owns resolver and pipeline orchestration. The UI submits only a Bilibili URL, requested quality, an approved output FileGrant id, a filename, and optional metadata tags through the command `guyantools.bilibili-media.run`. Credentials are never accepted by the resolver; an unauthorized API response is surfaced as `BILIBILI_AUTH_REQUIRED` and must be handled by the user outside the plugin.
