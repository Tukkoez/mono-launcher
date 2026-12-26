package dev.friendsmod.ui;

import dev.friendsmod.Hosting;
import dev.friendsmod.Social;
import net.minecraft.client.MinecraftClient;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

final class MonoUtil {
    static boolean requireLogin() {
        if (Social.loggedIn()) return true;
        UiState.notice("Sign in with Google in Mono Launcher, then relaunch to use friends.", true);
        return false;
    }

    static void host(boolean offline) {
        if (!requireLogin()) return;
        String err = Hosting.host(offline);
        if (err != null) UiState.notice(err, true);
        else UiState.notice("Opening your world to friends...", false);
    }

    static void unhost() {
        Hosting.unhost();
        UiState.notice("Stopped hosting your world.", false);
    }

    static void join(String name) {
        String err = Hosting.join(name);
        if (err != null) UiState.notice(err, true);
        else UiState.notice("Joining " + name + "'s world...", false);
    }

    static void applyBoost(boolean apply) {
        String err = apply ? BoostBridge.apply() : BoostBridge.restore();
        if (err == null) UiState.notice(apply ? "Mono Boost applied. Use Restore to undo." : "Settings restored.", false);
        else UiState.notice(err, !err.equals("Nothing to restore."));
    }

    static String initialOf(String name) {
        if (name == null) return "?";
        String trimmed = name.trim();
        return trimmed.isEmpty() ? "?" : trimmed.substring(0, 1).toUpperCase(Locale.ROOT);
    }

    static String humanSize(int bytes) {
        if (bytes >= 1024 * 1024) return String.format(Locale.ROOT, "%.1f MB", bytes / (1024f * 1024f));
        if (bytes >= 1024) return String.format(Locale.ROOT, "%.0f KB", bytes / 1024f);
        return bytes + " B";
    }

    static boolean flagOn(Boolean value) {
        return value == null || value;
    }

    static List<Social.Friend> sortedFriends() {
        List<Social.Friend> list = new ArrayList<>(Social.friends().friends());
        list.sort(Comparator.comparing((Social.Friend f) -> !f.online())
                .thenComparing(f -> f.name() == null ? "" : f.name().toLowerCase(Locale.ROOT)));
        return list;
    }

    static boolean canJoin(Social.Friend f) {
        return f != null && f.online() && f.host() != null && !f.host().isBlank();
    }

    static String lookupName(Social.Friend f) {
        if (f == null) return "";
        return f.minecraftName() != null && !f.minecraftName().isBlank() ? f.minecraftName() : f.name();
    }

    static String friendSubtitle(Social.Friend f) {
        if (canJoin(f)) return "Hosting · " + f.host();
        if (f.online()) return "Online";
        if (f.minecraftName() != null && !f.minecraftName().isBlank() && !f.minecraftName().equalsIgnoreCase(f.name())) {
            return "Offline · " + f.minecraftName();
        }
        return "Offline";
    }

    static void runOnClient(Runnable action) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client != null) client.execute(action);
    }

    private MonoUtil() { }
}
