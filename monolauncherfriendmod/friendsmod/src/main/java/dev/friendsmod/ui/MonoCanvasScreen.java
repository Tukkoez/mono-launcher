package dev.friendsmod.ui;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

public abstract class MonoCanvasScreen extends Screen {
    protected record Hit(int x, int y, int w, int h, Runnable action) {
        boolean contains(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    protected final Screen parent;
    protected final List<Hit> hits = new ArrayList<>();
    protected final List<MonoInput> inputs = new ArrayList<>();
    protected MonoInput activeInput;
    private boolean clipActive;
    private int clipX, clipY, clipW, clipH;

    protected MonoCanvasScreen(Screen parent, Text title) {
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

    TextRenderer font() {
        return textRenderer;
    }

    void hit(int x, int y, int w, int h, Runnable action) {
        registerHit(x, y, w, h, action);
    }

    boolean hoveredAt(double mx, double my, int x, int y, int w, int h) {
        return hovered(mx, my, x, y, w, h);
    }

    void drawInput(DrawContext ctx, MonoInput input, int x, int y, int w, int h, double mx, double my) {
        uiInput(ctx, input, x, y, w, h, mx, my);
    }

    void focusField(MonoInput input) {
        focusInput(input);
    }

    void blurFields() {
        blurInputs();
    }

    void clipHits(int x, int y, int w, int h) {
        setHitClip(x, y, w, h);
    }

    void clearClipHits() {
        clearHitClip();
    }

    void openScreen(Screen screen) {
        if (client != null) client.setScreen(screen);
    }

    protected void uiInput(DrawContext ctx, MonoInput input, int x, int y, int w, int h, double mx, double my) {
        input.setBounds(x, y, w, h);
        input.render(ctx, textRenderer, (int) mx, (int) my, UiTheme.accent());
    }

    protected void focusInput(MonoInput target) {
        for (MonoInput in : inputs) in.blur();
        activeInput = target;
        target.focus();
    }

    protected void blurInputs() {
        for (MonoInput in : inputs) in.blur();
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

    protected void handleFilesDropped(List<Path> paths) { }

    protected void cycleInput() {
        if (inputs.isEmpty()) return;
        int idx = activeInput == null ? -1 : inputs.indexOf(activeInput);
        MonoInput next = inputs.get((idx + 1) % inputs.size());
        focusInput(next);
    }

    protected void renderBackdrop(DrawContext ctx, float delta) {
        if (client == null) return;
        if (client.world == null) renderPanoramaBackground(ctx, delta);
        if (UiConfig.blur()) applyBlur(delta);
        int dim = UiConfig.dim();
        float f = Math.max(0, Math.min(100, dim)) / 100f;
        int alpha = Math.round(f * 255f * 0.94f);
        int top = (alpha << 24) | 0x0E1016;
        int bottom = (alpha << 24) | 0x06070A;
        ctx.fillGradient(0, 0, width, height, top, bottom);
        int accent = UiTheme.accent();
        int haze = Math.round(f * 14f);
        if (haze > 0) {
            ctx.fillGradient(0, 0, width, Math.max(1, height / 2),
                    (haze << 24) | (accent & 0x00FFFFFF), accent & 0x00FFFFFF);
        }
        ctx.fillGradient(0, 0, Math.max(1, width / 6), height, 0x40000000, 0x00000000);
        ctx.fillGradient(width - Math.max(1, width / 6), 0, width, height, 0x00000000, 0x40000000);
    }

    @Override
    public boolean mouseClicked(double mx, double my, int button) {
        if (button != 0) return super.mouseClicked(mx, my, button);
        for (MonoInput in : inputs) {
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
    public void filesDragged(List<Path> paths) {
        super.filesDragged(paths);
        if (paths != null && !paths.isEmpty()) handleFilesDropped(paths);
    }
}
