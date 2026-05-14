# LaughMeggle 🎭

> First one to laugh loses.

A real-time 1v1 "don't laugh" battle platform. Two strangers connect over WebRTC, the AI tracks their faces, and the first to crack a smile loses.

---

## Run it (60 seconds)

You need **Node.js 18+**.

```bash
npm install
npm start
```

You'll see:
```
🎭  LaughMeggle running → http://localhost:3000
```

Open that URL in **two separate browsers** (or one normal + one incognito tab — they need separate Socket.io sessions). Click **Find match** in both. Allow camera/mic in each. They'll match each other over real WebRTC peer-to-peer video.

---

## What works

Every button on the site is wired to a real action — no dead links.

| Feature | Status |
|---|---|
| 🎯 Random stranger matching | ✓ Real queue on the server, casual + ranked separate |
| 📡 WebRTC peer-to-peer video | ✓ Direct browser-to-browser via STUN |
| 💬 Live text chat in matches | ✓ Server-relayed via Socket.io |
| 🔄 Camera switching | ✓ Device picker + flip button + `replaceTrack()` so the peer sees the switch instantly |
| 🎤 Mic mute toggle | ✓ |
| 📷 Camera **cannot** be turned off | ✓ (per your spec — the camera-off button was removed) |
| 👥 Real online player count | ✓ Server broadcasts every 4s + on every event |
| 📊 Real queue / in-match counts | ✓ Live on hero + in the matchmaking modal |
| 🔗 Friend battle with invite code | ✓ Create + join a private room by 6-char code |
| ⚙ Settings (username, tier) | ✓ Persisted on the server per connection |
| 🏆 Leaderboard | ✓ Rendered from server data |
| 📱 Mobile responsive | ✓ Stacks below 980px, single column below 560px |
| 🧠 Live seriousness meter | ✓ Real motion analysis on local cam, peer sends their own meter |
| ⌨️ Esc to close overlays, click-outside, copy button | ✓ |

The "Duo", "Tournament", and "Streamer mode" cards open a "Coming soon" panel rather than failing silently.

---

## Architecture

```
   ┌────────────┐                          ┌────────────┐
   │  Player A  │                          │  Player B  │
   └─────┬──────┘                          └──────┬─────┘
         │                                        │
         │ ── find-match ─►  ┌─────────────────┐ ◄── find-match ──│
         │                   │ Signaling Server│                  │
         │ ◄── match-found ──┤  (Socket.io)    ├── match-found ─► │
         │                   │  + matchmaking  │                  │
         │ ── SDP/ICE ─────► │  + chat relay   │ ◄───── SDP/ICE ──│
         │                   └─────────────────┘                  │
         │                                                        │
         │ ═════════════ DIRECT WebRTC P2P ════════════════════ │
         │                 (video + audio)                        │
```

The server **only** handles matchmaking and the initial handshake. Once peers connect, video flows directly between browsers, so server load stays tiny no matter how many matches run.

---

## Testing across devices on your network

```bash
# Find your laptop's IP
ifconfig | grep "inet "   # macOS / Linux
ipconfig                  # Windows
```

Browsers require **HTTPS** for `getUserMedia` outside `localhost`. Two options:

**A. Chrome flag (dev only):**
`chrome://flags/#unsafely-treat-insecure-origin-as-secure` → add `http://YOUR_IP:3000`.

**B. ngrok (works anywhere):**
```bash
npm install -g ngrok
ngrok http 3000
```
You'll get an `https://xxxxx.ngrok.io` URL that works on any device.

---

## Production deployment

Recommended: **Render**, **Railway**, **Fly.io** (any Node host with WebSocket support).

> ⚠ **Don't deploy this to Vercel** — Vercel's serverless model doesn't keep Socket.io connections alive.

**Render quick-deploy:**
1. Push to GitHub
2. Render → New Web Service → connect repo
3. Build: `npm install` · Start: `npm start`
4. HTTPS handled automatically

**TURN servers for production** — about 10–20% of users are behind strict NATs where STUN alone fails. Add a TURN server to `ICE_SERVERS` in `public/index.html`. Free options: Cloudflare Calls, Metered.ca, or self-hosted coturn.

---

## File map

```
laughmeggle/
├── server.js          # Socket.io signaling, matchmaking, stats
├── package.json
├── README.md
└── public/
    └── index.html     # Frontend (UI + WebRTC client)
```

Everything is in two files. No build step.

---

## Next steps (drop-in)

- **Real face detection** — swap the motion-based meter for [face-api.js](https://github.com/justadudewhohacks/face-api.js) (smile probability) or MediaPipe Face Mesh (mouth-corner geometry).
- **Persistent ranks** — Postgres or Supabase keyed on a real auth system.
- **Auto-clipping** — MediaRecorder on the last 10s of each match for TikTok export.
- **Moderation** — TensorFlow.js NSFW classifier before publishing the local track.
- **Tournaments** — bracket management on top of the existing matchmaking primitives.

Have fun. Don't laugh. 🎭
