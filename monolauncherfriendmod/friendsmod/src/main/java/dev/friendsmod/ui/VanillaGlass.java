package dev.friendsmod.ui;

import net.minecraft.client.gui.DrawContext;

/**
 * Glass skins for vanilla Minecraft widgets and HUD sprites. The client mixins
 * redirect calls to the vanilla sprite ids here so menus, options, tooltips and
 * the hotbar share the Mono liquid-glass look and accent colour.
 */
public final class VanillaGlass {
    /** Returns {@code true} when the sprite was handled (the vanilla draw is then skipped). */
    public static boolean draw(DrawContext ctx, String path, int x, int y, int w, int h) {
        if (w <= 0 || h <= 0) return false;
        switch (path) {
            case "widget/button" -> button(ctx, x, y, w, h, false, true);
            case "widget/button_highlighted" -> button(ctx, x, y, w, h, true, true);
            case "widget/button_disabled" -> button(ctx, x, y, w, h, false, false);

            case "widget/text_field" -> input(ctx, x, y, w, h, false);
            case "widget/text_field_highlighted" -> input(ctx, x, y, w, h, true);

            case "widget/slider" -> sliderTrack(ctx, x, y, w, h, false);
            case "widget/slider_highlighted" -> sliderTrack(ctx, x, y, w, h, true);
            case "widget/slider_handle" -> sliderHandle(ctx, x, y, w, h, false);
            case "widget/slider_handle_highlighted" -> sliderHandle(ctx, x, y, w, h, true);

            case "widget/checkbox" -> checkbox(ctx, x, y, w, h, false, false);
            case "widget/checkbox_highlighted" -> checkbox(ctx, x, y, w, h, false, true);
            case "widget/checkbox_selected" -> checkbox(ctx, x, y, w, h, true, false);
            case "widget/checkbox_selected_highlighted" -> checkbox(ctx, x, y, w, h, true, true);

            case "widget/tab" -> tab(ctx, x, y, w, h, false, false);
            case "widget/tab_highlighted" -> tab(ctx, x, y, w, h, false, true);
            case "widget/tab_selected" -> tab(ctx, x, y, w, h, true, false);
            case "widget/tab_selected_highlighted" -> tab(ctx, x, y, w, h, true, true);

            case "widget/scroller_background" -> scrollerBackground(ctx, x, y, w, h);
            case "widget/scroller" -> scrollerThumb(ctx, x, y, w, h);

            case "widget/page_forward" -> page(ctx, x, y, w, h, true, false);
            case "widget/page_forward_highlighted" -> page(ctx, x, y, w, h, true, true);
            case "widget/page_backward" -> page(ctx, x, y, w, h, false, false);
            case "widget/page_backward_highlighted" -> page(ctx, x, y, w, h, false, true);

            case "popup/background" -> popup(ctx, x, y, w, h);

            case "hud/hotbar" -> hotbar(ctx, x, y, w, h);
            case "hud/hotbar_selection" -> hotbarSelection(ctx, x, y, w, h);
            case "hud/hotbar_offhand_left" -> offhand(ctx, x, y, w, h, true);
            case "hud/hotbar_offhand_right" -> offhand(ctx, x, y, w, h, false);

            default -> {
                return false;
            }
        }
        return true;
    }

    private static void button(DrawContext ctx, int x, int y, int w, int h, boolean hovered, boolean enabled) {
        int r = Math.min(9, h / 2);
        int accent = UiTheme.accent();
        if (!enabled) {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0x751B1F26, 0x7515191F, 0x1FFFFFFF, false);
        } else if (hovered) {
            UiDraw.glow(ctx, x, y, w, h, r, accent, 2);
            int top = UiTheme.tint(0xD4343B48, accent, 0.16f);
            int bottom = UiTheme.tint(0xC92A303B, accent, 0.10f);
            int border = UiTheme.mix(0x8CFFFFFF, accent, 0.32f);
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, top, bottom, border, true);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xB3282D37, 0xAD20242C, 0x3DFFFFFF, true);
        }
    }

    private static void input(DrawContext ctx, int x, int y, int w, int h, boolean focused) {
        int r = Math.min(8, h / 2);
        int accent = UiTheme.accent();
        if (focused) {
            UiDraw.glow(ctx, x, y, w, h, r, accent, 2);
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xBF161B23, 0xB310141A,
                    UiTheme.mix(0x99FFFFFF, accent, 0.55f), true);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xAD13171D, 0xA60E1116, 0x38FFFFFF, true);
        }
    }

    private static void sliderTrack(DrawContext ctx, int x, int y, int w, int h, boolean highlighted) {
        int r = Math.min(10, h / 2);
        int accent = UiTheme.accent();
        if (highlighted) {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xB3161B23, 0xAD10141A,
                    UiTheme.mix(0x99FFFFFF, accent, 0.45f), true);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xA612161C, 0xA60D1015, 0x33FFFFFF, true);
        }
    }

    private static void sliderHandle(DrawContext ctx, int x, int y, int w, int h, boolean highlighted) {
        int accent = UiTheme.accent();
        int hx = x + 1;
        int hy = y + 1;
        int hw = Math.max(2, w - 2);
        int hh = Math.max(2, h - 2);
        int r = Math.min(4, Math.min(hw, hh) / 2);
        if (highlighted) {
            UiDraw.glow(ctx, hx, hy, hw, hh, r, accent, 2);
            UiDraw.drawGlassRect(ctx, hx, hy, hw, hh, r,
                    UiTheme.lighten(accent, 0.34f), UiTheme.lighten(accent, 0.05f), 0xA6FFFFFF, false);
        } else {
            UiDraw.drawGlassRect(ctx, hx, hy, hw, hh, r,
                    UiTheme.lighten(accent, 0.20f), UiTheme.darken(accent, 0.06f), 0x80FFFFFF, false);
        }
    }

    private static void checkbox(DrawContext ctx, int x, int y, int w, int h, boolean checked, boolean hovered) {
        int size = Math.min(w, h);
        int r = Math.max(2, Math.min(4, size / 2));
        int accent = UiTheme.accent();
        if (checked) {
            if (hovered) UiDraw.glow(ctx, x, y, w, h, r, accent, 2);
            int border = hovered ? 0xCCFFFFFF : 0x99FFFFFF;
            UiDraw.drawGlassRect(ctx, x, y, w, h, r,
                    UiTheme.lighten(accent, 0.26f), UiTheme.darken(accent, 0.08f), border, true);
            UiDraw.icon(ctx, "check", x + (w - 9) / 2, y + (h - 9) / 2, UiTheme.onAccent());
        } else if (hovered) {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xBF303743, 0xB3252A33,
                    UiTheme.mix(0x99FFFFFF, accent, 0.35f), false);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xB3212630, 0xAD181C23, 0x52FFFFFF, false);
        }
    }

    private static void tab(DrawContext ctx, int x, int y, int w, int h, boolean selected, boolean hovered) {
        int r = Math.min(8, Math.min(w, h) / 2);
        int accent = UiTheme.accent();
        if (selected) {
            int top = UiTheme.tint(0xD22E3440, accent, 0.30f);
            int bottom = UiTheme.tint(0xC7242932, accent, 0.24f);
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, top, bottom, UiTheme.mix(0x99FFFFFF, accent, 0.45f), true);
        } else if (hovered) {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xAD343A46, 0xA6282D36, 0x5CFFFFFF, true);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0x99222730, 0x931B1F26, 0x33FFFFFF, true);
        }
    }

    private static void scrollerBackground(DrawContext ctx, int x, int y, int w, int h) {
        int r = Math.min(w, h) / 2;
        UiDraw.roundRect(ctx, x, y, w, h, r, 0x1FFFFFFF);
    }

    private static void scrollerThumb(DrawContext ctx, int x, int y, int w, int h) {
        int r = Math.min(w, h) / 2;
        UiDraw.roundRectGradient(ctx, x, y, w, h, r, 0x99FFFFFF, 0x59FFFFFF);
    }

    private static void page(DrawContext ctx, int x, int y, int w, int h, boolean forward, boolean hovered) {
        int r = Math.min(7, h / 2);
        int accent = UiTheme.accent();
        if (hovered) {
            UiDraw.glow(ctx, x, y, w, h, r, accent, 2);
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xCC323946, 0xC2282D37,
                    UiTheme.mix(0x99FFFFFF, accent, 0.35f), true);
        } else {
            UiDraw.drawGlassRect(ctx, x, y, w, h, r, 0xA6272C35, 0xA61F232A, 0x3DFFFFFF, true);
        }
        UiDraw.icon(ctx, forward ? "chevron_right" : "chevron_left",
                x + (w - 9) / 2, y + (h - 9) / 2, hovered ? UiTheme.TEXT : UiTheme.MUTED);
    }

    private static void popup(DrawContext ctx, int x, int y, int w, int h) {
        UiDraw.shadow(ctx, x, y, w, h, 10);
        UiDraw.drawGlassRect(ctx, x, y, w, h, 10, 0xE61A1E26, 0xDB12151B, 0x47FFFFFF, true);
    }

    private static void hotbar(DrawContext ctx, int x, int y, int w, int h) {
        UiDraw.roundRect(ctx, x - 1, y, w + 2, h + 2, 11, 0x33000000);
        UiDraw.drawGlassRect(ctx, x, y, w, h, 9, 0xC21A1E26, 0xB812151B, 0x47FFFFFF, true);
        int slot = 20;
        for (int i = 0; i < 9; i++) {
            int sx = x + 1 + i * slot;
            int sy = y + 1;
            UiDraw.roundRect(ctx, sx, sy, slot, h - 2, 5, 0x28FFFFFF);
            UiDraw.roundRectGradient(ctx, sx + 1, sy + 1, slot - 2, h - 4, 4, 0x99101419, 0xA60B0D12);
        }
    }

    private static void hotbarSelection(DrawContext ctx, int x, int y, int w, int h) {
        int accent = UiTheme.accent();
        int r = 10;
        UiDraw.glow(ctx, x + 1, y + 1, w - 2, h - 2, r - 1, accent, 2);
        UiDraw.roundRectGradient(ctx, x + 2, y + 2, w - 4, h - 4, r - 2,
                UiTheme.withAlpha(accent, 40), UiTheme.withAlpha(accent, 14));
        UiDraw.ring(ctx, x, y, w, h, r, 2, UiTheme.mix(0xE6FFFFFF, accent, 0.45f));
        UiDraw.hGradient(ctx, x + r, x + w - r, y + 2, 0x99FFFFFF, 0x22FFFFFF);
    }

    private static void offhand(DrawContext ctx, int x, int y, int w, int h, boolean left) {
        UiDraw.roundRect(ctx, x - 1, y - 1, w + 2, h + 2, 10, 0x33000000);
        UiDraw.drawGlassRect(ctx, x, y, w, h, 9, 0xC21A1E26, 0xB812151B, 0x47FFFFFF, true);
        int slotX = left ? x + w - 23 : x + 1;
        int slotY = y + 1;
        UiDraw.roundRect(ctx, slotX, slotY, 22, h - 2, 5, 0x28FFFFFF);
        UiDraw.roundRectGradient(ctx, slotX + 1, slotY + 1, 20, h - 4, 4, 0x99101419, 0xA60B0D12);
    }

    private VanillaGlass() { }
}
