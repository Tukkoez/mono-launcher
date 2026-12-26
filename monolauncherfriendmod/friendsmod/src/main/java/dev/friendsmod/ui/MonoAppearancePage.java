package dev.friendsmod.ui;

import dev.friendsmod.Store;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class MonoAppearancePage implements MonoPage {
    private final MonoScreen host;
    private TextRenderer tr() { return host.font(); }
    private int section = 0;
    private boolean draggingDim = false;
    private int dimSliderX = 0;
    private int dimSliderY = 0;
    private int dimSliderW = 0;
    private boolean sliderVisible = false;

    MonoAppearancePage(MonoScreen host) {
        this.host = host;
    }

    @Override public String title() { return "Appearance"; }
    @Override public String subtitle() { return "Theme, layout & HUD"; }
    @Override public String searchPlaceholder() { return "Search settings..."; }
    @Override public List<MonoInput> inputs() { return List.of(); }

    @Override
    public void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w) {
        int cx = x;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "General", section == 0, () -> section = 0) + 4;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "Interface", section == 1, () -> section = 1) + 4;
        host.chip(ctx, mouseX, mouseY, cx, y, "HUD", section == 2, () -> section = 2);
    }

    @Override
    public void onDeactivated() {
        if (draggingDim) {
            draggingDim = false;
            Store.save();
        }
    }

    @Override
    public void onScreenClosed() {
        draggingDim = false;
        Store.save();
    }

    private void applyDimFromMouse(double mouseX) {
        if (dimSliderW <= 0) return;
        float p = (float) ((mouseX - dimSliderX) / (double) dimSliderW);
        p = Math.max(0f, Math.min(1f, p));
        UiConfig.setDimValue(Math.round(30 + p * 60));
    }

    @Override
    public boolean mousePressed(double mx, double my) {
        if (section == 1 && sliderVisible && dimSliderW > 0
                && host.hoveredAt(mx, my, dimSliderX, dimSliderY - 5, dimSliderW, 18)) {
            draggingDim = true;
            applyDimFromMouse(mx);
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseDragged(double mx, double my, double dx, double dy) {
        if (!draggingDim) return false;
        applyDimFromMouse(mx);
        return true;
    }

    @Override
    public void mouseReleased() {
        if (draggingDim) {
            draggingDim = false;
            Store.save();
        }
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        dimSliderW = 0;
        sliderVisible = false;
        if (section == 0) renderGeneral(ctx, mouseX, mouseY, x, y, w, bottom);
        else if (section == 1) renderInterface(ctx, mouseX, mouseY, x, y, w, bottom);
        else renderHud(ctx, mouseX, mouseY, x, y, w, bottom);
    }

    private void renderGeneral(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 245;
        int labelH = compact ? 10 : 11;
        int gap = compact ? 4 : 6;
        int cur = y;

        MonoFont.draw(ctx, tr(), "THEME", x, cur, UiTheme.FAINT, false, MonoFont.SMALL);
        cur += labelH;
        UiConfig.Theme theme = UiConfig.theme();
        UiConfig.Theme[] themes = UiConfig.Theme.values();
        int themeH = compact ? 29 : 36;
        int themeGap = 5;
        int themeW = (w - themeGap * (themes.length - 1)) / themes.length;
        for (int i = 0; i < themes.length; i++) {
            UiConfig.Theme t = themes[i];
            int tx = x + i * (themeW + themeGap);
            int tw = i == themes.length - 1 ? w - i * (themeW + themeGap) : themeW;
            boolean selected = t == theme;
            boolean hov = host.hoveredAt(mouseX, mouseY, tx, cur, tw, themeH);
            MonoDraw.panel(ctx, tx, cur, tw, themeH,
                    selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG),
                    selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER), 7);
            int swatch = compact ? 16 : 20;
            int sx = tx + 7;
            int sy = cur + (themeH - swatch) / 2;
            int swatchBg = t == UiConfig.Theme.MONOGLASS ? 0xD91B1B20 : 0xF0141418;
            MonoDraw.drawGlassRect(ctx, sx, sy, swatch, swatch, MonoDraw.radiusFor(4),
                    UiTheme.withAlpha(swatchBg, 0xD0), UiTheme.withAlpha(swatchBg, 0xFF),
                    UiTheme.BORDER_STRONG, false);
            MonoDraw.roundRect(ctx, sx + 4, sy + swatch - 6, swatch - 8, 2, 1, UiTheme.accent());
            int txText = sx + swatch + 7;
            int textW = Math.max(16, tx + tw - txText - 6);
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), t.label, textW), txText, compact ? cur + (themeH - 8) / 2 : cur + 6, selected ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.MEDIUM);
            if (!compact) {
                MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), t.detail, textW), txText, cur + 18, UiTheme.FAINT, false, MonoFont.SMALL);
            }
            host.hit(tx, cur, tw, themeH, () -> {
                UiConfig.setTheme(t);
                UiState.notice("Theme set to " + t.label + ".", false);
            });
        }
        cur += themeH + gap;

        MonoFont.draw(ctx, tr(), "ACCENT", x, cur, UiTheme.FAINT, false, MonoFont.SMALL);
        cur += labelH;
        UiConfig.Accent current = UiConfig.accent();
        UiConfig.Accent[] accents = UiConfig.Accent.values();
        int cols = Math.min(4, accents.length);
        int rows = (accents.length + cols - 1) / cols;
        int tileGap = 4;
        int tileH = compact ? 19 : 22;
        int tileW = (w - tileGap * (cols - 1)) / cols;
        for (int i = 0; i < accents.length; i++) {
            UiConfig.Accent a = accents[i];
            int col = i % cols;
            int row = i / cols;
            int ax = x + col * (tileW + tileGap);
            int ay = cur + row * (tileH + tileGap);
            boolean selected = a == current;
            boolean hov = host.hoveredAt(mouseX, mouseY, ax, ay, tileW, tileH);
            MonoDraw.panel(ctx, ax, ay, tileW, tileH,
                    selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG),
                    selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER), 6);
            MonoDraw.circle(ctx, ax + 10, ay + tileH / 2, 3, a.color);
            String label = tileW >= 74 ? a.label : a.shortLabel;
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), label, tileW - 20, MonoFont.MEDIUM), ax + 17, ay + (tileH - 8) / 2, selected ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.MEDIUM);
            host.hit(ax, ay, tileW, tileH, () -> {
                UiConfig.setAccent(a);
                UiState.notice("Accent set to " + a.label + ".", false);
            });
        }
        cur += rows * tileH + (rows - 1) * tileGap + gap;

        int replayH = compact ? 19 : 22;
        int replayY = bottom - replayH;
        int previewAvail = replayY - 4 - cur;
        if (previewAvail >= 26) {
            MonoFont.draw(ctx, tr(), "LIVE PREVIEW", x, cur, UiTheme.FAINT, false, MonoFont.SMALL);
            cur += labelH;
            int previewH = Math.min(compact ? 36 : 50, replayY - 4 - cur);
            if (previewH >= 22) {
                MonoDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
                MonoDraw.mockPreview(ctx, x + 4, cur + 3, w - 8, previewH - 6);
            }
        }
        host.button(ctx, mouseX, mouseY, x, replayY, w, replayH, "Replay welcome", MonoDraw.Style.SECONDARY, true,
                () -> host.openScreen(new MonoWelcomeScreen(host)));
    }

    private void renderInterface(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 240;
        int labelH = compact ? 10 : 11;
        int gap = compact ? 3 : 4;
        int rowH = compact ? 24 : 30;
        int cur = y;

        MonoFont.draw(ctx, tr(), "INTERFACE", x, cur, UiTheme.FAINT, false, MonoFont.SMALL);
        cur += labelH;

        int dimH = compact ? 32 : 38;
        MonoDraw.panel(ctx, x, cur, w, dimH, UiTheme.CARD_BG, UiTheme.BORDER, 7);
        MonoFont.draw(ctx, tr(), "Backdrop dim", x + 9, cur + 5, UiTheme.TEXT, false, MonoFont.MEDIUM);
        if (dimH >= 34) {
            MonoFont.draw(ctx, tr(), "Darken the blurred scene behind Mono", x + 9, cur + 15, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        }
        String pct = UiConfig.dim() + "%";
        MonoFont.draw(ctx, tr(), pct, x + w - 9 - MonoFont.width(tr(), pct, MonoFont.SMALL), cur + 5, UiTheme.accentBright(), false, MonoFont.SMALL);
        int trackX = x + 10;
        int trackW = w - 20;
        int trackY = cur + dimH - (compact ? 9 : 10);
        sliderVisible = true;
        dimSliderX = trackX;
        dimSliderY = trackY;
        dimSliderW = trackW;
        float p = (UiConfig.dim() - 30) / 60f;
        MonoDraw.slider(ctx, trackX, trackY, trackW, p,
                host.hoveredAt(mouseX, mouseY, trackX, trackY - 5, trackW, 18));
        cur += dimH + gap;

        host.toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Frosted blur",
                "Blur the world behind glass menus", UiConfig.blur(), true, () -> {
                    UiConfig.setBlur(!UiConfig.blur());
                    UiState.notice(UiConfig.blur() ? "Backdrop blur on." : "Backdrop blur off.", false);
                });
        cur += rowH + gap;
        host.toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Rounded panels",
                "Soft corners on cards, inputs and buttons", UiConfig.rounded(), true, () -> {
                    UiConfig.setRounded(!UiConfig.rounded());
                    UiState.notice(UiConfig.rounded() ? "Rounded panels on." : "Square panels on.", false);
                });
        cur += rowH + gap;

        MonoDraw.panel(ctx, x, cur, w, rowH, UiTheme.CARD_BG, UiTheme.BORDER, 7);
        if (rowH >= 26) {
            MonoFont.draw(ctx, tr(), "Welcome tour", x + 9, cur + 5, UiTheme.TEXT, false, MonoFont.MEDIUM);
            MonoFont.draw(ctx, tr(), "Replay the first-run setup", x + 9, cur + 15, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, tr(), "Welcome tour", x + 9, cur + (rowH - 8) / 2, UiTheme.TEXT, false, MonoFont.MEDIUM);
        }
        int replayW = 48;
        host.button(ctx, mouseX, mouseY, x + w - replayW - 7, cur + (rowH - 17) / 2, replayW, 17, "Replay",
                MonoDraw.Style.SECONDARY, true, () -> host.openScreen(new MonoWelcomeScreen(host)));
    }

    private void renderHud(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 235;
        int labelH = compact ? 10 : 12;
        int rowH = compact ? 22 : 27;
        int gap = compact ? 2 : 3;
        String query = host.query();

        record Toggle(String title, String subtitle, boolean on, boolean enabled, Runnable action) { }
        boolean hud = UiConfig.hud();
        List<Toggle> rows = new ArrayList<>();
        rows.add(new Toggle("In-game HUD", "Mono glass widgets inside worlds", hud, true, () -> {
            UiConfig.setHud(!UiConfig.hud());
            UiState.notice(UiConfig.hud() ? "In-game HUD on." : "In-game HUD off.", false);
        }));
        rows.add(new Toggle("HUD on the right", "Move the widget stack to the right", UiConfig.hudRight(), hud, () -> {
            UiConfig.setHudRight(!UiConfig.hudRight());
            UiState.notice(UiConfig.hudRight() ? "HUD moved to the right." : "HUD moved to the left.", false);
        }));
        rows.add(new Toggle("Show FPS", "Frame-rate counter", UiConfig.hudFps(), hud, () -> {
            UiConfig.setHudFps(!MonoUtil.flagOn(Store.data.uiHudFps));
            UiState.notice(MonoUtil.flagOn(Store.data.uiHudFps) ? "FPS widget on." : "FPS widget off.", false);
        }));
        rows.add(new Toggle("Show coordinates", "Current XYZ position", UiConfig.hudCoords(), hud, () -> {
            UiConfig.setHudCoords(!MonoUtil.flagOn(Store.data.uiHudCoords));
            UiState.notice(MonoUtil.flagOn(Store.data.uiHudCoords) ? "Coordinates widget on." : "Coordinates widget off.", false);
        }));
        rows.add(new Toggle("Show ping", "Server latency in milliseconds", UiConfig.hudPing(), hud, () -> {
            UiConfig.setHudPing(!MonoUtil.flagOn(Store.data.uiHudPing));
            UiState.notice(MonoUtil.flagOn(Store.data.uiHudPing) ? "Ping widget on." : "Ping widget off.", false);
        }));
        rows.add(new Toggle("Keystrokes", "WASD, jump and key display", UiConfig.hudKeys(), hud, () -> {
            UiConfig.setHudKeys(!MonoUtil.flagOn(Store.data.uiHudKeys));
            UiState.notice(MonoUtil.flagOn(Store.data.uiHudKeys) ? "Keystrokes widget on." : "Keystrokes widget off.", false);
        }));

        List<Toggle> shown = new ArrayList<>();
        for (Toggle row : rows) {
            if (query.isEmpty()
                    || row.title().toLowerCase(Locale.ROOT).contains(query)
                    || row.subtitle().toLowerCase(Locale.ROOT).contains(query)) {
                shown.add(row);
            }
        }

        MonoFont.draw(ctx, tr(), "HUD WIDGETS", x, y, UiTheme.FAINT, false, MonoFont.SMALL);
        int cur = y + labelH;
        if (shown.isEmpty()) {
            MonoFont.draw(ctx, tr(), "No settings match your search.", x, cur + 2, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
            return;
        }
        for (Toggle row : shown) {
            if (cur + rowH > bottom) break;
            host.toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, row.title(), row.subtitle(),
                    row.on(), row.enabled(), row.action());
            cur += rowH + gap;
        }
    }
}
