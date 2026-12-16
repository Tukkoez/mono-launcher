package app.mono;

import net.fabricmc.api.ClientModInitializer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.text.Text;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Mono's single first-party client mod. It is only functional when launched by
 * Mono Launcher with a signed-in hosted Mono Account: the launcher injects a
 * short-lived, account-bound token into the JVM and the mod verifies it with
 * the Mono service before enabling friends, chat, world hosting or tweaks.
 */
public final class MonoMod implements ClientModInitializer {
    public static final String VERSION = "0.3.0";
    public static final String PREFIX = "[Mono] ";
    public static final Logger LOGGER = LoggerFactory.getLogger("Mono");

    public static MonoApi api;
    public static MonoWorld world;
    public static MonoBridge bridge;
    public static volatile boolean licensed;
    public static volatile String licenseError = "Sign in to Mono Launcher to unlock Mono features.";

    @Override
    public void onInitializeClient() {
        api = new MonoApi();
        world = new MonoWorld();
        bridge = new MonoBridge();
        bridge.start();

        String joinCode = System.getProperty("mono.joinCode", "").trim();
        if (!api.hasToken()) {
            licensed = false;
            licenseError = "Mono features require launching Minecraft through Mono Launcher with a signed-in Mono Account.";
            LOGGER.info("Mono mod loaded without a Mono Launcher session; features are disabled.");
            return;
        }

        api.verify().whenComplete((ok, error) -> {
            if (error != null || !Boolean.TRUE.equals(ok)) {
                licensed = false;
                licenseError = error != null && error.getMessage() != null
                    ? error.getMessage()
                    : "This Mono session is invalid or expired. Reopen Mono Launcher and try again.";
                LOGGER.warn("Mono session verification failed: {}", licenseError);
                return;
            }
            licensed = true;
            licenseError = "";
            LOGGER.info("Mono session verified for {}", System.getProperty("mono.username", "player"));
            notifyPlayer("Mono connected. Press F8 for friends and chat, or use /mono host.");
            api.friends().thenAccept(MonoSkins::setFriends).exceptionally(err -> null);
            if (!joinCode.isEmpty()) {
                world.join(joinCode).whenComplete((code, err) -> {
                    if (err != null) notifyPlayer("Could not join friend's world: " + rootMessage(err));
                });
            }
        });
    }

    /** Runs a message on the client thread as a normal chat/system line. */
    public static void notifyPlayer(String message) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) return;
        client.execute(() -> {
            if (client.player != null) {
                client.player.sendMessage(Text.literal(PREFIX + message), false);
            } else if (client.inGameHud != null) {
                client.inGameHud.getChatHud().addMessage(Text.literal(PREFIX + message));
            }
        });
    }

    public static String rootMessage(Throwable error) {
        Throwable cause = error;
        String message = null;
        while (cause != null) {
            if (cause.getMessage() != null && !cause.getMessage().isBlank()) message = cause.getMessage();
            cause = cause.getCause();
        }
        return message != null ? message : "Unexpected Mono error";
    }
}
