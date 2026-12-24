package dev.friendsmod.ui;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;

import java.util.ArrayList;
import java.util.List;

/** Drawing helpers for the liquid-glass Mono UI and vanilla widget skins. */
public final class UiDraw {
    public enum Style { PRIMARY, SECONDARY, DANGER, GHOST }

    /** Resolves a corner radius honouring the "Rounded panels" preference. */
    public static int radiusFor(int radius) {
        return UiConfig.rounded() ? Math.max(0, radius) : 0;
    }

    /**
     * Anti-aliased rounded rectangle. Uses one scanline per row so translucent
     * glass fills never overlap (which would double-blend the alpha).
     */
    public static void roundRect(DrawContext ctx, int x, int y, int w, int h, int radius, int color) {
        if (w <= 0 || h <= 0 || (color >>> 24) == 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        if (r <= 0) {
            ctx.fill(x, y, x + w, y + h, color);
            return;
        }
        for (int row = 0; row < r; row++) {
            double inset = rowInset(row, h, r);
            fillRoundedRow(ctx, x, y + row, w, inset, color);
            fillRoundedRow(ctx, x, y + h - 1 - row, w, inset, color);
        }
        if (h - 2 * r > 0) ctx.fill(x, y + r, x + w, y + h - r, color);
    }

    /** Rounded rectangle filled with a vertical gradient. */
    public static void roundRectGradient(DrawContext ctx, int x, int y, int w, int h, int radius, int top, int bottom) {
        if (w <= 0 || h <= 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        boolean clearTop = (top >>> 24) == 0;
        boolean clearBottom = (bottom >>> 24) == 0;
        if (clearTop && clearBottom) return;
        if (r <= 0) {
            if (clearTop) {
                // fillGradient needs both colours; the top row is transparent either way.
                ctx.fillGradient(x, y, x + w, y + h, UiTheme.withAlpha(bottom, 0), bottom);
            } else if (clearBottom) {
                ctx.fillGradient(x, y, x + w, y + h, top, UiTheme.withAlpha(top, 0));
            } else {
                ctx.fillGradient(x, y, x + w, y + h, top, bottom);
            }
            return;
        }
        for (int row = 0; row < h; row++) {
            float t = h <= 1 ? 0f : row / (float) (h - 1);
            int c = UiTheme.mix(top, bottom, t);
            if ((c >>> 24) == 0) continue;
            fillRoundedRow(ctx, x, y + row, w, rowInset(row, h, r), c);
        }
    }

    private static double rowInset(int row, int h, int r) {
        int fromEdge = Math.min(row, h - 1 - row);
        if (fromEdge >= r) return 0.0;
        double dy = r - fromEdge - 0.5;
        double span = Math.sqrt(Math.max(0.0, (double) r * r - dy * dy));
        return Math.max(0.0, r - span);
    }

    private static void fillRoundedRow(DrawContext ctx, int x, int yRow, int w, double inset, int color) {
        int alpha = (color >>> 24) & 0xFF;
        if (alpha == 0) return;
        int first = (int) Math.ceil(inset);
        int right = w - first;
        if (right <= first) return;
        int rgb = color & 0x00FFFFFF;
        double cov = first - inset;
        if (cov > 0.001 && first > 0) {
            int a = (int) Math.round(alpha * cov);
            if (a > 0) {
                int edge = (a << 24) | rgb;
                ctx.fill(x + first - 1, yRow, x + first, yRow + 1, edge);
                ctx.fill(x + right, yRow, x + right + 1, yRow + 1, edge);
            }
        }
        ctx.fill(x + first, yRow, x + right, yRow + 1, color);
    }

    /** 1px-high horizontal gradient line, split into a few smooth steps. */
    public static void hGradient(DrawContext ctx, int x1, int x2, int y, int c1, int c2) {
        int w = x2 - x1;
        if (w <= 0) return;
        int steps = Math.max(1, Math.min(24, w / 3));
        for (int i = 0; i < steps; i++) {
            int sx = x1 + (int) Math.round((double) i * w / steps);
            int ex = x1 + (int) Math.round((double) (i + 1) * w / steps);
            if (ex <= sx) continue;
            int c = UiTheme.mix(c1, c2, (i + 0.5f) / steps);
            if ((c >>> 24) == 0) continue;
            ctx.fill(sx, y, ex, y + 1, c);
        }
    }

    private static void verticalFade(DrawContext ctx, int x, int y, int len, int c1, int c2) {
        if (len <= 0) return;
        ctx.fillGradient(x, y, x + 1, y + len, c1, c2);
    }

    /**
     * Core glass surface with explicit radius: tinted rim, translucent gradient,
     * top specular highlight and a faint accent refraction line at the bottom.
     */
    public static void drawGlassRect(DrawContext ctx, int x, int y, int w, int h, int radiusPx,
                                     int top, int bottom, int border, boolean sheen) {
        if (w <= 0 || h <= 0) return;
        int r = Math.min(Math.max(0, radiusPx), Math.min(w, h) / 2);
        boolean borderOn = border != 0 && (border >>> 24) != 0;
        if (borderOn) {
            roundRect(ctx, x, y, w, h, r, border);
            if (w > 2 && h > 2) {
                roundRectGradient(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1), top, bottom);
            }
        } else {
            roundRectGradient(ctx, x, y, w, h, r, top, bottom);
        }
        if (sheen && w > r * 2 + 6 && h >= 12) {
            hGradient(ctx, x + r, x + w - r, y + 1, UiTheme.withAlpha(0xFFFFFFFF, 46), UiTheme.withAlpha(0xFFFFFFFF, 8));
            if (h >= 22) {
                hGradient(ctx, x + r, x + w - r, y + h - 2,
                        UiTheme.withAlpha(0xFFFFFFFF, 0), UiTheme.withAlpha(UiTheme.accent(), 44));
            }
        }
    }

    /** Soft outer halo used for hovered accent controls. */
    public static void glow(DrawContext ctx, int x, int y, int w, int h, int radiusPx, int color, int layers) {
        int n = Math.max(1, Math.min(4, layers));
        for (int i = n; i >= 1; i--) {
            int a = 14 + (n - i) * 7;
            int nw = w + i * 2;
            int nh = h + i * 2;
            int nr = Math.min(radiusPx + i, Math.min(nw, nh) / 2);
            roundRect(ctx, x - i, y - i, nw, nh, nr, UiTheme.withAlpha(color, a));
        }
    }

    /** Draws only the border ring of a rounded rectangle (interior stays untouched). */
    public static void ring(DrawContext ctx, int x, int y, int w, int h, int radius, int thickness, int color) {
        if (w <= 0 || h <= 0 || thickness <= 0 || (color >>> 24) == 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        int t = Math.min(thickness, Math.min(w, h) / 2);
        int alpha = (color >>> 24) & 0xFF;
        int rgb = color & 0x00FFFFFF;
        if (r <= 0) {
            ctx.fill(x, y, x + w, y + t, color);
            ctx.fill(x, y + h - t, x + w, y + h, color);
            ctx.fill(x, y + t, x + t, y + h - t, color);
            ctx.fill(x + w - t, y + t, x + w, y + h - t, color);
            return;
        }
        int holeW = w - 2 * t;
        int holeH = h - 2 * t;
        int holeR = Math.max(0, r - t);
        for (int row = 0; row < h; row++) {
            double inset = rowInset(row, h, r);
            int first = (int) Math.ceil(inset);
            int right = w - first;
            if (right <= first) continue;
            int iy = row - t;
            if (iy < 0 || iy >= holeH || holeW <= 0) {
                fillRingRow(ctx, x, y + row, w, inset, -1, -1, color, alpha, rgb);
            } else {
                double innerInset = rowInset(iy, holeH, Math.min(holeR, Math.min(holeW, holeH) / 2));
                int holeFirst = t + (int) Math.ceil(innerInset);
                int holeLast = w - holeFirst;
                if (holeLast <= holeFirst) {
                    fillRingRow(ctx, x, y + row, w, inset, -1, -1, color, alpha, rgb);
                } else {
                    fillRingRow(ctx, x, y + row, w, inset,
                            Math.max(first, holeFirst), Math.min(right, holeLast), color, alpha, rgb);
                }
            }
        }
    }

    private static void fillRingRow(DrawContext ctx, int x, int yRow, int w, double inset,
                                    int holeStart, int holeEnd, int color, int alpha, int rgb) {
        int first = (int) Math.ceil(inset);
        int right = w - first;
        if (right <= first) return;
        double cov = first - inset;
        int edgeAlpha = cov > 0.001 && first > 0 ? (int) Math.round(alpha * cov) : 0;
        boolean hasHole = holeEnd > holeStart;
        if (!hasHole) {
            if (edgeAlpha > 0) {
                int edge = (edgeAlpha << 24) | rgb;
                ctx.fill(x + first - 1, yRow, x + first, yRow + 1, edge);
                ctx.fill(x + right, yRow, x + right + 1, yRow + 1, edge);
            }
            ctx.fill(x + first, yRow, x + right, yRow + 1, color);
            return;
        }
        // Left border strip [first, holeStart) and right strip [holeEnd, right).
        if (holeStart > first) {
            if (edgeAlpha > 0) ctx.fill(x + first - 1, yRow, x + first, yRow + 1, (edgeAlpha << 24) | rgb);
            ctx.fill(x + first, yRow, x + holeStart, yRow + 1, color);
        }
        if (right > holeEnd) {
            ctx.fill(x + holeEnd, yRow, x + right, yRow + 1, color);
            if (edgeAlpha > 0) ctx.fill(x + right, yRow, x + right + 1, yRow + 1, (edgeAlpha << 24) | rgb);
        }
    }

    /** Glass panel honouring the "Rounded panels" preference. */
    public static void panel(DrawContext ctx, int x, int y, int w, int h, int fill, int border, int radius) {
        if (w <= 0 || h <= 0) return;
        int r = radiusFor(radius);
        if (fill == 0) {
            if (border != 0 && (border >>> 24) != 0) roundRect(ctx, x, y, w, h, r, border);
            return;
        }
        boolean tall = h >= 8;
        int top = tall ? UiTheme.lighten(fill, 0.10f) : fill;
        int bottom = tall ? UiTheme.darken(fill, 0.12f) : fill;
        drawGlassRect(ctx, x, y, w, h, r, top, bottom, border, tall && h >= 12);
    }

    /** Main floating glass window with soft shadow, accent wash and specular rims. */
    public static void glassWindow(DrawContext ctx, int x, int y, int w, int h, int radius) {
        int r = radiusFor(radius);
        shadow(ctx, x, y, w, h, r);
        int accent = UiTheme.accent();
        if (r <= 0) {
            drawGlassRect(ctx, x, y, w, h, 0, UiTheme.WINDOW_TOP, UiTheme.WINDOW_BOTTOM, 0x40FFFFFF, false);
            hGradient(ctx, x + 1, x + w - 1, y + 1, UiTheme.withAlpha(0xFFFFFFFF, 70), UiTheme.withAlpha(0xFFFFFFFF, 12));
            hGradient(ctx, x + 1, x + w - 1, y + h - 2, UiTheme.withAlpha(0xFFFFFFFF, 0), UiTheme.withAlpha(accent, 40));
            return;
        }
        roundRect(ctx, x, y, w, h, r, 0x47FFFFFF);
        roundRectGradient(ctx, x + 1, y + 1, w - 2, h - 2, r - 1, UiTheme.WINDOW_TOP, UiTheme.WINDOW_BOTTOM);
        int glowH = Math.min(h - 2, Math.max(48, (int) (h * 0.52f)));
        if (w > 2 && glowH > 2) {
            roundRectGradient(ctx, x + 1, y + 1, w - 2, glowH, r - 1,
                    UiTheme.withAlpha(accent, 26), UiTheme.withAlpha(accent, 0));
        }
        hGradient(ctx, x + r, x + w - r, y + 1, UiTheme.withAlpha(0xFFFFFFFF, 84), UiTheme.withAlpha(0xFFFFFFFF, 14));
        if (h > r * 2 + 20) {
            int len = Math.min(70, (h - r * 2) / 2);
            verticalFade(ctx, x + 1, y + r + 1, len, UiTheme.withAlpha(0xFFFFFFFF, 46), UiTheme.withAlpha(0xFFFFFFFF, 0));
        }
        hGradient(ctx, x + r, x + w - r, y + h - 2,
                UiTheme.withAlpha(0xFFFFFF, 10), UiTheme.withAlpha(accent, 56));
    }

    /** Darker glass rail used for the sidebar. */
    public static void sidebar(DrawContext ctx, int x, int y, int w, int h, int radius) {
        int r = radiusFor(radius);
        if (r <= 0) {
            drawGlassRect(ctx, x, y, w, h, 0, UiTheme.SIDEBAR_TOP, UiTheme.SIDEBAR_BOTTOM, 0x33FFFFFF, false);
            return;
        }
        roundRect(ctx, x, y, w, h, r, 0x30FFFFFF);
        roundRectGradient(ctx, x + 1, y + 1, w - 2, h - 2, r - 1, UiTheme.SIDEBAR_TOP, UiTheme.SIDEBAR_BOTTOM);
        int glowH = Math.min(h - 2, 90);
        if (w > 2 && glowH > 2) {
            roundRectGradient(ctx, x + 1, y + 1, w - 2, glowH, r - 1,
                    UiTheme.withAlpha(UiTheme.accent(), 20), UiTheme.withAlpha(UiTheme.accent(), 0));
        }
        hGradient(ctx, x + r, x + w - r, y + 1, UiTheme.withAlpha(0xFFFFFFFF, 64), UiTheme.withAlpha(0xFFFFFFFF, 10));
    }

    public static void circle(DrawContext ctx, int cx, int cy, int radius, int color) {
        roundRect(ctx, cx - radius, cy - radius, radius * 2, radius * 2, radius, color);
    }

    @Deprecated
    public static void shadow(DrawContext ctx, int x, int y, int w, int h) {
        shadow(ctx, x, y, w, h, UiConfig.rounded() ? 12 : 0);
    }

    public static void shadow(DrawContext ctx, int x, int y, int w, int h, int radiusPx) {
        if (w <= 0 || h <= 0) return;
        int baseR = Math.min(radiusPx, Math.min(w, h) / 2);
        for (int i = 5; i >= 1; i--) {
            int grow = i * 2;
            int alpha = 6 + (5 - i) * 5;
            int sr = baseR <= 0 ? 0 : baseR + grow / 2;
            roundRect(ctx, x - grow, y - grow + 3, w + grow * 2, h + grow * 2, sr, alpha << 24);
        }
    }

    public static void text(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        ctx.drawText(tr, s, x, y, color, shadow);
    }

    public static void textScaled(DrawContext ctx, TextRenderer tr, String s, float x, float y, float scale, int color) {
        var m = ctx.getMatrices();
        m.push();
        m.translate(x, y, 0f);
        m.scale(scale, scale, 1f);
        ctx.drawText(tr, s, 0, 0, color, false);
        m.pop();
    }

    public static int textWidth(TextRenderer tr, String s, float scale) {
        return Math.round(tr.getWidth(s) * scale);
    }

    public static void textCentered(DrawContext ctx, TextRenderer tr, String s, int cx, int y, int color, boolean shadow) {
        ctx.drawText(tr, s, cx - tr.getWidth(s) / 2, y, color, shadow);
    }

    public static String truncate(TextRenderer tr, String s, int maxWidth) {
        if (s == null) return "";
        if (maxWidth <= 0) return "";
        if (tr.getWidth(s) <= maxWidth) return s;
        String ellipsis = "...";
        int ew = tr.getWidth(ellipsis);
        if (maxWidth <= ew) return tr.getWidth(ellipsis) <= maxWidth ? ellipsis : "";
        int end = s.length();
        while (end > 0 && tr.getWidth(s.substring(0, end)) + ew > maxWidth) end--;
        return s.substring(0, end) + ellipsis;
    }

    public static List<String> wrap(TextRenderer tr, String s, int maxWidth) {
        List<String> lines = new ArrayList<>();
        if (s == null || s.isEmpty() || maxWidth <= 0) return lines;
        for (String paragraph : s.split("\n")) {
            String[] words = paragraph.split(" ");
            StringBuilder line = new StringBuilder();
            for (String word : words) {
                String candidate = line.length() == 0 ? word : line + " " + word;
                if (tr.getWidth(candidate) <= maxWidth) {
                    line = new StringBuilder(candidate);
                } else {
                    if (line.length() > 0) lines.add(line.toString());
                    if (tr.getWidth(word) > maxWidth) {
                        String rest = word;
                        while (tr.getWidth(rest) > maxWidth) {
                            int cut = rest.length();
                            while (cut > 1 && tr.getWidth(rest.substring(0, cut)) > maxWidth) cut--;
                            lines.add(rest.substring(0, cut));
                            rest = rest.substring(cut);
                        }
                        line = new StringBuilder(rest);
                    } else {
                        line = new StringBuilder(word);
                    }
                }
            }
            if (line.length() > 0) lines.add(line.toString());
        }
        return lines;
    }

    public static void button(DrawContext ctx, TextRenderer tr, int x, int y, int w, int h, String label, Style style,
                              boolean enabled, boolean hovered) {
        int r = radiusFor(Math.min(9, h / 2));
        int fg;
        switch (style) {
            case PRIMARY -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0x661A1E24, 0x6614181D, 0x1FFFFFFF, false);
                    fg = UiTheme.FAINT;
                } else {
                    int a = UiTheme.accent();
                    if (hovered) glow(ctx, x, y, w, h, r, a, 3);
                    int top = UiTheme.lighten(a, hovered ? 0.34f : 0.20f);
                    int bottom = UiTheme.darken(a, hovered ? 0.00f : 0.14f);
                    int border = UiTheme.mix(0x99FFFFFF, a, 0.45f);
                    drawGlassRect(ctx, x, y, w, h, r, top, bottom, border, true);
                    fg = UiTheme.onAccent();
                }
            }
            case DANGER -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0x661A1E24, 0x6614181D, 0x1FFFFFFF, false);
                    fg = UiTheme.FAINT;
                } else {
                    int d = UiTheme.DANGER;
                    if (hovered) glow(ctx, x, y, w, h, r, d, 2);
                    int top = UiTheme.tint(hovered ? 0xCC38262B : 0xB32C2126, d, 0.30f);
                    int bottom = UiTheme.tint(0xA6221A1E, d, 0.24f);
                    int border = UiTheme.mix(0x66FFFFFF, d, 0.60f);
                    drawGlassRect(ctx, x, y, w, h, r, top, bottom, border, true);
                    fg = hovered ? 0xFFFFE3E3 : 0xFFFFC9C9;
                }
            }
            case GHOST -> {
                if (hovered && enabled) {
                    roundRect(ctx, x, y, w, h, r, 0x1AFFFFFF);
                }
                fg = enabled ? (hovered ? UiTheme.TEXT : UiTheme.MUTED) : UiTheme.FAINT;
            }
            default -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0x591A1E24, 0x5914181D, 0x14FFFFFF, false);
                    fg = UiTheme.FAINT;
                } else if (hovered) {
                    int top = UiTheme.tint(UiTheme.CARD_HOVER_TOP, UiTheme.accent(), 0.10f);
                    int bottom = UiTheme.tint(UiTheme.CARD_HOVER_BOTTOM, UiTheme.accent(), 0.06f);
                    int border = UiTheme.mix(0x73FFFFFF, UiTheme.accent(), 0.30f);
                    drawGlassRect(ctx, x, y, w, h, r, top, bottom, border, true);
                    fg = UiTheme.TEXT;
                } else {
                    drawGlassRect(ctx, x, y, w, h, r, UiTheme.CARD_TOP, UiTheme.CARD_BOTTOM, 0x33FFFFFF, true);
                    fg = 0xF2FFFFFF;
                }
            }
        }
        String text = truncate(tr, label, w - 8);
        textCentered(ctx, tr, text, x + w / 2, y + (h - 8) / 2, fg, false);
    }

    public static void toggle(DrawContext ctx, int x, int y, boolean on, boolean enabled) {
        int w = 20, h = 10;
        int r = radiusFor(h / 2);
        if (!enabled) {
            drawGlassRect(ctx, x, y, w, h, r, 0x4D1A1E24, 0x4D15181D, 0x16FFFFFF, false);
        } else if (on) {
            int accent = UiTheme.accent();
            glow(ctx, x, y, w, h, r, accent, 2);
            int top = UiTheme.lighten(accent, 0.24f);
            int bottom = UiTheme.darken(accent, 0.08f);
            drawGlassRect(ctx, x, y, w, h, r, top, bottom, UiTheme.mix(0x80FFFFFF, accent, 0.35f), true);
        } else {
            drawGlassRect(ctx, x, y, w, h, r, 0x8C14181E, 0x8C0E1116, 0x40FFFFFF, true);
        }
        int kd = 8;
        int kx = on ? x + w - kd - 1 : x + 1;
        int ky = y + 1;
        int kr = radiusFor(kd / 2);
        roundRect(ctx, kx, ky + 1, kd, kd, kr, 0x55000000);
        roundRectGradient(ctx, kx, ky, kd, kd, kr, 0xFFFFFFFF, enabled ? 0xFFDDE3EA : 0xFF8E959D);
    }

    /** Glass slider track + knob at normalized position {@code p}. */
    public static void slider(DrawContext ctx, int x, int y, int w, float p, boolean hovered) {
        if (w <= 0) return;
        p = Math.max(0f, Math.min(1f, p));
        int accent = UiTheme.accent();
        roundRect(ctx, x - 1, y - 1, w + 2, 6, radiusFor(3), 0x30FFFFFF);
        roundRectGradient(ctx, x, y, w, 4, radiusFor(2), 0xA613171D, 0xC70B0D12);
        int fillW = Math.round(w * p);
        if (fillW > 0) {
            int fw = Math.min(w, Math.max(2, fillW));
            roundRectGradient(ctx, x, y, fw, 4, radiusFor(2), UiTheme.lighten(accent, 0.30f), accent);
            int sheenW = fw - 4;
            if (sheenW > 0) hGradient(ctx, x + 2, x + 2 + sheenW, y, UiTheme.withAlpha(0xFFFFFF, 90), UiTheme.withAlpha(0xFFFFFF, 10));
        }
        int kx = Math.max(x, Math.min(x + w, x + fillW));
        if (hovered) glow(ctx, kx - 5, y - 3, 10, 10, radiusFor(5), accent, 2);
        roundRect(ctx, kx - 5, y - 2, 10, 10, radiusFor(5), 0x55000000);
        roundRectGradient(ctx, kx - 5, y - 3, 10, 10, radiusFor(5), 0xFFFFFFFF, UiTheme.mix(0xFFFFFFFF, accent, 0.30f));
        roundRect(ctx, kx - 2, y, 4, 4, radiusFor(2), accent);
    }

    private record SkinRect(int x, int y, int w, int h) { }

    private record DollPart(int dx, int dy, SkinRect base, SkinRect overlay, boolean arm, SkinRect slimBase, SkinRect slimOverlay) { }

    private static final java.util.List<DollPart> DOLL_FRONT = java.util.List.of(
            new DollPart(4, 20, new SkinRect(4, 20, 4, 12), new SkinRect(4, 36, 4, 12), false, null, null),
            new DollPart(8, 20, new SkinRect(20, 52, 4, 12), new SkinRect(4, 52, 4, 12), false, null, null),
            new DollPart(0, 8, new SkinRect(44, 20, 4, 12), new SkinRect(44, 36, 4, 12), true,
                    new SkinRect(44, 20, 3, 12), new SkinRect(44, 36, 3, 12)),
            new DollPart(12, 8, new SkinRect(36, 52, 4, 12), new SkinRect(52, 52, 4, 12), true,
                    new SkinRect(36, 52, 3, 12), new SkinRect(52, 52, 3, 12)),
            new DollPart(4, 8, new SkinRect(20, 20, 8, 12), new SkinRect(20, 36, 8, 12), false, null, null),
            new DollPart(4, 0, new SkinRect(8, 8, 8, 8), new SkinRect(40, 8, 8, 8), false, null, null)
    );

    private static final java.util.List<DollPart> DOLL_BACK = java.util.List.of(
            // Viewed from behind: the player's left limbs are on the viewer's left.
            new DollPart(4, 20, new SkinRect(28, 52, 4, 12), new SkinRect(12, 52, 4, 12), false, null, null),
            new DollPart(8, 20, new SkinRect(12, 20, 4, 12), new SkinRect(12, 36, 4, 12), false, null, null),
            new DollPart(0, 8, new SkinRect(44, 52, 4, 12), new SkinRect(60, 52, 4, 12), true,
                    new SkinRect(43, 52, 3, 12), new SkinRect(59, 52, 3, 12)),
            new DollPart(12, 8, new SkinRect(52, 20, 4, 12), new SkinRect(52, 36, 4, 12), true,
                    new SkinRect(51, 20, 3, 12), new SkinRect(51, 36, 3, 12)),
            new DollPart(4, 8, new SkinRect(32, 20, 8, 12), new SkinRect(32, 36, 8, 12), false, null, null),
            new DollPart(4, 0, new SkinRect(24, 8, 8, 8), new SkinRect(56, 8, 8, 8), false, null, null)
    );

    /**
     * Draws a crisp front/back 2D Minecraft paper-doll from a 64x64 skin texture.
     * The avatar occupies 16x32 units; multiply by {@code scale} for pixels.
     */
    public static void playerDoll(DrawContext ctx, Identifier texture, String model, boolean back, int x, int y, float scale) {
        playerDoll(ctx, texture, model, null, back, x, y, scale);
    }

    /**
     * Draws a crisp front/back 2D Minecraft paper-doll, optionally wearing a
     * 64x32 cape texture behind the body (front) or over the back (back view).
     */
    public static void playerDoll(DrawContext ctx, Identifier texture, String model,
                                  Identifier capeTexture, boolean back, int x, int y, float scale) {
        if (texture == null || scale <= 0) return;
        boolean slim = "slim".equalsIgnoreCase(model);
        var m = ctx.getMatrices();
        m.push();
        m.translate(x, y, 0f);
        m.scale(scale, scale, 1f);
        if (capeTexture != null && !back) drawDollCape(ctx, capeTexture, false);
        java.util.List<DollPart> parts = back ? DOLL_BACK : DOLL_FRONT;
        for (DollPart p : parts) {
            int dx = slim && p.arm ? (p.dx == 0 ? 1 : 12) : p.dx;
            SkinRect base = slim && p.arm && p.slimBase != null ? p.slimBase : p.base;
            SkinRect over = slim && p.arm && p.slimOverlay != null ? p.slimOverlay : p.overlay;
            drawSkinRect(ctx, texture, dx, p.dy, base);
            drawSkinRect(ctx, texture, dx, p.dy, over);
        }
        if (capeTexture != null && back) drawDollCape(ctx, capeTexture, true);
        m.pop();
    }

    private static void drawDollCape(DrawContext ctx, Identifier capeTexture, boolean back) {
        // Cape box UV: outside/front face (1,1)-(11,17), inside/back face (12,1)-(22,17).
        int u = back ? 12 : 1;
        ctx.drawTexture(capeTexture, 3, 8, (float) u, 1f, 10, 16, 64, 32);
    }

    /** Draws a 2D cape swatch (10x16 region) scaled to the given box, preserving aspect. */
    public static void capeSwatch(DrawContext ctx, Identifier capeTexture, boolean back, int x, int y, int w, int h) {
        if (capeTexture == null || w <= 0 || h <= 0) return;
        int u = back ? 12 : 1;
        int drawH = h;
        int drawW = Math.max(1, Math.round(drawH * 10f / 16f));
        if (drawW > w) {
            drawW = w;
            drawH = Math.max(1, Math.round(drawW * 16f / 10f));
        }
        int dx = x + (w - drawW) / 2;
        int dy = y + (h - drawH) / 2;
        // Soft glow pedestal then the crisp cape face.
        roundRect(ctx, dx - 2, dy - 2, drawW + 4, drawH + 4, 4, 0x44000000);
        ctx.drawTexture(capeTexture, dx, dy, (float) u, 1f, 10, 16, 64, 32);
    }

    private static void drawSkinRect(DrawContext ctx, Identifier texture, int dx, int dy, SkinRect r) {
        if (r == null || r.w <= 0 || r.h <= 0) return;
        ctx.drawTexture(texture, dx, dy, (float) r.x, (float) r.y, r.w, r.h, 64, 64);
    }

    /** Draws a small rounded player-head badge, falling back to an initial. */
    public static void playerFace(DrawContext ctx, TextRenderer tr, Identifier texture, int x, int y, int size,
                                  String initial, int fill, int border, int textColor) {
        if (size <= 0) return;
        int r = radiusFor(Math.max(3, Math.min(6, size / 3)));
        panel(ctx, x, y, size, size, fill, border, r);
        if (texture != null) {
            int inner = Math.max(2, size - 2);
            var m = ctx.getMatrices();
            m.push();
            m.translate(x + 1, y + 1, 0f);
            float s = inner / 8f;
            m.scale(s, s, 1f);
            ctx.drawTexture(texture, 0, 0, 8f, 8f, 8, 8, 64, 64);
            ctx.drawTexture(texture, 0, 0, 40f, 8f, 8, 8, 64, 64);
            m.pop();
        } else if (initial != null && !initial.isEmpty()) {
            textCentered(ctx, tr, initial, x + size / 2, y + (size - 8) / 2, textColor, false);
        }
    }

    public static int chipWidth(TextRenderer tr, String text) {
        return tr.getWidth(text) + 12;
    }

    public static int chip(DrawContext ctx, TextRenderer tr, int x, int y, String text, int fg, int bg, int border) {
        int w = chipWidth(tr, text);
        panel(ctx, x, y, w, 13, bg, border, 7);
        ctx.drawText(tr, text, x + 6, y + 3, fg, false);
        return w;
    }

    /** A miniature Mono window used for live previews in Appearance and the intro. */
    public static void mockPreview(DrawContext ctx, int x, int y, int w, int h) {
        if (w < 48 || h < 22) return;
        int accent = UiTheme.accent();
        panel(ctx, x, y, w, h, UiTheme.WINDOW_BG, 0x40FFFFFF, 6);
        int sw = Math.max(30, Math.min(86, w / 4));
        panel(ctx, x + 4, y + 4, sw - 4, h - 8, UiTheme.SIDEBAR_BG, UiTheme.BORDER, 4);

        int badge = Math.max(6, Math.min(12, h - 18));
        int bx = x + 9;
        int by = y + 8;
        panel(ctx, bx, by, badge, badge, accent, 0, 4);
        int navY = by + badge + 6;
        int navW = Math.max(8, sw - 22);
        for (int i = 0; i < 3; i++) {
            if (navY + 4 > y + h - 5) break;
            int rowW = i == 0 ? navW : (int) (navW * (i == 1 ? 0.72f : 0.58f));
            if (i == 0) {
                roundRect(ctx, bx, navY, rowW, 4, 2, UiTheme.accentSoft());
                roundRect(ctx, bx, navY, 2, 4, 1, accent);
            } else {
                roundRect(ctx, bx, navY, rowW, 3, 1, UiTheme.withAlpha(0xFFFFFF, 34));
            }
            navY += 8;
        }

        int mx = x + sw + 8;
        int mw = x + w - 10 - mx;
        if (mw < 16) return;
        int my = y + 9;
        roundRect(ctx, mx, my, Math.min(mw, Math.max(18, mw / 3)), 4, 2, UiTheme.withAlpha(0xFFFFFF, 200));
        my += 9;
        int cardH = y + h - 9 - my;
        if (cardH < 14) return;
        panel(ctx, mx, my, mw, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 4);
        int pad = 6;
        int innerW = mw - pad * 2;
        if (innerW < 8) return;
        roundRect(ctx, mx + pad, my + 6, Math.min(innerW, (int) (innerW * 0.55f)), 3, 1, UiTheme.TEXT);
        if (cardH > 26) roundRect(ctx, mx + pad, my + 12, Math.min(innerW, (int) (innerW * 0.34f)), 3, 1, UiTheme.withAlpha(0xFFFFFF, 70));
        int bh = Math.min(11, cardH - 22);
        if (bh >= 6) {
            int bw = Math.min(38, innerW);
            int br = Math.min(3, bh / 2);
            roundRectGradient(ctx, mx + pad, my + cardH - bh - 5, bw, bh, br, UiTheme.lighten(accent, 0.20f), accent);
        }
        if (innerW > 40 && cardH >= 26) {
            int tw = 16, th = 8;
            int tx = mx + mw - tw - pad;
            int ty = my + cardH - th - 7;
            roundRectGradient(ctx, tx, ty, tw, th, th / 2, UiTheme.lighten(accent, 0.20f), accent);
            circle(ctx, tx + tw - 4, ty + th / 2, 3, UiTheme.onAccent());
        }
    }

    public static void icon(DrawContext ctx, String kind, int x, int y, int color) {
        String[] pattern = switch (kind) {
            case "home" -> new String[] {
                "....#....",
                "...###...",
                "..#####..",
                ".#######.",
                "#########",
                ".#######.",
                ".###.###.",
                ".###.###.",
                ".#######."
            };
            case "users" -> new String[] {
                "..##.##..",
                ".#######.",
                ".#######.",
                "..##.##..",
                ".........",
                ".#######.",
                "#########",
                "#########",
                ".#######."
            };
            case "sliders" -> new String[] {
                ".........",
                "..#......",
                ".###.###.",
                "..#......",
                ".........",
                ".....#...",
                ".###.###.",
                ".....#...",
                "........."
            };
            case "bolt" -> new String[] {
                ".....##..",
                "....###..",
                "...###...",
                "..######.",
                "....###..",
                "...###...",
                "..###....",
                ".###.....",
                "........."
            };
            case "chat" -> new String[] {
                ".#######.",
                "#########",
                "#########",
                "#########",
                ".#######.",
                "..##.....",
                ".##......",
                "#........",
                "........."
            };
            case "plus" -> new String[] {
                "....#....",
                "....#....",
                "....#....",
                "..#####..",
                "....#....",
                "....#....",
                "....#....",
                ".........",
                "........."
            };
            case "check" -> new String[] {
                ".........",
                ".......##",
                "......###",
                ".....##..",
                "#...##...",
                "##.##....",
                ".###.....",
                "..#......",
                "........."
            };
            case "close" -> new String[] {
                ".........",
                "##.....##",
                ".##...##.",
                "..##.##..",
                "...###...",
                "..##.##..",
                ".##...##.",
                "##.....##",
                "........."
            };
            case "chevron_left" -> new String[] {
                "....#....",
                "...##....",
                "..##.....",
                ".##......",
                "##.......",
                ".##......",
                "..##.....",
                "...##....",
                "....#...."
            };
            case "chevron_right" -> new String[] {
                "....#....",
                "....##...",
                ".....##..",
                "......##.",
                ".......##",
                "......##.",
                ".....##..",
                "....##...",
                "....#...."
            };
            case "play" -> new String[] {
                "##.......",
                "####.....",
                "######...",
                "########.",
                "#########",
                "########.",
                "######...",
                "####.....",
                "##......."
            };
            case "globe" -> new String[] {
                "..#####..",
                ".#..#..#.",
                "#..###..#",
                "#..###..#",
                "#..###..#",
                "#..###..#",
                ".#..#..#.",
                "..#####..",
                "........."
            };
            case "hud" -> new String[] {
                "#########",
                "#.......#",
                "#.##.##.#",
                "#.......#",
                "#..###..#",
                "#.......#",
                "#.#...#.#",
                "#########",
                "........."
            };
            case "cape" -> new String[] {
                ".#######.",
                "#########",
                "#########",
                "#########",
                "#########",
                "#########",
                "#########",
                "#########",
                ".#######."
            };
            case "skin" -> new String[] {
                "..##.##..",
                ".#######.",
                "#########",
                "##.###.##",
                "....#....",
                "....#....",
                "....#....",
                "....#....",
                "........."
            };
            case "upload" -> new String[] {
                "....#....",
                "...###...",
                "..#.#.#..",
                "....#....",
                "....#....",
                ".........",
                ".#######.",
                ".#######.",
                "........."
            };
            default -> null;
        };
        if (pattern == null) return;
        for (int r = 0; r < pattern.length; r++) {
            String row = pattern[r];
            for (int c = 0; c < row.length(); c++) {
                if (row.charAt(c) == '#') ctx.fill(x + c, y + r, x + c + 1, y + r + 1, color);
            }
        }
    }

    private UiDraw() { }
}
