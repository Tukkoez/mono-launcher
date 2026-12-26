package dev.friendsmod.ui;

import dev.friendsmod.Chat;
import dev.friendsmod.Store;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

import java.util.List;

final class MonoWelcomeScreen extends MonoCanvasScreen {
    private static final int LAST_STEP = 3;

    private int step = 0;
    private boolean draggingDim = false;
    private int dimSliderX = 0;
    private int dimSliderY = 0;
    private int dimSliderW = 0;
    private boolean sliderVisible = false;

    MonoWelcomeScreen(Screen parent) {
        super(parent, Text.literal("Mono Setup"));
    }

    @Override
    public void close() {
        finish(false);
    }

    @Override
    protected void init() {
        inputs.clear();
        activeInput = null;
    }

    private void finish(boolean completed) {
        UiConfig.setIntroDone(true);
        Store.save();
        if (client == null) return;
        client.setScreen(parent);
        if (completed) {
            String msg = "Setup saved. Press " + MonoUi.keyName() + " to open Mono.";
            if (MinecraftClient.getInstance().world != null) Chat.info(msg);
            else if (parent == null) UiState.notice(msg, false);
        }
    }

    private void advance() {
        if (step < LAST_STEP) step++;
        else finish(true);
    }

    private void goBack() {
        if (step > 0) step--;
    }

    @Override
    protected boolean handleGlobalKey(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_ENTER || keyCode == GLFW.GLFW_KEY_KP_ENTER) {
            advance();
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_LEFT && step > 0) {
            goBack();
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_RIGHT && step < LAST_STEP) {
            step++;
            return true;
        }
        return false;
    }

    private void applyDimFromMouse(double mouseX) {
        if (dimSliderW <= 0) return;
        float p = (float) ((mouseX - dimSliderX) / (double) dimSliderW);
        p = Math.max(0f, Math.min(1f, p));
        UiConfig.setDimValue(Math.round(30 + p * 60));
    }

    @Override
    protected boolean handleSpecialClick(double mx, double my, int button) {
        if (sliderVisible && dimSliderW > 0 && hovered(mx, my, dimSliderX, dimSliderY - 5, dimSliderW, 18)) {
            draggingDim = true;
            applyDimFromMouse(mx);
            return true;
        }
        return false;
    }

    @Override
    protected boolean handleSpecialDrag(double mx, double my, int button, double dx, double dy) {
        if (!draggingDim) return false;
        applyDimFromMouse(mx);
        return true;
    }

    @Override
    protected void handleSpecialRelease() {
        if (draggingDim) {
            draggingDim = false;
            Store.save();
        }
    }

    @Override
    public void removed() {
        super.removed();
        draggingDim = false;
        Store.save();
    }

    private void button(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, String label,
                        MonoDraw.Style style, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mouseX, mouseY, x, y, w, h);
        MonoDraw.button(ctx, textRenderer, x, y, w, h, label, style, enabled, hov);
        if (enabled) registerHit(x, y, w, h, action);
    }

    private void toggleRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h,
                           String title, String subtitle, boolean on, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mouseX, mouseY, x, y, w, h);
        MonoDraw.panel(ctx, x, y, w, h, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG,
                hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER, 7);
        if (subtitle != null && !subtitle.isEmpty() && h >= 26) {
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, title, w - 44, MonoFont.MEDIUM), x + 9, y + 5, enabled ? UiTheme.TEXT : UiTheme.FAINT, false, MonoFont.MEDIUM);
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, subtitle, w - 44, MonoFont.SMALL_REGULAR), x + 9, y + 15, enabled ? UiTheme.MUTED : UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, title, w - 44, MonoFont.MEDIUM), x + 9, y + (h - 8) / 2, enabled ? UiTheme.TEXT : UiTheme.FAINT, false, MonoFont.MEDIUM);
        }
        MonoDraw.toggle(ctx, x + w - 29, y + (h - 10) / 2, on, enabled);
        if (enabled) registerHit(x, y, w, h, action);
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        sliderVisible = false;
        inputBoundsReset(ctx);
        beginFrame();
        renderBackdrop(ctx, delta);

        int pw = Math.min(width - 16, 620);
        int ph = Math.min(height - 14, 400);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;
        MonoDraw.glassWindow(ctx, px, py, pw, ph, 13);

        int pad = pw < 420 ? 10 : 14;
        int bx = px + pad;
        int by = py + 10;
        MonoDraw.panel(ctx, bx, by, 16, 16, UiTheme.accent(), 0, 5);
        MonoFont.centered(ctx, textRenderer, "M", bx + 8, by + 4, UiTheme.onAccent(), MonoFont.SEMIBOLD);
        MonoFont.draw(ctx, textRenderer, "MONO", bx + 22, by - 1, UiTheme.TEXT, false, MonoFont.LOGO);
        MonoFont.draw(ctx, textRenderer, "SETUP", bx + 24, by + 10, UiTheme.FAINT, false, MonoFont.SMALL);

        int barW = 14;
        int barH = 3;
        int barGap = 3;
        int barsW = 4 * barW + 3 * barGap;
        int barsX = px + pw - pad - barsW;
        for (int i = 0; i < 4; i++) {
            int color = i == step ? UiTheme.accent() : (i < step ? UiTheme.accentBorder() : UiTheme.BORDER);
            MonoDraw.roundRect(ctx, barsX + i * (barW + barGap), by + 7, barW, barH, 2, color);
        }

        int btnH = ph < 250 ? 20 : 22;
        int navY = py + ph - btnH - 10;
        int bodyY = py + 36;
        int bodyBottom = navY - 8;
        int bodyH = bodyBottom - bodyY;

        boolean showArt = pw >= 520 && ph >= 260;
        int contentX;
        int contentW;
        if (showArt) {
            int artW = Math.min(170, Math.round(pw * 0.29f));
            renderArt(ctx, px + pad, bodyY, artW, bodyBottom - bodyY);
            contentX = px + pad + artW + 14;
            contentW = px + pw - pad - contentX;
        } else {
            contentX = px + pad;
            contentW = pw - pad * 2;
        }
        boolean compact = bodyH < 200;
        switch (step) {
            case 0 -> stepWelcome(ctx, contentX, bodyY, contentW, bodyH, compact);
            case 1 -> stepAccent(ctx, mouseX, mouseY, contentX, bodyY, contentW, bodyH, compact);
            case 2 -> stepInterface(ctx, mouseX, mouseY, contentX, bodyY, contentW, bodyH, compact);
            default -> stepDone(ctx, contentX, bodyY, contentW, bodyH, compact);
        }

        int navLeft = px + pad;
        int navRight = px + pw - pad;
        button(ctx, mouseX, mouseY, navLeft, navY, 70, btnH, "Skip setup", MonoDraw.Style.GHOST, true, () -> finish(false));
        int primW = step == 0 ? 82 : (step == LAST_STEP ? 92 : 60);
        String primLabel = step == 0 ? "Get started" : (step == LAST_STEP ? "Finish & play" : "Next");
        int primX = navRight - primW;
        button(ctx, mouseX, mouseY, primX, navY, primW, btnH, primLabel, MonoDraw.Style.PRIMARY, true, this::advance);
        if (step > 0) {
            button(ctx, mouseX, mouseY, primX - 56, navY, 50, btnH, "Back", MonoDraw.Style.SECONDARY, true, this::goBack);
        }
    }

    private void inputBoundsReset(DrawContext ctx) {
        for (MonoInput in : inputs) in.setBounds(0, 0, 0, 0);
    }

    private void renderArt(DrawContext ctx, int x, int y, int w, int h) {
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.SIDEBAR_BG, UiTheme.BORDER, 10);
        int sq = Math.max(34, Math.min(62, Math.min(w - 24, h / 3)));
        int sx = x + (w - sq) / 2;
        int sy = y + Math.max(14, (h - sq) / 2 - 24);
        MonoDraw.panel(ctx, sx, sy, sq, sq, UiTheme.accentSoft(), UiTheme.accentBorder(), 14);
        float scale = Math.max(1.2f, sq / 26f);
        int mw = Math.round(MonoFont.width(textRenderer, "M", MonoFont.TITLE_BOLD) * scale);
        float tx = sx + (sq - mw) / 2f;
        float ty = sy + (sq - 17.25f * scale) / 2f;
        MonoFont.drawScaled(ctx, textRenderer, "M", tx, ty, scale, UiTheme.accentBright(), false, MonoFont.TITLE_BOLD);
        int ty2 = sy + sq + 15;
        float ts = 1.55f;
        int logoW = Math.round(MonoFont.width(textRenderer, "MONO", MonoFont.LOGO) * ts);
        MonoFont.drawScaled(ctx, textRenderer, "MONO", x + (w - logoW) / 2f, ty2, ts, UiTheme.TEXT, false, MonoFont.LOGO);
        ty2 += 20;
        for (String line : MonoDraw.wrap(textRenderer, "A calmer way to play.", w - 22)) {
            if (ty2 + 8 > y + h - 10) break;
            MonoFont.draw(ctx, textRenderer, line, x + (w - MonoFont.width(textRenderer, line, MonoFont.SMALL_REGULAR)) / 2, ty2, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
            ty2 += 11;
        }
        int dotsY = y + h - 16;
        if (dotsY > sy + sq + 28) {
            for (int i = 0; i < 3; i++) {
                MonoDraw.circle(ctx, x + w / 2 - 12 + i * 12, dotsY, 2,
                        i == 0 ? UiTheme.accent() : UiTheme.BORDER_STRONG);
            }
        }
    }

    private void sectionTitle(DrawContext ctx, int x, int y, int w, String title, String subtitle, float scale) {
        MonoFont.draw(ctx, textRenderer, title, x, y, UiTheme.TEXT, false, MonoFont.TITLE);
        if (subtitle == null || subtitle.isEmpty()) return;
        int sy = y + 16;
        List<String> lines = MonoDraw.wrap(textRenderer, subtitle, w);
        int ly = sy;
        for (int i = 0; i < Math.min(2, lines.size()); i++) {
            MonoFont.draw(ctx, textRenderer, lines.get(i), x, ly, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
            ly += 11;
        }
    }

    private void stepWelcome(DrawContext ctx, int x, int y, int w, int h, boolean compact) {
        float scale = compact ? 1.25f : 1.45f;
        sectionTitle(ctx, x, y, w,
                "Welcome to Mono",
                "Friends, hosting, skin tools and a calmer interface, built into Minecraft.",
                scale);
        int cardTop = y + (compact ? 38 : 44);
        int gap = 5;
        int cols = w < 280 ? 1 : 2;
        int cardW = (w - gap * (cols - 1)) / cols;
        int cardH = compact ? 30 : 36;
        String[][] features = {
                {"users", "Friends", "Add friends and send DMs"},
                {"globe", "Hosting", "Open your world in one click"},
                {"skin", "Looks", "Preview skin and cape changes"},
                {"bolt", "Boost", "Tune performance with a preset"}
        };
        for (int i = 0; i < features.length; i++) {
            int col = i % cols;
            int row = i / cols;
            int cx = x + col * (cardW + gap);
            int cy = cardTop + row * (cardH + gap);
            if (cy + cardH > y + h) break;
            MonoDraw.panel(ctx, cx, cy, cardW, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 7);
            MonoDraw.icon(ctx, textRenderer, features[i][0], cx + 8, cy + (cardH - 9) / 2, UiTheme.accentBright(), MonoFont.ICONS);
            int tx = cx + 24;
            int tw = Math.max(20, cardW - 30);
            if (cardH >= 32) {
                MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, features[i][1], tw, MonoFont.SEMIBOLD), tx, cy + 6, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
                MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, features[i][2], tw, MonoFont.SMALL_REGULAR), tx, cy + 17, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
            } else {
                MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, features[i][1], tw, MonoFont.SEMIBOLD), tx, cy + (cardH - 8) / 2, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            }
        }
    }

    private void stepAccent(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, boolean compact) {
        float scale = compact ? 1.25f : 1.4f;
        sectionTitle(ctx, x, y, w, "Choose your look", "Pick a theme and an accent colour. You can change these later.", scale);
        int cur = y + (compact ? 38 : 44);
        int gap = 5;

        UiConfig.Theme currentTheme = UiConfig.theme();
        UiConfig.Theme[] themes = UiConfig.Theme.values();
        int themeH = compact ? 28 : 32;
        int themeW = (w - gap * (themes.length - 1)) / themes.length;
        for (int i = 0; i < themes.length; i++) {
            UiConfig.Theme t = themes[i];
            int tx = x + i * (themeW + gap);
            int tw = i == themes.length - 1 ? w - i * (themeW + gap) : themeW;
            boolean selected = t == currentTheme;
            boolean hov = hovered(mouseX, mouseY, tx, cur, tw, themeH);
            MonoDraw.panel(ctx, tx, cur, tw, themeH,
                    selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG),
                    selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER), 7);
            int swatch = compact ? 15 : 18;
            int sx = tx + 6;
            int sy = cur + (themeH - swatch) / 2;
            int swatchBg = t == UiConfig.Theme.MONOGLASS ? 0xD91B1B20 : 0xF0141418;
            MonoDraw.drawGlassRect(ctx, sx, sy, swatch, swatch, MonoDraw.radiusFor(4),
                    UiTheme.withAlpha(swatchBg, 0xD0), UiTheme.withAlpha(swatchBg, 0xFF),
                    UiTheme.BORDER_STRONG, false);
            MonoDraw.roundRect(ctx, sx + 4, sy + swatch - 6, swatch - 8, 2, 1, UiTheme.accent());
            int txText = sx + swatch + 6;
            int textW = Math.max(16, tx + tw - txText - 5);
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, t.label, textW), txText, compact ? cur + (themeH - 8) / 2 : cur + 5, selected ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.MEDIUM);
            if (!compact) {
                MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, t.detail, textW), txText, cur + 17, UiTheme.FAINT, false, MonoFont.SMALL);
            }
            registerHit(tx, cur, tw, themeH, () -> UiConfig.setTheme(t));
        }
        cur += themeH + (compact ? 4 : 7);

        UiConfig.Accent current = UiConfig.accent();
        UiConfig.Accent[] accents = UiConfig.Accent.values();
        int cols = Math.min(4, accents.length);
        int rows = (accents.length + cols - 1) / cols;
        int tileGap = 4;
        int tileH = compact ? 18 : 22;
        int tileW = (w - tileGap * (cols - 1)) / cols;
        for (int i = 0; i < accents.length; i++) {
            UiConfig.Accent a = accents[i];
            int col = i % cols;
            int row = i / cols;
            int ax = x + col * (tileW + tileGap);
            int ay = cur + row * (tileH + tileGap);
            boolean selected = a == current;
            boolean hov = hovered(mouseX, mouseY, ax, ay, tileW, tileH);
            MonoDraw.panel(ctx, ax, ay, tileW, tileH,
                    selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG),
                    selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER), 6);
            MonoDraw.circle(ctx, ax + 10, ay + tileH / 2, 3, a.color);
            String label = tileW >= 74 ? a.label : a.shortLabel;
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, label, tileW - 20, MonoFont.MEDIUM), ax + 17, ay + (tileH - 8) / 2, selected ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.MEDIUM);
            registerHit(ax, ay, tileW, tileH, () -> UiConfig.setAccent(a));
        }
        cur += rows * tileH + (rows - 1) * tileGap + (compact ? 4 : 7);

        int previewH = y + h - cur;
        if (previewH >= 24) {
            MonoDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
            MonoDraw.mockPreview(ctx, x + 4, cur + 3, w - 8, previewH - 6);
        }
    }

    private void stepInterface(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, boolean compact) {
        float scale = compact ? 1.25f : 1.4f;
        sectionTitle(ctx, x, y, w, "Make it yours", "Tune the backdrop and choose which HUD widgets appear in-game.", scale);
        int cur = y + (compact ? 38 : 44);
        int gap = compact ? 3 : 4;
        int rowH = compact ? 22 : 27;

        int dimH = compact ? 32 : 36;
        MonoDraw.panel(ctx, x, cur, w, dimH, UiTheme.CARD_BG, UiTheme.BORDER, 7);
        MonoFont.draw(ctx, textRenderer, "Backdrop dim", x + 9, cur + 5, UiTheme.TEXT, false, MonoFont.MEDIUM);
        String pct = UiConfig.dim() + "%";
        MonoFont.draw(ctx, textRenderer, pct, x + w - 9 - MonoFont.width(textRenderer, pct, MonoFont.SMALL), cur + 5, UiTheme.accentBright(), false, MonoFont.SMALL);
        int trackX = x + 10;
        int trackW = w - 20;
        int trackY = cur + dimH - (compact ? 9 : 10);
        sliderVisible = true;
        dimSliderX = trackX;
        dimSliderY = trackY;
        dimSliderW = trackW;
        float p = (UiConfig.dim() - 30) / 60f;
        MonoDraw.slider(ctx, trackX, trackY, trackW, p,
                hovered(mouseX, mouseY, trackX, trackY - 5, trackW, 18));
        cur += dimH + gap;

        toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Frosted blur",
                "Blur the world behind glass menus", UiConfig.blur(), true,
                () -> UiConfig.setBlur(!UiConfig.blur()));
        cur += rowH + gap;
        toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Rounded panels",
                "Soft corners on cards and buttons", UiConfig.rounded(), true,
                () -> UiConfig.setRounded(!UiConfig.rounded()));
        cur += rowH + gap;
        toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "In-game HUD",
                "Show Mono widgets inside worlds", UiConfig.hud(), true,
                () -> UiConfig.setHud(!UiConfig.hud()));
        cur += rowH + gap;
        boolean hudOn = UiConfig.hud();
        if (cur + rowH <= y + h) {
            toggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "HUD on the right",
                    "Move widgets to the right corner", UiConfig.hudRight(), hudOn,
                    () -> UiConfig.setHudRight(!UiConfig.hudRight()));
        }
    }

    private void stepDone(DrawContext ctx, int x, int y, int w, int h, boolean compact) {
        float scale = compact ? 1.25f : 1.4f;
        sectionTitle(ctx, x, y, w, "You're all set",
                "Everything can be changed later from the Appearance and Boost pages.", scale);
        int cur = y + (compact ? 40 : 46);
        int gap = 6;
        int cols = w < 280 ? 1 : 2;
        int cardW = (w - gap * (cols - 1)) / cols;
        int cardH = compact ? 36 : 44;
        String[][] summary = {
                {"ACCENT", UiConfig.accent().label},
                {"THEME", UiConfig.theme().label},
                {"HUD", UiConfig.hud() ? "On" : "Off"},
                {"MENU KEY", MonoUi.keyName()}
        };
        for (int i = 0; i < summary.length; i++) {
            int col = i % cols;
            int row = i / cols;
            int cx = x + col * (cardW + gap);
            int cy = cur + row * (cardH + gap);
            if (cy + cardH > y + h) break;
            MonoDraw.panel(ctx, cx, cy, cardW, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 8);
            MonoFont.draw(ctx, textRenderer, summary[i][0], cx + 10, cy + 8, UiTheme.FAINT, false, MonoFont.SMALL);
            String value = MonoDraw.truncate(textRenderer, summary[i][1], cardW - 20, MonoFont.SEMIBOLD);
            MonoFont.draw(ctx, textRenderer, value, cx + 10, cy + (compact ? 19 : 22), UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            if (i == 0) {
                MonoDraw.circle(ctx, cx + cardW - 14, cy + 12, 3, UiConfig.accent().color);
            }
        }
        cur += ((summary.length + cols - 1) / cols) * (cardH + gap);
        int remaining = y + h - cur;
        if (remaining >= 24) {
            MonoDraw.panel(ctx, x, cur, w, remaining, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
            String note = "Press " + MonoUi.keyName() + " in-game or on the title screen to toggle Mono. " +
                    "Cross-version friends stay in Mono Launcher; in-game hosting and joining use Minecraft 1.21.1.";
            int ny = cur + 7;
            for (String line : MonoDraw.wrap(textRenderer, note, w - 18)) {
                if (ny + 8 > y + h - 4) break;
                MonoFont.draw(ctx, textRenderer, line, x + 9, ny, UiTheme.MUTED, false, MonoFont.REGULAR);
                ny += 10;
            }
        }
    }
}
