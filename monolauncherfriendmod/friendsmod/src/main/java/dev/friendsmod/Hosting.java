package dev.friendsmod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.multiplayer.ConnectScreen;
import net.minecraft.client.network.ServerAddress;
import net.minecraft.client.network.ServerInfo;
import net.minecraft.server.integrated.IntegratedServer;
import net.minecraft.util.NetworkUtils;
import net.minecraft.world.GameMode;

import java.util.concurrent.CompletableFuture;

/** Open your current singleplayer world to friends, and join theirs. Call on the client thread. */
public final class Hosting {
    /** Read by MinecraftServerMixin. When true the opened world accepts offline-mode (non-Mojang-session) players. */
    public static volatile boolean offlineMode = false;

    private static volatile String address;
    private static volatile CompletableFuture<String> pendingPublish;
    private static volatile boolean joining = false;
    private static volatile long joiningUntil = 0;

    public static boolean isHosting() { return address != null; }

    public static String address() { return address; }

    public static boolean isJoining() {
        return joining && System.currentTimeMillis() < joiningUntil;
    }

    /** Opens the current world and publishes its address. Returns an error message or null on success. */
    public static String host(boolean offline) {
        MinecraftClient mc = MinecraftClient.getInstance();
        IntegratedServer server = mc.getServer();
        if (server == null) return "Open a singleplayer world first.";
        if (server.isRemote()) return "Your world is already open.";
        if (!Social.loggedIn()) return "Sign in with Google in Mono Launcher and launch through Mono first.";

        offlineMode = offline;
        int port = NetworkUtils.findLocalPort();
        if (!server.openToLan(GameMode.SURVIVAL, false, port)) {
            offlineMode = false;
            return "Couldn't open the world to LAN.";
        }
        address = null;
        CompletableFuture<String> publish = Social.publishHost(port);
        pendingPublish = publish;
        publish.whenComplete((addr, err) -> {
            if (err != null) {
                if (pendingPublish == publish) pendingPublish = null;
                Chat.error("World is open locally on port " + port + " but publishing failed: " + Api.describe(err));
            } else {
                address = addr;
                Chat.info("World open at " + addr + " — friends join from their Friends page. Forward TCP port " + port + " on your router if they can't connect.");
            }
        });
        return null;
    }

    /** Client-thread wrapper used by the launcher control bridge; completes with the published address. */
    public static CompletableFuture<String> hostAsync(boolean offline) {
        CompletableFuture<String> out = new CompletableFuture<>();
        MinecraftClient mc = MinecraftClient.getInstance();
        mc.execute(() -> {
            String err = host(offline);
            if (err != null) {
                out.completeExceptionally(new IllegalArgumentException(err));
                return;
            }
            CompletableFuture<String> publish = pendingPublish;
            if (publish == null) {
                out.completeExceptionally(new IllegalStateException("Publishing did not start."));
                return;
            }
            publish.whenComplete((addr, e) -> {
                if (e != null) out.completeExceptionally(e);
                else out.complete(addr);
            });
        });
        return out;
    }

    public static void unhost() {
        offlineMode = false;
        address = null;
        pendingPublish = null;
        Social.unpublishHost();
    }

    /** Joins a friend's published world. Returns an error message or null if the connection started. */
    public static String join(String friendName) {
        MinecraftClient mc = MinecraftClient.getInstance();
        for (Social.Friend f : Social.friends().friends()) {
            if (!f.name().equalsIgnoreCase(friendName)) continue;
            if (f.host() == null || f.host().isBlank()) return f.name() + " isn't hosting right now.";
            joining = true;
            joiningUntil = System.currentTimeMillis() + 60_000;
            if (mc.world != null) mc.disconnect();
            ServerInfo info = new ServerInfo(f.name() + "'s world", f.host(), ServerInfo.ServerType.OTHER);
            ConnectScreen.connect(mc.currentScreen, mc, ServerAddress.parse(f.host()), info, false, null);
            return null;
        }
        return "No friend named " + friendName + " is online and hosting.";
    }

    /** Called each client tick to clear the joining flag once a world loads or the attempt times out. */
    public static void tick() {
        if (joining && (MinecraftClient.getInstance().world != null || System.currentTimeMillis() >= joiningUntil)) {
            joining = false;
            joiningUntil = 0;
        }
    }

    private Hosting() { }
}
