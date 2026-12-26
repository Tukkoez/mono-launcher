package dev.friendsmod.ui;

import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import dev.friendsmod.Store;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

import java.util.ArrayList;
import java.util.List;

final class MonoBoostPage implements MonoPage {
    private final MonoScreen host;
    private TextRenderer tr() { return host.font(); }
    private int section = 0;
    private long logoutConfirmUntil = 0;

    MonoBoostPage(MonoScreen host) {
        this.host = host;
    }

    @Override public String title() { return "Boost"; }
    @Override public String subtitle() { return "Performance preset"; }
    @Override public String searchPlaceholder() { return "Search..."; }
    @Override public List<MonoInput> inputs() { return List.of(); }

    @Override
    public void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w) {
        int cx = x;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "Preset", section == 0, () -> section = 0) + 4;
        host.chip(ctx, mouseX, mouseY, cx, y, "Account", section == 1, () -> section = 1);
    }

    @Override
    public void onDeactivated() {
        logoutConfirmUntil = 0;
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        if (section == 0) renderPreset(ctx, mouseX, mouseY, x, y, w, bottom);
        else renderAccount(ctx, mouseX, mouseY, x, y, w, bottom);
    }

    private void renderPreset(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 210;
        boolean available = BoostBridge.available();
        int pad = compact ? 8 : 10;
        int titleH = 11;
        List<String> desc = MonoDraw.wrap(tr(),
                available ? "High-distance FPS preset. Applies tuned video settings and remembers your originals."
                        : "Mono Optimise isn't loaded in this instance, so the preset is unavailable.",
                w - 20);
        if (desc.size() > 2) desc = new ArrayList<>(desc.subList(0, 2));
        int btnH = compact ? 18 : 21;
        int cardH = pad + titleH + 3 + desc.size() * 10 + 5 + btnH + pad;
        MonoDraw.panel(ctx, x, y, w, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        MonoDraw.roundRect(ctx, x + 2, y + 10, 2, cardH - 20, 1, UiTheme.accent());
        MonoDraw.icon(ctx, tr(), "bolt", x + 10, y + pad + 1, UiTheme.accentBright(), MonoFont.ICONS);
        MonoFont.draw(ctx, tr(), "Mono Boost", x + 24, y + pad + 1, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
        String state = available ? "READY" : "OFFLINE";
        int sw = MonoFont.width(tr(), state, MonoFont.SMALL) + 14;
        int sx = x + w - sw - 8;
        int sy = y + pad - 1;
        if (w > 180) {
            MonoDraw.panel(ctx, sx, sy, sw, 13, available ? UiTheme.accentSoft() : UiTheme.INPUT_BG,
                    available ? UiTheme.accentBorder() : UiTheme.BORDER, 6);
            MonoDraw.textCentered(ctx, tr(), state, sx + sw / 2, sy + 3,
                    available ? UiTheme.accentBright() : UiTheme.FAINT, false);
        }
        int cur = y + pad + titleH + 3;
        for (String line : desc) {
            MonoFont.draw(ctx, tr(), line, x + 10, cur, UiTheme.MUTED, false, MonoFont.REGULAR);
            cur += 10;
        }
        cur += 2;
        int bw = (w - 25) / 2;
        host.button(ctx, mouseX, mouseY, x + 10, cur, bw, btnH, "Apply boost", MonoDraw.Style.PRIMARY,
                available, () -> MonoUtil.applyBoost(true));
        host.button(ctx, mouseX, mouseY, x + 15 + bw, cur, w - 15 - bw - 10, btnH, "Restore",
                MonoDraw.Style.SECONDARY, available, () -> MonoUtil.applyBoost(false));

        int statsY = y + cardH + 6;
        int statH = compact ? 28 : 33;
        if (statsY + statH <= bottom) {
            var mc = MinecraftClient.getInstance();
            String render = "?";
            String sim = "?";
            String fps = "?";
            if (mc != null && mc.options != null) {
                render = String.valueOf(mc.options.getViewDistance().getValue());
                sim = String.valueOf(mc.options.getSimulationDistance().getValue());
                fps = String.valueOf(mc.options.getMaxFps().getValue());
            }
            String[][] stats = {{"RENDER", render}, {"SIM", sim}, {"MAX FPS", fps}};
            int gap = 4;
            int tileW = (w - gap * 2) / 3;
            for (int i = 0; i < stats.length; i++) {
                int tx = x + i * (tileW + gap);
                MonoDraw.panel(ctx, tx, statsY, tileW, statH, UiTheme.CARD_BG, UiTheme.BORDER, 6);
                MonoFont.draw(ctx, tr(), stats[i][0], tx + 7, statsY + 5, UiTheme.FAINT, false, MonoFont.SMALL);
                MonoFont.draw(ctx, tr(), stats[i][1], tx + 7, statsY + 15, UiTheme.TEXT, false, MonoFont.MEDIUM);
            }
        }

        int noteY = statsY + statH + 7;
        int noteH = bottom - noteY;
        if (noteH >= 30) {
            MonoDraw.panel(ctx, x, noteY, w, noteH, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
            String note = available
                    ? "Your original video settings are saved before the preset is applied and restored when you press Restore."
                    : "Launch this instance through Mono with Mono Optimise enabled to unlock the boost preset.";
            int ny = noteY + 8;
            for (String line : MonoDraw.wrap(tr(), note, w - 18)) {
                if (ny + 8 > noteY + noteH - 5) break;
                MonoFont.draw(ctx, tr(), line, x + 9, ny, UiTheme.MUTED, false, MonoFont.REGULAR);
                ny += 10;
            }
        }
    }

    private void renderAccount(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 210;
        MonoFont.draw(ctx, tr(), "ACCOUNT", x, y, UiTheme.FAINT, false, MonoFont.SMALL);
        int cur = y + 12;
        boolean signedIn = Social.loggedIn();
        String user = signedIn ? Social.username() : null;
        String mc = Store.data.minecraftName != null && !Store.data.minecraftName.isBlank()
                ? Store.data.minecraftName : user;
        String backend = Store.data.backendUrl == null ? "" : Store.data.backendUrl.replaceFirst("^https?://", "");

        if (user == null || user.isBlank()) {
            int cardH = Math.min(Math.max(50, bottom - cur), compact ? 66 : 82);
            MonoDraw.panel(ctx, x, cur, w, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 9);
            MonoDraw.icon(ctx, tr(), "users", x + 12, cur + 12, UiTheme.WARN, MonoFont.ICONS);
            MonoFont.draw(ctx, tr(), "Not signed in", x + 28, cur + 12, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            int ly = cur + 26;
            List<String> lines = MonoDraw.wrap(tr(),
                    "Open Mono Launcher and sign in with Google. Launch this instance from Mono to connect friends, hosting and account sync.",
                    w - 24);
            for (String line : lines) {
                if (ly + 8 > cur + cardH - 6) break;
                MonoFont.draw(ctx, tr(), line, x + 12, ly, UiTheme.MUTED, false, MonoFont.REGULAR);
                ly += 10;
            }
            cur += cardH + 6;
            if (cur + 26 <= bottom) {
                renderInfoRow(ctx, x, cur, w, "Backend", "Friends and account service", backend);
            }
            return;
        }

        int cardH = compact ? 44 : 50;
        MonoDraw.panel(ctx, x, cur, w, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 9);
        MonoDraw.roundRect(ctx, x + 2, cur + 10, 2, cardH - 20, 1, UiTheme.accent());
        SkinManager.Preview preview = SkinManager.displayPreview();
        int avatar = compact ? 22 : 26;
        int avX = x + 11;
        int avY = cur + (cardH - avatar) / 2;
        MonoDraw.playerFace(ctx, tr(), preview.texture(), avX, avY, avatar, MonoUtil.initialOf(user),
                UiTheme.accentSoft(), UiTheme.accentBorder(), UiTheme.accentBright());
        MonoDraw.circle(ctx, avX + avatar - 2, avY + avatar - 2, 3, UiTheme.CARD_BG);
        MonoDraw.circle(ctx, avX + avatar - 2, avY + avatar - 2, 2, UiTheme.SUCCESS);
        int tx = avX + avatar + 9;
        int logoutW = 52;
        int logoutH = 18;
        int textW = Math.max(20, x + w - logoutW - 18 - tx);
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), user, textW, MonoFont.SEMIBOLD), tx, cur + (compact ? 8 : 10), UiTheme.TEXT, false, MonoFont.SEMIBOLD);
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), "Google account · Minecraft " + mc, textW, MonoFont.SMALL_REGULAR), tx, cur + (compact ? 20 : 24), UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        boolean confirm = System.currentTimeMillis() < logoutConfirmUntil;
        host.button(ctx, mouseX, mouseY, x + w - logoutW - 10, cur + (cardH - logoutH) / 2, logoutW, logoutH,
                confirm ? "Sure?" : "Log out", confirm ? MonoDraw.Style.DANGER : MonoDraw.Style.SECONDARY,
                true, this::logout);
        cur += cardH + 6;

        int rowH = compact ? 24 : 28;
        if (cur + rowH <= bottom) {
            renderInfoRow(ctx, x, cur, w, "Minecraft name", "Displayed to friends in-game", mc == null ? "—" : mc);
            cur += rowH + 4;
        }
        if (cur + rowH <= bottom) {
            renderInfoRow(ctx, x, cur, w, "Backend", "Friends, messages and hosting service", backend);
            cur += rowH + 4;
        }
        if (cur + rowH <= bottom) {
            renderInfoRow(ctx, x, cur, w, "Session", "Kept in memory only for this game run", "Protected");
        }
    }

    private void renderInfoRow(DrawContext ctx, int x, int y, int w, String title, String subtitle, String value) {
        int h = 28;
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.CARD_BG, UiTheme.BORDER, 7);
        MonoFont.draw(ctx, tr(), title, x + 9, y + 5, UiTheme.TEXT, false, MonoFont.MEDIUM);
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), subtitle, w - 18, MonoFont.SMALL_REGULAR), x + 9, y + 15, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        int vw = Math.min(MonoFont.width(tr(), value == null ? "" : value, MonoFont.SMALL), Math.max(30, w / 2 - 8));
        String shown = MonoDraw.truncate(tr(), value == null ? "—" : value, vw, MonoFont.SMALL);
        MonoFont.draw(ctx, tr(), shown, x + w - 9 - MonoFont.width(tr(), shown, MonoFont.SMALL), y + (h - 8) / 2, UiTheme.accentBright(), false, MonoFont.SMALL);
    }

    private void logout() {
        long now = System.currentTimeMillis();
        if (now >= logoutConfirmUntil) {
            logoutConfirmUntil = now + 3500;
            UiState.notice("Click log out again to confirm.", false);
            return;
        }
        logoutConfirmUntil = 0;
        Social.logout().whenComplete((v, e) -> MonoUtil.runOnClient(() ->
                UiState.notice("Signed out. Sign in with Google in Mono Launcher to reconnect.", false)));
    }
}
