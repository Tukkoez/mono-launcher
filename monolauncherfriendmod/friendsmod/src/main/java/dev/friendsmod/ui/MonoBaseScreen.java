package dev.friendsmod.ui;

import dev.friendsmod.SkinManager;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.List;

/** Shared immediate-mode interaction helpers for the Mono in-game screens. */
public abstract class MonoBaseScreen extends Screen {
    private static final Identifier MONO_PANORAMA = Identifier.of("friendsmod", "textures/gui/mono_panorama.png");
    private static final int PANORAMA_WIDTH = 1920;
    private static final int PANORAMA_HEIGHT = 960;
    protected record Hit(int x, int y, int w, int h, Runnable action) {
        boolean contains(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    protected final Screen parent;
    protected final List<Hit> hits = new ArrayList<>();
    protected final List<UiInput> inputs = new ArrayList<>();
    protected UiInput activeInput;
    private boolean clipActive;
    private int clipX, clipY, clipW, clipH;

    protected MonoBaseScreen(Screen parent, Text title) {
        super(title);
        this.parent = parent;
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void close() {
        if (client != null) client.setScreen(parent);
    }

    protected void beginFrame() {
        hits.clear();
    }

    /** Restricts registered hitboxes to a viewport (used by scrollable panels). */
    protected void setHitClip(int x, int y, int w, int h) {
        clipActive = true;
        clipX = x;
        clipY = y;
        clipW = w;
        clipH = h;
    }

    protected void clearHitClip() {
        clipActive = false;
    }

    protected boolean insideHitClip(double mx, double my) {
        if (!clipActive) return true;
        return mx >= clipX && mx < clipX + clipW && my >= clipY && my < clipY + clipH;
    }

    protected void registerHit(int x, int y, int w, int h, Runnable action) {
        if (w <= 0 || h <= 0) return;
        if (clipActive && (x < clipX || y < clipY || x + w > clipX + clipW || y + h > clipY + clipH)) return;
        hits.add(new Hit(x, y, w, h, action));
    }

    protected static boolean hovered(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx < x + w && my >= y && my < y + h;
    }

    protected boolean uiButton(DrawContext ctx, double mx, double my, int x, int y, int w, int h, String label,
                               UiDraw.Style style, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mx, my, x, y, w, h);
        UiDraw.button(ctx, textRenderer, x, y, w, h, label, style, enabled, hov);
        if (enabled) registerHit(x, y, w, h, action);
        return hov;
    }

    protected void uiToggleRow(DrawContext ctx, double mx, double my, int x, int y, int w, int h,
                               String title, String subtitle, boolean on, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mx, my, x, y, w, h);
        int bg = hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG;
        int border = hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER;
        UiDraw.panel(ctx, x, y, w, h, bg, border, 7);
        int labelColor = enabled ? UiTheme.TEXT : UiTheme.FAINT;
        if (subtitle != null && !subtitle.isEmpty() && h >= 22) {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, title, w - 40), x + 8, y + 4, labelColor, false);
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, subtitle, w - 40), x + 8, y + 14,
                    enabled ? UiTheme.MUTED : UiTheme.FAINT, false);
        } else {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, title, w - 40), x + 8, y + (h - 8) / 2, labelColor, false);
        }
        UiDraw.toggle(ctx, x + w - 28, y + (h - 10) / 2, on, enabled);
        if (enabled) registerHit(x, y, w, h, action);
    }

    protected void uiInput(DrawContext ctx, UiInput input, int x, int y, int w, int h, double mx, double my) {
        input.setBounds(x, y, w, h);
        input.render(ctx, textRenderer, (int) mx, (int) my, UiTheme.accent());
    }

    protected void focusInput(UiInput target) {
        for (UiInput in : inputs) in.blur();
        activeInput = target;
        target.focus();
    }

    protected void blurInputs() {
        for (UiInput in : inputs) in.blur();
        activeInput = null;
    }

    protected boolean handleSpecialClick(double mx, double my, int button) {
        return false;
    }

    protected boolean handleSpecialDrag(double mx, double my, int button, double dx, double dy) {
        return false;
    }

    protected void handleSpecialRelease() { }

    protected boolean handleGlobalKey(int keyCode, int scanCode, int modifiers) {
        return false;
    }

    /** Called on the render thread when files are dropped onto the Minecraft window. */
    protected void handleFilesDropped(List<java.nio.file.Path> paths) { }

    protected void cycleInput() {
        if (inputs.isEmpty()) return;
        int idx = activeInput == null ? -1 : inputs.indexOf(activeInput);
        UiInput next = inputs.get((idx + 1) % inputs.size());
        focusInput(next);
    }

    @Override
    public boolean mouseClicked(double mx, double my, int button) {
        if (button != 0) return super.mouseClicked(mx, my, button);
        for (UiInput in : inputs) {
            if (in.contains(mx, my)) {
                focusInput(in);
                return true;
            }
        }
        if (handleSpecialClick(mx, my, button)) return true;
        for (int i = hits.size() - 1; i >= 0; i--) {
            Hit h = hits.get(i);
            if (h.contains(mx, my)) {
                blurInputs();
                h.action().run();
                return true;
            }
        }
        blurInputs();
        return super.mouseClicked(mx, my, button);
    }

    @Override
    public boolean mouseDragged(double mx, double my, int button, double dx, double dy) {
        if (button == 0 && handleSpecialDrag(mx, my, button, dx, dy)) return true;
        return super.mouseDragged(mx, my, button, dx, dy);
    }

    @Override
    public boolean mouseReleased(double mx, double my, int button) {
        if (button == 0) handleSpecialRelease();
        return super.mouseReleased(mx, my, button);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (activeInput != null) {
            if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
                blurInputs();
                return true;
            }
            if (keyCode == GLFW.GLFW_KEY_ENTER || keyCode == GLFW.GLFW_KEY_KP_ENTER) {
                Runnable submit = activeInput.onSubmit;
                if (submit != null) submit.run();
                return true;
            }
            if (keyCode == GLFW.GLFW_KEY_TAB) {
                cycleInput();
                return true;
            }
            if (activeInput.keyPressed(keyCode, modifiers)) return true;
        }
        if (handleGlobalKey(keyCode, scanCode, modifiers)) return true;
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public boolean charTyped(char chr, int modifiers) {
        if (activeInput != null) {
            activeInput.charTyped(chr, modifiers);
            return true;
        }
        return super.charTyped(chr, modifiers);
    }

    @Override
    public void filesDragged(List<java.nio.file.Path> paths) {
        super.filesDragged(paths);
        if (paths != null && !paths.isEmpty()) handleFilesDropped(paths);
    }

    /** Draws Mono's custom "Midnight Mirror" liquid-glass panorama with a slow drift. */
    protected void renderMonoPanorama(DrawContext ctx) {
        if (client == null) return;
        drawMonoPanorama(ctx, width, height);
    }

    /** Shared panorama renderer for Mono screens and the vanilla title screen. */
    public static void drawMonoPanorama(DrawContext ctx, int width, int height) {
        if (width <= 0 || height <= 0) return;
        ctx.fill(0, 0, width, height, 0xFF03050B);
        SkinManager.ensureResource(MONO_PANORAMA, true);
        double seconds = System.nanoTime() / 1_000_000_000.0;
        float cover = Math.max(width / (float) PANORAMA_WIDTH, height / (float) PANORAMA_HEIGHT) * 1.14f;
        float freeX = Math.max(0f, PANORAMA_WIDTH * cover - width);
        float freeY = Math.max(0f, PANORAMA_HEIGHT * cover - height);
        float ox = -freeX * (0.5f + 0.28f * (float) Math.sin(seconds * 0.055));
        float oy = -freeY * (0.5f + 0.22f * (float) Math.sin(seconds * 0.037 + 1.2));
        var matrices = ctx.getMatrices();
        matrices.push();
        matrices.translate(ox, oy, 0f);
        matrices.scale(cover, cover, 1f);
        ctx.drawTexture(MONO_PANORAMA, 0, 0, 0f, 0f, PANORAMA_WIDTH, PANORAMA_HEIGHT, PANORAMA_WIDTH, PANORAMA_HEIGHT);
        matrices.pop();
    }

    /**
     * Draws the frosted backdrop behind a Mono screen: the game world (or Mono's
     * custom panorama on the title screen) is blurred, then a configurable navy
     * glass tint is laid on top.
     */
    protected void renderDim(DrawContext ctx, float delta, int minimumPercent) {
        if (client != null) {
            if (client.world == null) renderMonoPanorama(ctx);
            applyBlur(delta);
        }
        int dim = Math.max(minimumPercent, UiConfig.dim());
        float f = Math.max(0, Math.min(100, dim)) / 100f;
        int alpha = Math.round(f * 255f * 0.92f);
        int top = (alpha << 24) | 0x0B0E14;
        int bottom = (alpha << 24) | 0x05070A;
        ctx.fillGradient(0, 0, width, height, top, bottom);
        // Faint accent haze bleeding in from the top edge.
        int haze = Math.round(f * 24f);
        if (haze > 0 && height > 4) {
            int accent = UiTheme.accent();
            ctx.fillGradient(0, 0, width, Math.max(1, height / 2),
                    (haze << 24) | (accent & 0x00FFFFFF), accent & 0x00FFFFFF);
        }
    }

    protected void renderWindow(DrawContext ctx, int x, int y, int w, int h) {
        UiDraw.glassWindow(ctx, x, y, w, h, 14);
    }

    protected void renderClosePill(DrawContext ctx, double mx, double my, int rightX, int y) {
        int w = 26, h = 14;
        int x = rightX - w;
        boolean hov = hovered(mx, my, x, y, w, h);
        UiDraw.panel(ctx, x, y, w, h, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG,
                hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER, 7);
        UiDraw.textCentered(ctx, textRenderer, "ESC", x + w / 2, y + 3, hov ? UiTheme.TEXT : UiTheme.MUTED, false);
        registerHit(x, y, w, h, this::close);
    }
}
