# VideoMind (Laqta) — \$0 Deployment & Android `.apk` Build Guide

Everything in `D:\VideoMind\platform\` runs **100% free (\$0)** with **zero manual video processing**.

---

## 1. Run Locally Right Now (30 Seconds)

```powershell
powershell -ExecutionPolicy Bypass -File "D:\VideoMind\platform\start-platform.ps1"
```

Open **`http://127.0.0.1:8000`**:
- **🎬 Student App:** Test the pre-seeded Hybrid lesson immediately (9 real Teacher Clips + Mini-Quizzes + Auto-Injected AI Robot Recaps + Bilingual Ask-AI).
- **⚙️ API & Mobile APK:** Paste your two free API keys (no credit card required):
  - **Groq (Free Whisper `large-v3-turbo`):** https://console.groq.com/keys
  - **Google Gemini (Free Concept Tree + Q&A):** https://aistudio.google.com/apikey
- **⚡ Creator Studio:** Upload any `.mp4` or paste any YouTube URL → watch the live progress bar automatically transcribe, segment, slice clips, render bilingual AI Robot Recaps, and publish!

---

## 2. Deploy the Platform to Free Cloud (\$0 Forever)

### A. Free Database — Supabase (500 MB PostgreSQL)
1. Create a free project at https://supabase.com.
2. Go to **Connect → Transaction Pooler** and copy the `postgresql://...` URI.

### B. Free Backend + Auto-Worker + Web Platform — Hugging Face Spaces (16 GB RAM Free)
1. Create a free **Docker Space** at https://huggingface.co/new-space (SDK: **Docker**, Hardware: **CPU basic · 2 vCPU · 16 GB RAM · Free**).
2. Upload the contents of `D:\VideoMind\platform\` (`Dockerfile`, `backend/`, `web/`, `renderer/`).
3. In your Space's **Settings → Variables and Secrets**, add:
   - `GROQ_API_KEY` = your free Groq key
   - `GEMINI_API_KEY` = your free Gemini key
   - `DATABASE_URL` = your Supabase PostgreSQL URI
4. Wait ~3 minutes for Docker build → your live URL (`https://<user>-<space>.hf.space`) serves **both** the Web Platform AND the API for your Android `.apk`!

---

## 3. Build the Installable Android `.apk` File (Free Cloud Build — No Android Studio Needed)

Inside `D:\VideoMind\platform\mobile\`:

```powershell
Set-Location "D:\VideoMind\platform\mobile"
npm install
npx eas-cli login      # Free Expo account at https://expo.dev
npx eas-cli build -p android --profile preview
```

- Expo builds the signed Android **`.apk`** in the cloud for free and gives you a direct download link + QR code.
- Install the `.apk` on any Android phone!
- Tap **`⚙ Server`** in the top-right corner of the app and paste your Hugging Face Spaces URL (or your PC's Wi-Fi IP `http://192.168.x.x:8000` / free Cloudflare Tunnel URL) to test live!

---

## 4. Embedding Into Your Real Host Mobile App Later

The entire VideoMind mobile experience is isolated inside one folder:
`D:\VideoMind\platform\mobile\src\videomind\`

To embed it into your real React Native / Expo host app, copy that folder and render one component:

```tsx
import { VideoMindFeature } from "./src/videomind/VideoMindFeature";

<VideoMindFeature
  apiUrl="https://your-videomind-server.hf.space"
  userId={loggedInStudent.id}
  lessonId={selectedLesson.id}
  onBack={() => navigation.goBack()}
  onProgressChange={(avgMastery, weakCount) => {
    // Sync mastery back to your host app's course progress bar
  }}
/>
```
