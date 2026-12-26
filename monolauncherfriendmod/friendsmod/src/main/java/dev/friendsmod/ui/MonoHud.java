package dev.friendsmod.ui;

import dev.friendsmod.Hosting;
import dev.friendsmod.Social;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.render.RenderTickCounter;

public final class MonoHud implements HudRenderCallback {
    @Override
    public void onHudRender(DrawContext ctx, RenderTickCounter tickCounter) {
        if (!UiConfig.hud()) return;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc == null || mc.player == null || mc.world == null) return;
        if (mc.options.hudHidden) return;
        if (mc.getDebugHud().shouldShowDebugHud()) return;

        boolean signedIn = Social.loggedIn();
        long online = Social.friends().friends().stream().filter(Social.Friend::online).count();
        String detail;
        int detailColor;
        if (!signedIn) {
            detail = "Not signed in";
            detailColor = UiTheme.WARN;
        } else if (Hosting.isHosting()) {
            detail = Hosting.address() != null ? "Hosting " + Hosting.address() : "Hosting...";
            detailColor = UiTheme.accentBright();
        } else {
            detail = online + " online";
            detailColor = UiTheme.MUTED;
        }

        TextRenderer tr = mc.textRenderer;
        int pad = 8;
        int h = 18;
        int monoW = MonoFont.width(tr, "MONO", MonoFont.LOGO);
        int detailW = MonoFont.width(tr, detail, MonoFont.SMALL);
        int w = pad + 8 + monoW + 8 + detailW + pad;
        int sw = ctx.getScaledWindowWidth();
        int sh = ctx.getScaledWindowHeight();
        boolean right = UiConfig.hudRight();
        int x = right ? sw - w - 6 : 6;
        int y = 6;

        int accent = UiTheme.accent();
        int radius = MonoDraw.radiusFor(h / 2);
        MonoDraw.roundRect(ctx, x - 1, y, w + 2, h + 2, radius > 0 ? radius + 1 : 0, 0x33000000);
        MonoDraw.panel(ctx, x, y, w, h, 0xF211171C, 0x33D5DBFF, 8);

        int dotX = x + pad + 2;
        int dotY = y + h / 2;
        MonoDraw.circle(ctx, dotX, dotY, 4, UiTheme.withAlpha(accent, 46));
        MonoDraw.circle(ctx, dotX, dotY, 2, accent);

        int tx = x + pad + 8;
        MonoFont.draw(ctx, tr, "MONO", tx, y + (h - 9) / 2, UiTheme.TEXT, false, MonoFont.LOGO);
        int dx = tx + monoW + 8;
        ctx.fill(dx - 4, y + 5, dx - 3, y + h - 5, 0x33FFFFFF);
        MonoFont.draw(ctx, tr, detail, dx, y + (h - 8) / 2, detailColor, false, MonoFont.SMALL);

        int rowY = y + h + 4;
        if (UiConfig.hudFps()) {
            rowY = pill(ctx, tr, sw, right, rowY, "FPS", String.valueOf(mc.getCurrentFps()), UiTheme.TEXT) + 3;
        }
        if (UiConfig.hudCoords()) {
            var pos = mc.player.getBlockPos();
            String coords = pos.getX() + " " + pos.getY() + " " + pos.getZ();
            rowY = pill(ctx, tr, sw, right, rowY, "XYZ", coords, UiTheme.TEXT) + 3;
        }
        if (UiConfig.hudPing()) {
            int ping = 0;
            try {
                if (mc.player.networkHandler != null) {
                    PlayerListEntry entry = mc.player.networkHandler.getPlayerListEntry(mc.player.getUuid());
                    if (entry != null) ping = Math.max(0, entry.getLatency());
                }
            } catch (Throwable ignored) { }
            int pingColor = ping <= 80 ? UiTheme.SUCCESS : (ping <= 180 ? UiTheme.WARN : UiTheme.DANGER);
            pill(ctx, tr, sw, right, rowY, "PING", ping + " ms", pingColor);
        }
        if (UiConfig.hudKeys()) renderKeystrokes(ctx, tr, mc, sh);
    }

    private static int pill(DrawContext ctx, TextRenderer tr, int sw, boolean right, int y, String label, String value, int valueColor) {
        int pad = 6;
        int h = 14;
        int lw = MonoFont.width(tr, label, MonoFont.SMALL);
        int vw = MonoFont.width(tr, value, MonoFont.SMALL);
        int w = pad + lw + 5 + vw + pad;
        int x = right ? sw - w - 6 : 6;
        int r = MonoDraw.radiusFor(5);
        MonoDraw.roundRect(ctx, x, y + 1, w, h, r, 0x26000000);
        MonoDraw.panel(ctx, x, y, w, h, 0xE6141B21, 0x2ED5DBFF, 5);
        MonoFont.draw(ctx, tr, label, x + pad, y + (h - 7) / 2, UiTheme.accentBright(), false, MonoFont.SMALL);
        int vx = x + pad + lw + 5;
        MonoFont.draw(ctx, tr, value, vx, y + (h - 7) / 2, valueColor, false, MonoFont.SMALL);
        return y + h;
    }

    private static void renderKeystrokes(DrawContext ctx, TextRenderer tr, MinecraftClient mc, int sh) {
        int key = 14;
        int gap = 2;
        int totalW = key * 3 + gap * 2;
        int x = 6;
        int y = sh - (key * 2 + gap + 10 + 4) - 4;
        boolean forward = mc.options.forwardKey.isPressed();
        boolean left = mc.options.leftKey.isPressed();
        boolean back = mc.options.backKey.isPressed();
        boolean right = mc.options.rightKey.isPressed();
        boolean jump = mc.options.jumpKey.isPressed();

        key(ctx, tr, x + key + gap, y, key, key, "W", forward);
        key(ctx, tr, x, y + key + gap, key, key, "A", left);
        key(ctx, tr, x + key + gap, y + key + gap, key, key, "S", back);
        key(ctx, tr, x + (key + gap) * 2, y + key + gap, key, key, "D", right);
        key(ctx, tr, x, y + (key + gap) * 2, totalW, 10, "SPACE", jump);
    }

    private static void key(DrawContext ctx, TextRenderer tr, int x, int y, int w, int h, String label, boolean active) {
        int r = MonoDraw.radiusFor(4);
        if (active) {
            MonoDraw.panel(ctx, x, y, w, h, UiTheme.accent(), UiTheme.accentBorder(), 4);
            MonoFont.centered(ctx, tr, label, x + w / 2, y + (h - 7) / 2, UiTheme.onAccent(), MonoFont.SMALL);
        } else {
            MonoDraw.roundRect(ctx, x, y + 1, w, h, r, 0x26000000);
            MonoDraw.panel(ctx, x, y, w, h, 0xE6192229, 0x2ED5DBFF, 4);
            MonoFont.centered(ctx, tr, label, x + w / 2, y + (h - 7) / 2, UiTheme.MUTED, MonoFont.SMALL);
        }
    }
}
