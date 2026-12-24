package dev.friendsmod.ui;

import dev.friendsmod.Chat;
import dev.friendsmod.Store;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

import java.util.List;
import java.util.Locale;

/** First-run in-game setup: choose how Mono looks, then drop straight into the game. */
public final class MonoIntroScreen extends MonoBaseScreen {
    private static final int LAST_STEP = 3;

    private int step = 0;
    private boolean draggingDim = false;
    private int dimSliderX = 0, dimSliderY = 0, dimSliderW = 0;

    public MonoIntroScreen(Screen parent) {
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
            if (parent == null) UiState.notice("Setup saved. Press " + MonoUi.keyName() + " to open Mono.", false);
            if (MinecraftClient.getInstance().world != null) {
                Chat.info("Setup saved. Press " + MonoUi.keyName() + " to open Mono.");
            }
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
        if (dimSliderW > 0 && hovered(mx, my, dimSliderX, dimSliderY, dimSliderW, 18)) {
            draggingDim = true;
            applyDimFromMouse(mx);
            return true;
        }
        return false;
    }

    @Override
    protected boolean handleSpecialDrag(double mx, double my, int button, double dx, double dy) {
        if (draggingDim) {
            applyDimFromMouse(mx);
            return true;
        }
        return false;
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

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        beginFrame();
        renderDim(ctx, delta, 64);

        int pw = Math.min(width - 16, 620);
        int ph = Math.min(height - 14, 400);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;
        renderWindow(ctx, px, py, pw, ph);

        int pad = pw < 420 ? 10 : 14;

        // Header: brand + step bars.
        int bx = px + pad;
        int by = py + 10;
        UiDraw.panel(ctx, bx, by, 16, 16, UiTheme.accent(), 0, 5);
        UiDraw.textCentered(ctx, textRenderer, "M", bx + 8, by + 4, UiTheme.onAccent(), false);
        ctx.drawText(textRenderer, "MONO", bx + 22, by + 0, UiTheme.TEXT, false);
        ctx.drawText(textRenderer, "IN-GAME SETUP", bx + 22, by + 9, UiTheme.MUTED, false);

        int barW = 14, barH = 3, barGap = 3;
        int barsW = 4 * barW + 3 * barGap;
        int barsX = px + pw - pad - barsW;
        for (int i = 0; i < 4; i++) {
            int color = i == step ? UiTheme.accent() : (i < step ? UiTheme.accentBorder() : UiTheme.BORDER);
            UiDraw.roundRect(ctx, barsX + i * (barW + barGap), by + 7, barW, barH, 2, color);
        }

        int btnH = ph < 250 ? 20 : 22;
        int navBtnY = py + ph - btnH - 10;
        int bodyY = py + 36;
        int bodyBottom = navBtnY - 8;
        int bodyH = bodyBottom - bodyY;

        boolean showArt = pw >= 520 && ph >= 260;
        int contentX;
        int contentW;
        if (showArt) {
            int artW = Math.min(178, (int) (pw * 0.30f));
            renderArt(ctx, px + pad, bodyY, artW, ph - 36 - 10 - btnH - 10 - 8);
            contentX = px + pad + artW + 14;
            contentW = px + pw - pad - contentX;
        } else {
            contentX = px + pad;
            contentW = pw - pad * 2;
        }

        boolean compact = bodyH < 190;
        switch (step) {
            case 0 -> stepWelcome(ctx, contentX, bodyY, contentW, bodyH, compact);
            case 1 -> stepAccent(ctx, mouseX, mouseY, contentX, bodyY, contentW, bodyH, compact);
            case 2 -> stepStyle(ctx, mouseX, mouseY, contentX, bodyY, contentW, bodyH, compact);
            default -> stepDone(ctx, contentX, bodyY, contentW, bodyH, compact);
        }

        // Bottom navigation.
        int navLeft = px + pad;
        int navRight = px + pw - pad;
        uiButton(ctx, mouseX, mouseY, navLeft, navBtnY, 72, btnH, "Skip setup", UiDraw.Style.GHOST, true, () -> finish(false));
        int primW = step == 0 ? 84 : (step == LAST_STEP ? 94 : 60);
        String primLabel = step == 0 ? "Get started" : (step == LAST_STEP ? "Finish & play" : "Next");
        int primX = navRight - primW;
        uiButton(ctx, mouseX, mouseY, primX, navBtnY, primW, btnH, primLabel, UiDraw.Style.PRIMARY, true, this::advance);
        if (step > 0) {
            uiButton(ctx, mouseX, mouseY, primX - 58, navBtnY, 52, btnH, "Back", UiDraw.Style.SECONDARY, true, this::goBack);
        }
    }

    private void renderArt(DrawContext ctx, int x, int y, int w, int h) {
        UiDraw.panel(ctx, x, y, w, h, UiTheme.SIDEBAR_BG, UiTheme.BORDER, 10);
        int sq = Math.max(34, Math.min(66, Math.min(w - 24, h / 3)));
        int sx = x + (w - sq) / 2;
        int sy = y + Math.max(14, (h - sq) / 2 - 26);
        UiDraw.panel(ctx, sx, sy, sq, sq, UiTheme.accentSoft(), UiTheme.accentBorder(), 16);
        float scale = Math.max(1.4f, sq / 20f);
        int mw = UiDraw.textWidth(textRenderer, "M", scale);
        float tx = sx + (sq - mw) / 2f + 1f;
        float ty = sy + (sq - textRenderer.fontHeight * scale) / 2f;
        UiDraw.textScaled(ctx, textRenderer, "M", tx, ty, scale, UiTheme.accentBright());

        int ty2 = sy + sq + 16;
        String title = "Mono";
        float ts = 1.5f;
        UiDraw.textScaled(ctx, textRenderer, title, x + (w - UiDraw.textWidth(textRenderer, title, ts)) / 2f, ty2, ts, UiTheme.TEXT);
        ty2 += 18;
        List<String> lines = UiDraw.wrap(textRenderer, "A quieter way to play.", w - 24);
        for (int i = 0; i < Math.min(2, lines.size()) && i < 2; i++) {
            String line = lines.get(i);
            if (i == 0) {
                ctx.drawText(textRenderer, line, x + (w - textRenderer.getWidth(line)) / 2, ty2, UiTheme.MUTED, false);
                ty2 += 10;
            } else if (ty2 + 8 < y + h - 10) {
                ctx.drawText(textRenderer, line, x + (w - textRenderer.getWidth(line)) / 2, ty2, UiTheme.MUTED, false);
            }
        }
        int dotsY = y + h - 18;
        if (dotsY > sy + sq + 24) {
            for (int i = 0; i < 3; i++) {
                UiDraw.circle(ctx, x + w / 2 - 12 + i * 12, dotsY, 2, i == 0 ? UiTheme.accent() : UiTheme.BORDER_STRONG);
            }
        }
    }

    /** Draws kicker/title/subtitle and returns the next free y. */
    private int stepHeader(DrawContext ctx, int x, int y, int w, float titleScale, String kicker, String title, String subtitle, boolean compact) {
        ctx.drawText(textRenderer, kicker, x, y, UiTheme.accentBright(), false);
        int cur = y + 12;
        String shownTitle = UiDraw.truncate(textRenderer, title, (int) (w / titleScale));
        UiDraw.textScaled(ctx, textRenderer, shownTitle, x, cur, titleScale, UiTheme.TEXT);
        cur += Math.round(9 * titleScale) + 3;
        if (subtitle != null && !subtitle.isEmpty()) {
            List<String> lines = UiDraw.wrap(textRenderer, subtitle, w);
            int maxLines = compact ? 1 : 2;
            for (int i = 0; i < Math.min(maxLines, lines.size()); i++) {
                ctx.drawText(textRenderer, lines.get(i), x, cur, UiTheme.MUTED, false);
                cur += 10;
            }
        }
        return cur;
    }

    private void stepWelcome(DrawContext ctx, int x, int y, int w, int h, boolean compact) {
        int cur = stepHeader(ctx, x, y, w, compact ? 1.35f : 1.6f, "STEP 1 OF 4",
                "Welcome to Mono", "Your friends, your worlds and a Minecraft UI that feels like yours.", compact);
        cur += compact ? 4 : 10;
        String[][] features = {
                {"home", "Friends & DMs in-game", "Add friends, chat and join their worlds without leaving Minecraft."},
                {"bolt", "World hosting in one click", "Open your singleplayer world to friends with a direct address."},
                {"sliders", "Made yours", "Pick an accent, backdrop and HUD in the next steps."}
        };
        int rowH = compact ? 26 : 32;
        for (String[] f : features) {
            if (cur + rowH > y + h + 2) break;
            UiDraw.panel(ctx, x, cur, 20, 20, UiTheme.accentSoft(), 0, 5);
            UiDraw.icon(ctx, f[0], x + 5, cur + 5, UiTheme.accentBright());
            ctx.drawText(textRenderer, f[1], x + 28, cur + 1, UiTheme.TEXT, false);
            if (rowH >= 24) {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, f[2], w - 28), x + 28, cur + 11, UiTheme.MUTED, false);
            }
            cur += rowH;
        }
    }

    private void stepAccent(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, boolean compact) {
        int cur = stepHeader(ctx, x, y, w, compact ? 1.35f : 1.6f, "STEP 2 OF 4 · ACCENT",
                "Pick your colour", "Used for highlights, buttons and your in-game HUD.", compact);
        cur += compact ? 4 : 8;

        UiConfig.Accent current = UiConfig.accent();
        UiConfig.Accent[] all = UiConfig.Accent.values();
        int gap = 4;
        int cols = Math.min(4, all.length);
        int rows = (all.length + cols - 1) / cols;
        int tileW = (w - gap * (cols - 1)) / cols;
        int tileH = compact ? 26 : 32;
        for (int i = 0; i < all.length; i++) {
            UiConfig.Accent a = all[i];
            int col = i % cols;
            int row = i / cols;
            int tx = x + col * (tileW + gap);
            int ty = cur + row * (tileH + gap);
            boolean sel = a == current;
            boolean hov = hovered(mouseX, mouseY, tx, ty, tileW, tileH);
            int bg = sel ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG);
            int border = sel ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
            UiDraw.panel(ctx, tx, ty, tileW, tileH, bg, border, 6);
            UiDraw.circle(ctx, tx + tileW / 2, ty + 9, 3, a.color);
            String full = tileW >= 82 ? a.label : a.shortLabel;
            String label = UiDraw.truncate(textRenderer, full, tileW - 8);
            int lw = textRenderer.getWidth(label);
            ctx.drawText(textRenderer, label, tx + (tileW - lw) / 2, ty + tileH - 11, sel ? UiTheme.TEXT : UiTheme.MUTED, false);
            registerHit(tx, ty, tileW, tileH, () -> {
                UiConfig.setAccent(a);
                UiState.notice("Accent set to " + a.label + ".", false);
            });
        }
        cur += rows * tileH + (rows - 1) * gap + 6;

        int previewH = Math.min(compact ? 70 : 130, y + h - cur);
        if (previewH >= 28) {
            UiDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 7);
            int mockH = previewH - 17;
            if (mockH >= 16) UiDraw.mockPreview(ctx, x + 5, cur + 4, w - 10, mockH);
            ctx.drawText(textRenderer, "LIVE PREVIEW", x + 9, cur + previewH - 12, UiTheme.FAINT, false);
        }
    }

    private void stepStyle(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, boolean compact) {
        int cur = stepHeader(ctx, x, y, w, compact ? 1.35f : 1.6f, "STEP 3 OF 4 · LAYOUT",
                "Make it feel like yours", "Change the backdrop, panel shape and where the HUD sits.", compact);
        cur += compact ? 3 : 8;
        boolean roomy = h >= 220;

        if (roomy && cur + 54 + 8 < y + h - 70) {
            int previewH = 50;
            UiDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 7);
            UiDraw.mockPreview(ctx, x + 5, cur + 4, w - 10, previewH - 8);
            cur += previewH + 8;
        }

        // Backdrop dim slider.
        ctx.drawText(textRenderer, "Backdrop dim", x, cur, UiTheme.TEXT, false);
        String pct = UiConfig.dim() + "%";
        ctx.drawText(textRenderer, pct, x + w - textRenderer.getWidth(pct), cur, UiTheme.accentBright(), false);
        int trackX = x + 4;
        int trackW = w - 8;
        int trackY = cur + 15;
        float p = (UiConfig.dim() - 30) / 60f;
        dimSliderX = trackX;
        dimSliderY = trackY - 5;
        dimSliderW = trackW;
        UiDraw.slider(ctx, trackX, trackY, trackW, p, hovered(mouseX, mouseY, trackX, trackY - 5, trackW, 18));
        cur += compact ? 24 : 28;

        int rowH = roomy ? 28 : 22;
        int rowGap = 3;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Rounded panels",
                roomy ? "Soft corners on cards and buttons" : "", UiConfig.rounded(), true, () -> {
                    UiConfig.setRounded(!UiConfig.rounded());
                    UiState.notice(UiConfig.rounded() ? "Rounded panels on." : "Square panels on.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "In-game HUD",
                roomy ? "Online friends and hosting chip" : "", UiConfig.hud(), true, () -> {
                    UiConfig.setHud(!UiConfig.hud());
                    UiState.notice(UiConfig.hud() ? "In-game HUD on." : "In-game HUD off.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "HUD on the right",
                roomy ? "Move the corner chip to the right" : "", UiConfig.hudRight(), UiConfig.hud(), () -> {
                    UiConfig.setHudRight(!UiConfig.hudRight());
                    UiState.notice(UiConfig.hudRight() ? "HUD moved to the right." : "HUD moved to the left.", false);
                });
    }

    private void stepDone(DrawContext ctx, int x, int y, int w, int h, boolean compact) {
        String user = Store.data.username;
        String title = user != null && !user.isBlank()
                ? "You're all set, " + user.substring(0, 1).toUpperCase(Locale.ROOT) + user.substring(1)
                : "You're all set";
        int cur = stepHeader(ctx, x, y, w, compact ? 1.3f : 1.55f, "STEP 4 OF 4 · READY", title,
                "Here's how Mono will look. You can change everything later under Appearance.", compact);
        cur += compact ? 4 : 10;

        UiConfig.Accent accent = UiConfig.accent();
        if (!compact && cur + 34 < y + h - 50) {
            int previewH = 46;
            UiDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
            UiDraw.mockPreview(ctx, x + 5, cur + 4, w - 10, previewH - 8);
            cur += previewH + 7;
        }
        String[][] cards = {
                {"Accent", accent.label, String.valueOf(accent.color)},
                {"Backdrop", UiConfig.dim() + "%", ""},
                {"Panels", UiConfig.rounded() ? "Rounded" : "Square", ""},
                {"HUD", !UiConfig.hud() ? "Off" : (UiConfig.hudRight() ? "Right side" : "Left side"), ""}
        };
        int colGap = 4;
        int cellW = (w - colGap) / 2;
        int cellH = compact ? 28 : 34;
        int rowGap = 4;
        for (int i = 0; i < cards.length; i++) {
            int col = i % 2;
            int row = i / 2;
            int cx = x + col * (cellW + colGap);
            int cy = cur + row * (cellH + rowGap);
            UiDraw.panel(ctx, cx, cy, cellW, cellH, UiTheme.CARD_BG, UiTheme.BORDER, 6);
            ctx.drawText(textRenderer, cards[i][0].toUpperCase(Locale.ROOT), cx + 8, cy + 4, UiTheme.FAINT, false);
            int vx = cx + 8;
            if (i == 0) {
                UiDraw.circle(ctx, vx + 3, cy + cellH - 8, 3, accent.color);
                vx += 10;
            }
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, cards[i][1], cx + cellW - 8 - vx), vx,
                    cy + cellH - 13, UiTheme.TEXT, false);
        }
        cur += 2 * (cellH + rowGap) + 3;

        int hintH = compact ? 25 : 32;
        if (cur + hintH <= y + h) {
            UiDraw.panel(ctx, x, cur, w, hintH, UiTheme.accentSoft(), UiTheme.accentBorder(), 6);
            int chipY = cur + (hintH - 13) / 2;
            int cw = UiDraw.chip(ctx, textRenderer, x + 8, chipY, MonoUi.keyName(), UiTheme.onAccent(), UiTheme.accent(), 0);
            ctx.drawText(textRenderer, "opens Mono in-game", x + 8 + cw + 8, chipY + 3, UiTheme.TEXT, false);
            cur += hintH + 5;
        }
        if (cur + 9 <= y + h) {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "Friends, world hosting and Mono Boost are one click away.", w), x, cur, UiTheme.MUTED, false);
        }
    }
}
