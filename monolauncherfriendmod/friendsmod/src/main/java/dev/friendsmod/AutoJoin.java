package dev.friendsmod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.TitleScreen;

/** Joins a friend's world once their address arrives, when the launcher passed -Dfriendsmod.autoJoin=&lt;name&gt;. */
final class AutoJoin {
    private static boolean started = false;
    private static boolean attempted = false;
    private static long deadline = 0;

    static void tick() {
        String target = Store.data.autoJoin;
        if (target == null || target.isBlank() || attempted) return;
        if (!Social.loggedIn()) return;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (!started) {
            started = true;
            deadline = System.currentTimeMillis() + 120_000;
        }
        if (System.currentTimeMillis() > deadline) {
            attempted = true;
            Chat.error("Couldn't join " + target + ": they aren't hosting a world right now.");
            return;
        }
        // Wait until no world is loaded and the title screen is ready (or no
        // screen is open). Avoid interrupting a world or a menu the player uses.
        if (mc.world != null) return;
        if (mc.currentScreen != null && !(mc.currentScreen instanceof TitleScreen)) return;
        for (Social.Friend f : Social.friends().friends()) {
            if (!f.name().equalsIgnoreCase(target)) continue;
            if (f.host() == null || f.host().isBlank()) return;
            attempted = true;
            String err = Hosting.join(f.name());
            if (err != null) {
                Chat.error(err);
            } else {
                Chat.info("Joining " + f.name() + "'s world at " + f.host() + "…");
                Store.data.autoJoin = null;
            }
            return;
        }
    }

    private AutoJoin() { }
}
