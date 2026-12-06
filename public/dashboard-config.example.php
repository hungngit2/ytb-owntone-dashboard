<?php

// Dashboard configuration for performance tuning and overrides.
// Copy this file to dashboard-config.php to apply your settings.
// The file dashboard-config.php is untracked by Git.

// MAX_CONCURRENT_YTDLP
// Controls the maximum number of concurrent yt-dlp processes the backend will spawn.
// With a capable CPU (like the Dell Wyse 5070) and 8GB RAM, this can safely be increased.
// Default: 5
// define('MAX_CONCURRENT_YTDLP', 5);

// MIX_PLAYLIST_MAX_ITEMS
// Caps the number of items fetched when loading a YouTube Mix or Radio playlist.
// Default: 50
// define('MIX_PLAYLIST_MAX_ITEMS', 100);

// DASHBOARD_API_TOKEN
// Shared secret for machine clients (e.g. the Home Assistant integration),
// sent as an `X-API-Token` header. Lets them skip the Basic Auth login.
// Leave empty to disable. Generate one with: openssl rand -hex 24
// define('DASHBOARD_API_TOKEN', '');
