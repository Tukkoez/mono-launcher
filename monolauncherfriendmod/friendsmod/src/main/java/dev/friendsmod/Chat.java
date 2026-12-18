package dev.friendsmod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.text.Text;

/** Prints local-only lines into the chat HUD (thread-safe). */
public final class Chat {
    public static void info(String msg) { print("§b[Friends] §f" + msg); }
    public static void error(String msg) { print("§b[Friends] §c" + msg); }

    public static void print(String legacyFormatted) {
        MinecraftClient mc = MinecraftClient.getInstance();
        mc.execute(() -> mc.inGameHud.getChatHud().addMessage(Text.literal(legacyFormatted)));
    }

    private Chat() { }
}
