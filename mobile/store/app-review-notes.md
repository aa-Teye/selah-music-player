# Notes for Apple App Review (Selah 1.0.0)

Paste everything between the lines into App Store Connect →
version 1.0.0 → App Review Information → **Notes**.
Nothing to fill in: copy it exactly as it is.

---

SCREEN RECORDING
A screen recording from a physical iPhone running the latest iOS is attached (Attachment field, 8 min 33 s). It starts with launching the app and shows: playing music with lyrics, YouTube search and playback (including the small floating video window), saving a video to a playlist, My Songs, then creating an account, logging out, logging in again, and deleting the account (from 5:46). Reporting and hiding shared lyrics are not in the recording because shared lyrics only appear on a song after another user has shared lyrics for it; the Report and Hide this person buttons are on every shared lyrics view (Player > Lyrics).

1. PURPOSE AND AUDIENCE
Selah is a free Christian worship music player for people who listen to gospel and worship music (age 13+). It brings worship songs, YouTube worship videos, lyrics and a daily Bible verse into one simple app, so listeners do not have to jump between several apps. It plays songs saved on the phone, lets people make playlists, and helps them discover gospel artists and genres (Worship, Ghana Gospel, Hymns, Choir and more).

2. HOW TO USE THE MAIN FEATURES
No login is needed. Every main feature works without an account.
- Home: daily Bible verse, Continue listening, Recently played.
- YouTube tab: search worship songs or tap an artist chip; videos play in the official YouTube player. The video can be minimized into a small floating window and dragged around.
- Menu (top right) > Libraries: tap a genre or artist to see their latest songs.
- My Songs: songs the user adds from Files. Playlists tab: make and edit playlists.
- Player: lyrics show while a song plays when available.
- Account (person icon, top right): optional free account to share lyrics with other users and back up playlists.
Demo account: not needed. Every feature works without logging in. To try the account features, create a free account in the app (person icon > New here? Create an account): it works at once, with no email confirmation, exactly as shown in the recording.
Account deletion: Account > Delete my account > Delete my account forever. Also on the web: https://selah-music-player-selah-api.vercel.app/delete-account
User-generated content: the only user content is shared song lyrics. On any shared lyrics, tap Report to report the lyrics or the person, or Hide this person to block everything from them. Users must accept sharing rules before posting.
No paid content: there are no purchases in this version. Backup is free for everyone.

3. EXTERNAL SERVICES
- YouTube Data API v3 and the official YouTube embedded player (search and video playback). Videos stay on YouTube; nothing is downloaded.
- LRCLIB (lrclib.net): public lyrics database.
- Selah server (Vercel) with a Neon Postgres database: accounts, backups, shared lyrics.
- Better Auth (runs on our own server): email and password accounts.
- Email sending (Gmail SMTP) for password reset codes.
- Unsplash photos for genre pictures (Unsplash License); artist pictures come from the artists' own YouTube channels.

4. REGIONS
The app works the same in all regions. The only difference: a YouTube video can be unavailable in a country if its owner has blocked it there; the app then shows a message and moves on.

5. THIRD-PARTY MATERIAL
Selah does not host, sell or download music or videos. YouTube videos are played only through the official YouTube player under the YouTube API Terms of Service. Songs in My Songs are files the user already owns and adds from their own phone. Bible verses are from the King James Version (public domain).

---
