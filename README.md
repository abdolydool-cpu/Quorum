# Quorum

A lightweight, GitHub-Pages-compatible peer-to-peer workspace for video calling, active connection management, class scheduling with reminders, and encrypted WebRTC chat/file transfer.

## Core Capabilities
- **Google Account Sign-In & Profile Management**: Firebase Authentication with Google sign-in and persistent Firestore user profiles (role, department, status, bio, and PeerJS ID).
- **PeerJS User Directory & Active Connections Dashboard**: Add peers by PeerJS ID, monitor live WebRTC data/media channel state, measure round-trip ping latency, and manage active connections from one dashboard.
- **P2P Video Calling**: Direct WebRTC camera, microphone, and screen-sharing calls via PeerJS with incoming call alerts and a low-clutter call stage.
- **Class Scheduling & Reminders**: Schedule classes with custom reminder lead times, live countdowns, in-app + browser desktop notifications, and `.ics` calendar export.
- **Rich P2P Chat & File Transfer**: Send real-time text, images (with inline preview), and files over PeerJS `DataConnection` with transfer metadata and instant downloads.

## Publishing to GitHub Pages (No Commands Required)

1. Upload or push this repository to GitHub.
2. In your GitHub repository, open **Settings → Pages**:
   - **Fastest (Zero-Build Branch Deploy)**: Under **Source**, choose **Deploy from a branch**, select **`main`** and folder **`/docs`**, then click **Save**. The pre-built static app in `./docs` goes live immediately with no terminal commands or CI setup.
   - **Auto-Rebuild on Source Edits**: Under **Source**, choose **GitHub Actions**. Any push or web-editor commit to `main` or `master` automatically builds `./dist` and deploys via `.github/workflows/deploy.yml`.
3. In Firebase Console (**Authentication → Settings → Authorized domains**), add your `<username>.github.io` domain once so Google Sign-In works on your GitHub Pages URL.

