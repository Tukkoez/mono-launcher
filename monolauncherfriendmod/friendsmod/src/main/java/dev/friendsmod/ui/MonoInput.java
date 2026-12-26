package dev.friendsmod.ui;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import org.lwjgl.glfw.GLFW;

public final class MonoInput {
    public static final int NAME = 0;
    public static final int TEXT = 1;

    public final int mode;
    public String text = "";
    public String placeholder;
    public int maxLength;
    public boolean focused;
    public Runnable onSubmit;

    private int cursor = 0;
    private int scrollPx = 0;
    private long focusAt = 0;

    public int x, y, w, h;

    public MonoInput(int mode, String placeholder, int maxLength) {
        this.mode = mode;
        this.placeholder = placeholder;
        this.maxLength = maxLength;
    }

    public void setBounds(int x, int y, int w, int h) {
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
    }

    public boolean contains(double mx, double my) {
        return mx >= x && mx < x + w && my >= y && my < y + h;
    }

    public void focus() {
        focused = true;
        cursor = text.length();
        focusAt = System.currentTimeMillis();
    }

    public void blur() {
        focused = false;
    }

    public void setText(String value) {
        String clean = value == null ? "" : sanitize(value);
        text = clean.length() > maxLength ? clean.substring(0, maxLength) : clean;
        cursor = text.length();
        scrollPx = 0;
    }

    public void clear() {
        text = "";
        cursor = 0;
        scrollPx = 0;
    }

    private boolean allow(char c) {
        if (mode == NAME) {
            return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
        }
        return c >= 32 && c != 127 && c != '\u00a7';
    }

    private String sanitize(String value) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (allow(c)) sb.append(c);
        }
        return sb.toString();
    }

    public boolean keyPressed(int keyCode, int modifiers) {
        if (!focused) return false;
        boolean ctrl = (modifiers & GLFW.GLFW_MOD_CONTROL) != 0
                || (modifiers & GLFW.GLFW_MOD_SUPER) != 0
                || Screen.hasControlDown();
        if (keyCode == GLFW.GLFW_KEY_BACKSPACE) {
            if (cursor > 0) {
                text = text.substring(0, cursor - 1) + text.substring(cursor);
                cursor--;
            }
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_DELETE) {
            if (cursor < text.length()) text = text.substring(0, cursor) + text.substring(cursor + 1);
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_LEFT) {
            cursor = Math.max(0, cursor - 1);
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_RIGHT) {
            cursor = Math.min(text.length(), cursor + 1);
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_HOME) {
            cursor = 0;
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_END) {
            cursor = text.length();
            return true;
        }
        if (ctrl && keyCode == GLFW.GLFW_KEY_A) {
            cursor = text.length();
            return true;
        }
        if (ctrl && keyCode == GLFW.GLFW_KEY_U) {
            clear();
            return true;
        }
        if (ctrl && keyCode == GLFW.GLFW_KEY_V) {
            try {
                String clip = MinecraftClient.getInstance().keyboard.getClipboard();
                if (clip != null) insert(clip);
            } catch (Throwable ignored) { }
            return true;
        }
        return false;
    }

    public boolean charTyped(char chr, int modifiers) {
        if (!focused) return false;
        if ((modifiers & (GLFW.GLFW_MOD_CONTROL | GLFW.GLFW_MOD_SUPER | GLFW.GLFW_MOD_ALT)) != 0) return true;
        if (!allow(chr)) return false;
        if (text.length() >= maxLength) return true;
        text = text.substring(0, cursor) + chr + text.substring(cursor);
        cursor++;
        return true;
    }

    private void insert(String raw) {
        if (raw == null) return;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < raw.length() && text.length() + sb.length() < maxLength; i++) {
            char c = raw.charAt(i);
            if (allow(c)) sb.append(c);
        }
        if (sb.length() == 0) return;
        text = text.substring(0, cursor) + sb + text.substring(cursor);
        cursor += sb.length();
    }

    public void render(DrawContext ctx, TextRenderer tr, int mouseX, int mouseY, int accent) {
        boolean hover = contains(mouseX, mouseY);
        int border = focused ? accent : (hover ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
        int r = MonoDraw.radiusFor(6);
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.INPUT_BG, border, 6);
        if (focused && r > 0) {
            MonoDraw.roundRect(ctx, x, y, w, h, r, 0);
        }

        int avail = Math.max(8, w - 14);
        int curPx = MonoFont.width(tr, text.substring(0, Math.min(cursor, text.length())), MonoFont.MEDIUM);
        int totalPx = MonoFont.width(tr, text, MonoFont.MEDIUM);
        if (curPx - scrollPx > avail) scrollPx = curPx - avail;
        if (curPx - scrollPx < 0) scrollPx = curPx;
        scrollPx = Math.max(0, Math.min(scrollPx, Math.max(0, totalPx - avail)));

        int ty = y + (h - 8) / 2;
        ctx.enableScissor(x + 2, y + 1, x + w - 2, y + h - 1);
        if (text.isEmpty()) {
            if (placeholder != null && !placeholder.isEmpty()) {
                MonoFont.draw(ctx, tr, MonoDraw.truncate(tr, placeholder, avail), x + 7, ty, UiTheme.FAINT, false, MonoFont.MEDIUM);
            }
        } else {
            MonoFont.draw(ctx, tr, text, x + 7 - scrollPx, ty, UiTheme.TEXT, false, MonoFont.MEDIUM);
        }
        if (focused) {
            long elapsed = System.currentTimeMillis() - focusAt;
            boolean show = elapsed < 450 || ((elapsed / 530) % 2 == 0);
            if (show) {
                int cx = x + 7 + curPx - scrollPx;
                ctx.fill(cx, y + (h - 9) / 2, cx + 1, y + (h + 9) / 2, accent);
            }
        }
        ctx.disableScissor();
    }
}
