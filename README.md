# GuYanTools Bilibili Media Plugin

This repository owns Bilibili-specific URL parsing, API response handling, stream selection, metadata mapping, and plugin UI.

The host remains site-agnostic. The plugin only uses the typed `pluginAPI` bridge for network requests, direct URL downloads, FileGrants, Jobs, FFmpeg/media primitives, and logging. It does not import Electron or Node APIs, spawn processes, or ship a second downloader.
