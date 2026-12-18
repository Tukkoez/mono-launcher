# FriendsMod (Fabric 1.21.1)
Author: Tukkoez

Client mod + tiny backend. No GUI: everything goes through `dev.friendsmod.Social` and `Hosting`
(listeners via `Social.addListener`), so a UI can be layered on top.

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

There are no `/acc register` or `/acc login` password commands.
