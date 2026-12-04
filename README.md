# day2

A calm, offline-ready **day-to-day list, focus tracker, and daily notes** Progressive Web App (PWA).

## Features

- **Day-by-Day Navigation**: 7-day week strip, quick Today jump, and date picker.
- **Time-of-Day Grouping**: Organize tasks under Morning, Afternoon, Evening, or Anytime with priority and tag labels.
- **Daily Routines & Carry-Over**: Mark tasks as **Repeat daily** or move unfinished tasks from earlier days to Today.
- **Top Focus & Daily Notes**: Capture your #1 priority and daily notes per date.
- **Installable App (PWA)**: Works offline via service worker (`sw.js`) and installs on desktop (Chrome/Edge) and mobile (Android/iOS) via `manifest.webmanifest`.
- **Local Persistence & Backup**: Saved in `localStorage` with JSON export/restore.

## Running Locally

Serve the folder with any static HTTP server (required for PWA install & service worker):

```bash
npx serve .
```

Or open `index.html` directly in a browser.
