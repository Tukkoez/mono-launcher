package dev.friendsmod.ui;

import dev.friendsmod.Hosting;
import dev.friendsmod.Social;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.render.RenderTickCounter;

/** Mono frosted-glass HUD widgets: Mono status, FPS, coordinates, ping and keystrokes. */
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
        int monoW = tr.getWidth("MONO");
        int detailW = tr.getWidth(detail);
        int w = pad + 8 + monoW + 8 + detailW + pad;
        int sw = ctx.getScaledWindowWidth();
        int sh = ctx.getScaledWindowHeight();
        boolean right = UiConfig.hudRight();
        int x = right ? sw - w - 6 : 6;
        int y = 6;

        int accent = UiTheme.accent();
        int radius = UiConfig.rounded() ? h / 2 : 0;
        // Compact drop shadow, then a dark glass pill (the HUD has no blurred world behind it).
        UiDraw.roundRect(ctx, x - 1, y, w + 2, h + 2, radius > 0 ? radius + 1 : 0, 0x33000000);
        UiDraw.drawGlassRect(ctx, x, y, w, h, radius, 0xE61A1A1D, 0xDB0E0E10, 0x52FFFFFF, true);

        // Accent halo + status dot.
        int dotX = x + pad + 2;
        int dotY = y + h / 2;
        UiDraw.circle(ctx, dotX, dotY, 4, UiTheme.withAlpha(accent, 46));
        UiDraw.circle(ctx, dotX, dotY, 2, accent);

        int tx = x + pad + 8;
        ctx.drawText(tr, "MONO", tx, y + (h - 8) / 2, UiTheme.TEXT, false);
        int dx = tx + monoW + 8;
        ctx.fill(dx - 4, y + 5, dx - 3, y + h - 5, 0x33FFFFFF);
        ctx.drawText(tr, detail, dx, y + (h - 8) / 2, detailColor, false);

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
            PlayerListEntry entry = mc.player.networkHandler.getPlayerListEntry(mc.player.getUuid());
            if (entry != null) ping = Math.max(0, entry.getLatency());
            int pingColor = ping <= 80 ? UiTheme.SUCCESS : (ping <= 180 ? UiTheme.WARN : UiTheme.DANGER);
            pill(ctx, tr, sw, right, rowY, "PING", ping + " ms", pingColor);
        }
        if (UiConfig.hudKeys()) renderKeystrokes(ctx, tr, mc, sh);
    }

    /** Draws a compact glass stat pill, right- or left-aligned, returning the pill's bottom y. */
    private static int pill(DrawContext ctx, TextRenderer tr, int sw, boolean right, int y, String label, String value, int valueColor) {
        int pad = 6;
        int h = 14;
        int lw = tr.getWidth(label);
        int vw = tr.getWidth(value);
        int w = pad + lw + 5 + vw + pad;
        int x = right ? sw - w - 6 : 6;
        int r = UiConfig.rounded() ? 5 : 0;
        UiDraw.roundRect(ctx, x, y + 1, w, h, r, 0x26000000);
        UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xD6202023, 0xD0141416, 0x30FFFFFF, false);
        ctx.drawText(tr, label, x + pad, y + (h - 8) / 2, UiTheme.accentBright(), false);
        int vx = x + pad + lw + 5;
        ctx.drawText(tr, value, vx, y + (h - 8) / 2, valueColor, false);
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
        int r = UiConfig.rounded() ? 4 : 0;
        if (active) {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r,
                    UiTheme.lighten(UiTheme.accent(), 0.18f), UiTheme.accent(), UiTheme.accentBorder(), true);
            int fg = UiTheme.onAccent();
            ctx.drawText(tr, label, x + (w - tr.getWidth(label)) / 2, y + (h - 8) / 2, fg, false);
        } else {
            UiDraw.roundRect(ctx, x, y + 1, w, h, r, 0x26000000);
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xD61C2128, 0xD012161B, 0x30FFFFFF, false);
            ctx.drawText(tr, label, x + (w - tr.getWidth(label)) / 2, y + (h - 8) / 2, UiTheme.MUTED, false);
        }
    }
}
