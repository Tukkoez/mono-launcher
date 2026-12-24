package dev.friendsmod.ui;

import dev.friendsmod.Store;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;

/** Wires the keybind, HUD and first-run setup into the client. */
public final class MonoUi {
    private static KeyBinding menuKey;
    private static boolean introShown = false;

    public static void init() {
        menuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.friendsmod.menu", InputUtil.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, "key.categories.friendsmod"));
        ClientTickEvents.END_CLIENT_TICK.register(MonoUi::tick);
        HudRenderCallback.EVENT.register(new MonoHud());
    }

    private static void tick(MinecraftClient client) {
        if (client == null) return;
        if (menuKey != null) {
            while (menuKey.wasPressed()) {
                Screen cur = client.currentScreen;
                if (cur == null) {
                    client.setScreen(new MonoScreen(null));
                } else if (cur instanceof MonoScreen) {
                    cur.close();
                } else if (cur instanceof TitleScreen) {
                    client.setScreen(new MonoScreen(cur));
                }
            }
        }
        if (!Store.data.uiIntroDone && !introShown && client.currentScreen instanceof TitleScreen) {
            introShown = true;
            client.setScreen(new MonoIntroScreen(client.currentScreen));
        }
    }

    /** Opens the Mono menu from the title screen when its keybind is pressed. */
    public static boolean handleTitleKeyPressed(int keyCode, int scanCode) {
        if (menuKey == null || !menuKey.matchesKey(keyCode, scanCode)) return false;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc == null) return false;
        Screen cur = mc.currentScreen;
        if (!(cur instanceof TitleScreen)) return false;
        mc.setScreen(new MonoScreen(cur));
        return true;
    }

    public static void openMenu() {
        MinecraftClient mc = MinecraftClient.getInstance();
        mc.execute(() -> {
            Screen cur = mc.currentScreen;
            if (cur instanceof MonoScreen) return;
            Screen parent = cur instanceof TitleScreen ? cur : null;
            mc.setScreen(new MonoScreen(parent));
        });
    }

    public static void openIntro() {
        MinecraftClient mc = MinecraftClient.getInstance();
        mc.execute(() -> {
            Screen cur = mc.currentScreen;
            if (cur instanceof MonoIntroScreen) return;
            introShown = true;
            mc.setScreen(new MonoIntroScreen(cur));
        });
    }

    public static String keyName() {
        if (menuKey == null) return "Right Shift";
        try {
            String name = menuKey.getBoundKeyLocalizedText().getString();
            return name == null || name.isBlank() ? "Right Shift" : name;
        } catch (Throwable t) {
            return "Right Shift";
        }
    }

    private MonoUi() { }
}
