# Satsang — Official Art of Living Prayers, Chants & Bhajans

A calm, ad-free, zero-login **Android app (Google Pixel)** and **Web App (PWA)** pre-loaded with **160 verified official Art of Living & Gurudev Sri Sri Ravi Shankar** prayers, chants, bhajans, guided meditations, and Sudarshan Kriya-friendly music.

---

## Highlights

- **160 Verified Official Recordings** across 6 serene sections:
  1. **Guru Puja** — Official Guru Puja chantings (Bhanumathi Narasimhan / Bhanu Didi, Rishi Nityapragya, Gurudev, The Art of Living)
  2. **Guru Prayers** — Guru Stotram, Guru Paduka Stotram, Guru Ashtakam, Guru Gita, Guru Vandana & Guru hymns
  3. **Om Namah Shivaya & Chants** — Om Namah Shivaya (108 times & live), Om chanting, Rudram, Kalabhairava Ashtakam, Devi Kavacham, Hanuman Chalisa, Nirvana Shatakam, Lalitha Sahasranamam & more
  4. **Satsang Bhajans** — Soulful bhajans and live satsangs from The Art of Living, The Art of Living Music, Gurudev, Rishi Nityapragya, Bhanumathi Narasimhan, Vikram Hazra & Chitra Roy
  5. **Guided Meditations** — Panchakosha, Inner Silence, Journey Within, Morning & Sleep Meditations by Gurudev Sri Sri Ravi Shankar
  6. **Sudarshan Kriya-Friendly Music** — Calm bamboo flute, tabla, sitar, veena & soothing instrumental music for quiet practice and rest
- **My Daily List (Favourites in Your Exact Order)**: Save favourite items, arrange them in your own sequence (Move Up / Move Down), and tap **Play My List in Order** for uninterrupted morning or evening sadhana.
- **Official YouTube Embed Player**:
  - Watch Mode & **Calm Listen Mode**
  - **Loop One** toggle (repeat any chant or prayer seamlessly)
  - **Sleep Timer** (`10 / 15 / 20 / 30 / 45 / 60 min` or *End of current item*)
  - **OLED Night Dimmer** + native Android Keep Screen Awake while listening
- **Respectful Download Button on Every Item**:
  - If Art of Living offers an official free audio file (`officialAudioUrl`), downloads it directly inside Satsang for offline playback.
  - Otherwise opens the item straight in the **official YouTube app** (`vnd.youtube:`) so you can use YouTube Premium's official Download button — **never rips or converts YouTube audio**.
- **Weekly Auto-Update (Zero Running Cost)**:
  - A GitHub Actions workflow runs every Sunday to check official Art of Living channels and verify new uploads into `docs/data/catalog.json` (zero API key required, or optional `YOUTUBE_API_KEY`).
  - Inside the app, Satsang automatically checks once a week (and supports an optional free-tier YouTube Data API v3 key in Settings) so new uploads appear without reinstalling the APK.
- **Private & Persistent**: Remembers My Daily List, custom order, last played item & timestamp, loop setting, and Calm Morning / Evening Dark theme after restart. No ads, no login, zero running cost.

---

## Install on Google Pixel (Android)

1. Download the signed `Satsang-v1.0.0-signed.apk` on your Pixel, tap the downloaded file, allow **"Install unknown apps"** for Chrome/Files if prompted, and tap **Install**.

## Maintenance Scripts

- **Verify every link plays**:
  ```bash
  python3 scripts/verify_catalog.py
  ```
- **Prune any dead links**:
  ```bash
  python3 scripts/verify_catalog.py --prune
  ```
- **Check official channels for new uploads**:
  ```bash
  python3 scripts/weekly_update_catalog.py
  ```
- **Build & sign updated APK** (requires your saved `satsang-release.jks` keystore):
  ```bash
  SATSANG_KEYSTORE=/path/to/satsang-release.jks ./android/build_apk.sh 2 1.1.0
  ```
