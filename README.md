# Quorum

A lightweight, GitHub-Pages-compatible peer-to-peer workspace for video calling, active connection management, class scheduling with reminders, and encrypted WebRTC chat/file transfer.

## Core Capabilities
- **Google Account Sign-In & Profile Management**: Firebase Authentication with Google sign-in and persistent Firestore user profiles (role, department, status, bio, and PeerJS ID).
- **PeerJS User Directory & Active Connections Dashboard**: Add peers by PeerJS ID, monitor live WebRTC data/media channel state, measure round-trip ping latency, and manage active connections from one dashboard.
- **P2P Video Calling**: Direct WebRTC camera, microphone, and screen-sharing calls via PeerJS with incoming call alerts and a low-clutter call stage.
- **Class Scheduling & Reminders**: Schedule classes with custom reminder lead times, live countdowns, in-app + browser desktop notifications, and `.ics` calendar export.
- **Rich P2P Chat & File Transfer**: Send real-time text, images (with inline preview), and files over PeerJS `DataConnection` with transfer metadata and instant downloads.

## Local Development & GitHub Pages
```bash
npm install --legacy-peer-deps
npm run dev
```

To build for GitHub Pages (`./dist` uses relative `./` asset paths):
```bash
npm run build
```
In your repository's **Settings → Pages**, set **Source** to **GitHub Actions** (the repo must be public on a free plan), then push to `main` to deploy automatically with `.github/workflows/deploy.yml`.
