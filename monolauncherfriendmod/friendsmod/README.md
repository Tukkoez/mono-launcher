# FriendsMod (Fabric 1.21.1)
Author: Tukkoez

Client mod + tiny backend. Includes a Mono in-game UI (opened with Right Shift or
`/mono ui`) layered on `dev.friendsmod.Social` and `Hosting`
(listeners via `Social.addListener`), so keeping the API usable without the UI.

## 1. Backend (accounts, friends, DMs, host presence)
    cd backend && node server.js        # Node 18+, no npm install needed; PORT=8080 by default
Put it behind HTTPS (Caddy/nginx) for real use; set `TRUST_PROXY=1` if you do.
Accounts are Google-only: set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for a desktop
OAuth client and exchange the loopback `code` with `POST /auth/google/exchange`. Old
password routes return 410 Gone; tokens are stored hashed. Data lives in backend/data.json.

## 2. Mod
    ./gradlew build   -> build/libs/friendsmod-1.0.0.jar
Check versions in gradle.properties against https://fabricmc.net/develop first. Needs JDK 21 + Fabric API.

## 3. In game
Mono Launcher signs in with Google and injects the session token in memory at launch.
    /acc backend https://your-server        (once, for manual launches)
    /acc status | /acc logout
    /friend add|accept|remove <name>        /friend list
    /dm <friend> <message>
    /host            open current singleplayer world to friends   (/host offline = also allow non-Mojang accounts)
    /unhost          /joinf <friend>
    /mono ui         open the Mono in-game menu (or press Right Shift)
    /mono intro      replay the first-run appearance setup
    /mono boost      apply MonoOptimise's FPS preset     /mono restore

There are no `/acc register` or `/acc login` password commands.

### In-game UI
- Mono opens a centered dark translucent rounded glass window over the blurred vanilla
  panorama or world, with a left sidebar (brand, grouped navigation, active accent pill,
  profile row), a top header with back/forward arrows, title, search field and close button,
  category chips, cards and settings toggle rows. Only the Mono screen is styled; vanilla
  menus, HUD and loading screens are left untouched.
- On first use Mono shows a 4-step setup (welcome, theme/accent, backdrop/panels/HUD, done)
  and saves the choices so it doesn't ask again. Replay it from Appearance or `/mono intro`.
- **Home**: live player preview (front/back, classic or slim, custom or default skin), account
  status, Host / Host offline / Unhost, friend requests (Accept/Decline), pending requests
  (Cancel), online friends (DM/Join) and offline friends (DM) with skin-face avatars. Click
  the preview stage or Edit skin button to open the Skin tab.
- **Skin**: live player preview, front/back flip, Classic/Slim model toggle, Choose PNG
  (native file picker), drag-and-drop a PNG onto the window, or paste a path. Save uploads to
  the signed-in Mono Account (`POST /me/skin`) or applies locally when signed out; Remove
  returns to the default avatar (`DELETE /me/skin` when signed in). Applied skins and capes
  are kept in `<instance>/.minecraft/config/friendsmod-skin.png` and
  `friendsmod-cape.png` plus model sidecars so they persist across launches, and Mono
  Launcher refreshes its cached copies from `GET /skins/:name` and `GET /capes/:name` after
  the game exits or regains focus.
- **Friends**: add by Mono username, incoming requests (Accept), pending (Cancel), online and
  offline friend rows with skin faces, remove, join hosted worlds, select a friend to read
  recent DMs and send a message.
- **Appearance**: themes (Mono black & white default, Mono Glass), accents (Monochrome,
  Blue, Green, Aqua, Violet, Amber, Rose, Orange), backdrop dim 30–90%, frosted blur,
  rounded/square panels, live preview and in-game HUD toggles (position, FPS, coordinates,
  ping, keystrokes).
- **Boost**: apply/restore MonoOptimise's preset via reflection (disabled cleanly if
  MonoOptimise isn't loaded), with current render/simulation/FPS stats.
- **Across Minecraft versions**: friend lists, requests, presence, text chat and voice notes
  work from Mono Launcher on every version. In-game world hosting/joining uses FriendsMod on
  Minecraft 1.21.1 Vanilla, Fabric or Quilt only.
- Preferences live in `config/friendsmod.json` alongside the backend URL and last username;
  the session token and control-bridge token still stay in memory only.
