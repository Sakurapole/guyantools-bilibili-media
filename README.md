# GuYanTools Bilibili Media Plugin

This repository owns Bilibili-specific URL parsing, API response handling, stream selection, metadata mapping, and plugin UI.

The host remains site-agnostic. The plugin only uses the typed `pluginAPI` bridge for network requests, direct URL downloads, FileGrants, Jobs, FFmpeg/media primitives, and logging. It does not import Electron or Node APIs, spawn processes, or ship a second downloader.

The plugin registers a UI entrypoint. The UI calls the shared resolver and media pipeline directly. The UI accepts AV/BV ids and full Bilibili URLs, resolves the selected page through `x/web-interface/view` plus `x/player/playurl`, previews independent video/audio streams, and lets the user choose video and audio quality. Downloads can either merge DASH streams into MP4 through the host FFmpeg primitive or write video/audio streams separately to a user-selected FileGrant directory. Credentials are never accepted by the resolver; an unauthorized API response is surfaced as `BILIBILI_AUTH_REQUIRED` and must be handled by the user outside the plugin.


## Troubleshooting

- Use the GuYanTools toolbar's **Open DevTools** button on this plugin page to inspect preview requests and media errors. The console logs the video and audio CDN hostnames without logging signed query strings.
- If download reports that a media host resolved to a reserved address such as `198.18.x.x`, the host blocked Mihomo Fake-IP to preserve SSRF protection. Add the reported CDN domain to Mihomo's `dns.fake-ip-filter` list, reload the profile, then parse the video again to obtain fresh signed stream URLs.
- Downloads and previews send Bilibili's page Referer and the current Chromium User-Agent.
