package dev.friendsmod.ui;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;

import java.util.ArrayList;
import java.util.List;

public final class MonoDraw {
    public enum Style { PRIMARY, SECONDARY, DANGER, GHOST }

    public static int radiusFor(int radius) {
        return UiConfig.rounded() ? Math.max(0, radius) : 0;
    }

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

    public static void roundRectLeft(DrawContext ctx, int x, int y, int w, int h, int radius, int color) {
        if (w <= 0 || h <= 0 || (color >>> 24) == 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        if (r <= 0) {
            ctx.fill(x, y, x + w, y + h, color);
            return;
        }
        int top = (color >>> 24) & 0xFF;
        int rgb = color & 0x00FFFFFF;
        for (int row = 0; row < h; row++) {
            double inset = rowInset(row, h, r);
            int first = (int) Math.ceil(inset);
            if (first >= w) continue;
            double cov = first - inset;
            if (cov > 0.001 && first > 0) {
                int a = (int) Math.round(top * cov);
                if (a > 0) ctx.fill(x + first - 1, y + row, x + first, y + row + 1, (a << 24) | rgb);
            }
            ctx.fill(x + first, y + row, x + w, y + row + 1, color);
        }
    }

    public static void roundRectGradient(DrawContext ctx, int x, int y, int w, int h, int radius, int top, int bottom) {
        if (w <= 0 || h <= 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        boolean clearTop = (top >>> 24) == 0;
        boolean clearBottom = (bottom >>> 24) == 0;
        if (clearTop && clearBottom) return;
        if (top == bottom) {
            roundRect(ctx, x, y, w, h, r, top);
            return;
        }
        if (r <= 0 && !clearTop && !clearBottom) {
            ctx.fillGradient(x, y, x + w, y + h, top, bottom);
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

    public static void vGradient(DrawContext ctx, int x, int y, int w, int h, int top, int bottom) {
        if (w <= 0 || h <= 0) return;
        ctx.fillGradient(x, y, x + w, y + h, top, bottom);
    }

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
    }

    public static void panel(DrawContext ctx, int x, int y, int w, int h, int fill, int border, int radius) {
        if (w <= 0 || h <= 0) return;
        int r = radiusFor(radius);
        if (fill == 0) {
            if (border != 0 && (border >>> 24) != 0) roundRect(ctx, x, y, w, h, r, border);
            return;
        }
        drawGlassRect(ctx, x, y, w, h, r, fill, fill, border, false);
    }

    public static void glow(DrawContext ctx, int x, int y, int w, int h, int radiusPx, int color, int layers) {
    }

    public static void shadow(DrawContext ctx, int x, int y, int w, int h, int radiusPx) {
        if (w <= 0 || h <= 0) return;
        int baseR = Math.min(radiusPx, Math.min(w, h) / 2);
        for (int i = 5; i >= 1; i--) {
            int grow = i * 2;
            int alpha = 4 + (5 - i) * 4;
            int sr = baseR <= 0 ? 0 : baseR + grow / 2;
            roundRect(ctx, x - grow, y - grow + 3, w + grow * 2, h + grow * 2, sr, alpha << 24);
        }
    }

    public static void glassWindow(DrawContext ctx, int x, int y, int w, int h, int radiusPx) {
        int r = radiusFor(radiusPx);
        shadow(ctx, x, y, w, h, r);
        int border = 0x30D5DBFF;
        if (r <= 0) {
            roundRectGradient(ctx, x, y, w, h, 0, UiTheme.WINDOW_TOP, UiTheme.WINDOW_BOTTOM);
            ctx.fill(x, y, x + w, y + 1, border);
            ctx.fill(x, y + h - 1, x + w, y + h, border);
            ctx.fill(x, y, x + 1, y + h, border);
            ctx.fill(x + w - 1, y, x + w, y + h, border);
        } else {
            roundRect(ctx, x, y, w, h, r, border);
            roundRectGradient(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1), UiTheme.WINDOW_TOP, UiTheme.WINDOW_BOTTOM);
        }
    }

    public static void sidebar(DrawContext ctx, int x, int y, int w, int h, int radiusPx) {
        int r = radiusFor(radiusPx);
        drawGlassRect(ctx, x, y, w, h, r, UiTheme.SIDEBAR_TOP, UiTheme.SIDEBAR_BOTTOM, 0x18D5DBFF, false);
    }

    public static void circle(DrawContext ctx, int cx, int cy, int radius, int color) {
        roundRect(ctx, cx - radius, cy - radius, radius * 2, radius * 2, radius, color);
    }

    public static void ring(DrawContext ctx, int x, int y, int w, int h, int radius, int thickness, int color) {
        if (w <= 0 || h <= 0 || thickness <= 0 || (color >>> 24) == 0) return;
        int r = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
        int t = Math.min(thickness, Math.min(w, h) / 2);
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
                ctx.fill(x + first, y + row, x + right, y + row + 1, color);
            } else {
                double innerInset = rowInset(iy, holeH, Math.min(holeR, Math.min(holeW, holeH) / 2));
                int holeFirst = t + (int) Math.ceil(innerInset);
                int holeLast = w - holeFirst;
                if (holeLast <= holeFirst) {
                    ctx.fill(x + first, y + row, x + right, y + row + 1, color);
                } else {
                    int hf = Math.max(first, holeFirst);
                    int hl = Math.min(right, holeLast);
                    if (hf > first) ctx.fill(x + first, y + row, x + hf, y + row + 1, color);
                    if (right > hl) ctx.fill(x + hl, y + row, x + right, y + row + 1, color);
                }
            }
        }
    }

    public static void text(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.MEDIUM);
    }

    public static void textRegular(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.REGULAR);
    }

    public static void textSemibold(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.SEMIBOLD);
    }

    public static void textSmall(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.SMALL);
    }

    public static void textTitle(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.TITLE);
    }

    public static void textLogo(DrawContext ctx, TextRenderer tr, String s, int x, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, x, y, color, shadow, MonoFont.LOGO);
    }

    public static void textScaled(DrawContext ctx, TextRenderer tr, String s, float x, float y, float scale, int color) {
        MonoFont.drawScaled(ctx, tr, s, x, y, scale, color, false, MonoFont.MEDIUM);
    }

    public static void textScaled(DrawContext ctx, TextRenderer tr, String s, float x, float y, float scale,
                                  int color, Identifier font) {
        MonoFont.drawScaled(ctx, tr, s, x, y, scale, color, false, font);
    }

    public static int textWidth(TextRenderer tr, String s, float scale) {
        return Math.round(MonoFont.width(tr, s) * scale);
    }

    public static int width(TextRenderer tr, String s) {
        return MonoFont.width(tr, s);
    }

    public static void textCentered(DrawContext ctx, TextRenderer tr, String s, int cx, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, cx - MonoFont.width(tr, s, MonoFont.MEDIUM) / 2, y, color, shadow, MonoFont.MEDIUM);
    }

    public static void textCenteredSmall(DrawContext ctx, TextRenderer tr, String s, int cx, int y, int color, boolean shadow) {
        MonoFont.draw(ctx, tr, s, cx - MonoFont.width(tr, s, MonoFont.SMALL) / 2, y, color, shadow, MonoFont.SMALL);
    }

    public static String truncate(TextRenderer tr, String s, int maxWidth) {
        if (s == null) return "";
        if (maxWidth <= 0) return "";
        if (MonoFont.width(tr, s) <= maxWidth) return s;
        String ellipsis = "...";
        int ew = MonoFont.width(tr, ellipsis);
        if (maxWidth <= ew) return ew <= maxWidth ? ellipsis : "";
        int end = s.length();
        while (end > 0 && MonoFont.width(tr, s.substring(0, end)) + ew > maxWidth) end--;
        return s.substring(0, end) + ellipsis;
    }

    public static String truncate(TextRenderer tr, String s, int maxWidth, Identifier font) {
        if (s == null) return "";
        if (maxWidth <= 0) return "";
        if (MonoFont.width(tr, s, font) <= maxWidth) return s;
        String ellipsis = "...";
        int ew = MonoFont.width(tr, ellipsis, font);
        if (maxWidth <= ew) return ew <= maxWidth ? ellipsis : "";
        int end = s.length();
        while (end > 0 && MonoFont.width(tr, s.substring(0, end), font) + ew > maxWidth) end--;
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
                if (MonoFont.width(tr, candidate) <= maxWidth) {
                    line = new StringBuilder(candidate);
                } else {
                    if (line.length() > 0) lines.add(line.toString());
                    if (MonoFont.width(tr, word) > maxWidth) {
                        String rest = word;
                        while (MonoFont.width(tr, rest) > maxWidth) {
                            int cut = rest.length();
                            while (cut > 1 && MonoFont.width(tr, rest.substring(0, cut)) > maxWidth) cut--;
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
        int r = radiusFor(Math.min(6, h / 2));
        int fg;
        switch (style) {
            case PRIMARY -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0xFF1D252D, 0xFF1D252D, 0x14D5DBFF, false);
                    fg = UiTheme.FAINT;
                } else {
                    int a = hovered ? UiTheme.accentHover() : UiTheme.accent();
                    drawGlassRect(ctx, x, y, w, h, r, a, a, UiTheme.mix(a, 0xFFFFFFFF, 0.18f), false);
                    fg = UiTheme.onAccent();
                }
            }
            case DANGER -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0xFF1D252D, 0xFF1D252D, 0x14D5DBFF, false);
                    fg = UiTheme.FAINT;
                } else {
                    int d = hovered ? 0xFFE24B4B : 0xFFD93637;
                    drawGlassRect(ctx, x, y, w, h, r, d, d, UiTheme.mix(d, 0xFFFFFFFF, 0.18f), false);
                    fg = 0xFFFFFFFF;
                }
            }
            case GHOST -> {
                if (hovered && enabled) roundRect(ctx, x, y, w, h, r, 0x16D5DBFF);
                fg = enabled ? (hovered ? UiTheme.TEXT : UiTheme.MUTED) : UiTheme.FAINT;
            }
            default -> {
                if (!enabled) {
                    drawGlassRect(ctx, x, y, w, h, r, 0xFF1A2229, 0xFF1A2229, 0x12D5DBFF, false);
                    fg = UiTheme.FAINT;
                } else if (hovered) {
                    drawGlassRect(ctx, x, y, w, h, r, 0xFF232D36, 0xFF232D36, 0x55D5DBFF, false);
                    fg = UiTheme.TEXT;
                } else {
                    drawGlassRect(ctx, x, y, w, h, r, 0xFF1A2229, 0xFF1A2229, 0x2AD5DBFF, false);
                    fg = UiTheme.TEXT;
                }
            }
        }
        String text = truncate(tr, label, w - 8);
        int tw = MonoFont.width(tr, text, MonoFont.MEDIUM);
        MonoFont.draw(ctx, tr, text, x + (w - tw) / 2, y + (h - 8) / 2, fg, false,
                style == Style.PRIMARY || style == Style.DANGER ? MonoFont.SEMIBOLD : MonoFont.MEDIUM);
    }

    public static int chipWidth(TextRenderer tr, String text) {
        return MonoFont.width(tr, text, MonoFont.MEDIUM) + 14;
    }

    public static int chip(DrawContext ctx, TextRenderer tr, int x, int y, int h, String text, boolean selected, boolean hovered) {
        int w = chipWidth(tr, text);
        int r = radiusFor(4);
        if (selected) {
            drawGlassRect(ctx, x, y, w, h, r, UiTheme.accent(), UiTheme.accent(), UiTheme.accentHover(), false);
            MonoFont.draw(ctx, tr, text, x + 7, y + (h - 8) / 2, UiTheme.onAccent(), false, MonoFont.SEMIBOLD);
        } else {
            int bg = hovered ? 0xFF232D36 : 0xFF1A2229;
            int border = hovered ? 0x50D5DBFF : 0x24D5DBFF;
            drawGlassRect(ctx, x, y, w, h, r, bg, bg, border, false);
            MonoFont.draw(ctx, tr, text, x + 7, y + (h - 8) / 2, hovered ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.MEDIUM);
        }
        return w;
    }

    public static void toggle(DrawContext ctx, int x, int y, boolean on, boolean enabled) {
        int w = 18, h = 10;
        int r = radiusFor(h / 2);
        if (!enabled) {
            drawGlassRect(ctx, x, y, w, h, r, 0xFF1A2229, 0xFF1A2229, 0x16D5DBFF, false);
        } else if (on) {
            int a = UiTheme.accent();
            drawGlassRect(ctx, x, y, w, h, r, a, a, UiTheme.mix(a, 0xFFFFFFFF, 0.16f), false);
        } else {
            drawGlassRect(ctx, x, y, w, h, r, 0xFF232D36, 0xFF232D36, 0x45D5DBFF, false);
        }
        int kd = 8;
        int kx = on ? x + w - kd - 1 : x + 1;
        int ky = y + 1;
        int kr = radiusFor(kd / 2);
        roundRect(ctx, kx, ky, kd, kd, kr, enabled ? 0xFFFFFFFF : 0xFF7A839B);
    }

    public static void slider(DrawContext ctx, int x, int y, int w, float p, boolean hovered) {
        if (w <= 0) return;
        p = Math.max(0f, Math.min(1f, p));
        int a = UiTheme.accent();
        roundRect(ctx, x, y, w, 4, radiusFor(2), 0xFF232D36);
        int fillW = Math.round(w * p);
        if (fillW > 0) {
            int fw = Math.min(w, Math.max(3, fillW));
            roundRect(ctx, x, y, fw, 4, radiusFor(2), a);
        }
        int kx = Math.max(x, Math.min(x + w, x + fillW));
        roundRect(ctx, kx - 4, y - 2, 8, 8, radiusFor(4), 0xFFFFFFFF);
        roundRect(ctx, kx - 2, y, 4, 4, radiusFor(2), a);
    }

    public static void mockPreview(DrawContext ctx, int x, int y, int w, int h) {
        mockPreview(ctx, x, y, w, h, false);
    }

    public static void mockPreview(DrawContext ctx, int x, int y, int w, int h, boolean glass) {
        if (w < 52 || h < 26) return;
        int a = 0xFF405DFF;
        int page = glass ? 0xCC171F26 : 0xFF11171C;
        int chrome = glass ? 0xCC1B242C : 0xFF141B21;
        int card = glass ? 0xD9222C35 : 0xFF192128;
        int control = glass ? 0xD9253039 : 0xFF1A2229;
        roundRect(ctx, x, y, w, h, radiusFor(5), 0xFF2B3644);
        roundRect(ctx, x + 1, y + 1, w - 2, h - 2, radiusFor(4), page);
        int sw = Math.max(20, Math.min(58, Math.round(w * 0.21f)));
        ctx.fill(x + 1, y + 1, x + 1 + sw, y + h - 1, chrome);
        roundRect(ctx, x + 6, y + 6, sw - 12, 2, 1, 0xFF405DFF);
        int navY = y + 12;
        for (int i = 0; i < 4; i++) {
            int nh = Math.max(2, Math.min(4, (h - 20) / 8));
            if (navY + nh > y + h - 4) break;
            if (i == 1) roundRect(ctx, x + 4, navY - 1, sw - 8, nh + 2, 1, 0xFF405DFF);
            else roundRect(ctx, x + 7, navY, sw - 16, Math.max(1, nh - 1), 1, 0xFF4A5568);
            navY += nh + 5;
        }
        int cx = x + sw + 7;
        int cw = x + w - 7 - cx;
        if (cw < 14) return;
        roundRect(ctx, cx, y + 6, Math.min(cw, Math.max(12, cw / 4)), 3, 1, 0xFFE6EAFF);
        roundRect(ctx, cx + Math.min(cw, cw / 3), y + 6, Math.min(cw / 4, 14), 3, 1, control);
        int chipY = y + 13;
        int chipW = Math.max(8, Math.min(18, cw / 5));
        roundRect(ctx, cx, chipY, chipW, 3, 1, a);
        roundRect(ctx, cx + chipW + 3, chipY, chipW, 3, 1, control);
        int gridY = y + 20;
        int gridH = y + h - 6 - gridY;
        if (gridH < 8) return;
        int gap = 3;
        int cardW = (cw - gap * 2) / 3;
        if (cardW < 6) cardW = (cw - gap) / 2;
        int cardH = gridH;
        for (int c = 0; c < 3; c++) {
            int bx = cx + c * (cardW + gap);
            if (bx + cardW > x + w - 5) break;
            roundRect(ctx, bx, gridY, cardW, cardH, radiusFor(2), card);
            roundRect(ctx, bx, gridY + cardH - Math.max(3, cardH / 4), cardW, Math.max(3, cardH / 4),
                    radiusFor(2), c == 0 ? a : control);
        }
    }

    private record SkinRect(int x, int y, int w, int h) { }

    private record DollPart(int dx, int dy, SkinRect base, SkinRect overlay, boolean arm, SkinRect slimBase, SkinRect slimOverlay) { }

    private static final List<DollPart> DOLL_FRONT = List.of(
            new DollPart(4, 20, new SkinRect(4, 20, 4, 12), new SkinRect(4, 36, 4, 12), false, null, null),
            new DollPart(8, 20, new SkinRect(20, 52, 4, 12), new SkinRect(4, 52, 4, 12), false, null, null),
            new DollPart(0, 8, new SkinRect(44, 20, 4, 12), new SkinRect(44, 36, 4, 12), true,
                    new SkinRect(44, 20, 3, 12), new SkinRect(44, 36, 3, 12)),
            new DollPart(12, 8, new SkinRect(36, 52, 4, 12), new SkinRect(52, 52, 4, 12), true,
                    new SkinRect(36, 52, 3, 12), new SkinRect(52, 52, 3, 12)),
            new DollPart(4, 8, new SkinRect(20, 20, 8, 12), new SkinRect(20, 36, 8, 12), false, null, null),
            new DollPart(4, 0, new SkinRect(8, 8, 8, 8), new SkinRect(40, 8, 8, 8), false, null, null)
    );

    private static final List<DollPart> DOLL_BACK = List.of(
            new DollPart(4, 20, new SkinRect(28, 52, 4, 12), new SkinRect(12, 52, 4, 12), false, null, null),
            new DollPart(8, 20, new SkinRect(12, 20, 4, 12), new SkinRect(12, 36, 4, 12), false, null, null),
            new DollPart(0, 8, new SkinRect(44, 52, 4, 12), new SkinRect(60, 52, 4, 12), true,
                    new SkinRect(43, 52, 3, 12), new SkinRect(59, 52, 3, 12)),
            new DollPart(12, 8, new SkinRect(52, 20, 4, 12), new SkinRect(52, 36, 4, 12), true,
                    new SkinRect(51, 20, 3, 12), new SkinRect(51, 36, 3, 12)),
            new DollPart(4, 8, new SkinRect(32, 20, 8, 12), new SkinRect(32, 36, 8, 12), false, null, null),
            new DollPart(4, 0, new SkinRect(24, 8, 8, 8), new SkinRect(56, 8, 8, 8), false, null, null)
    );

    public static void playerDoll(DrawContext ctx, Identifier texture, String model, boolean back, int x, int y, float scale) {
        playerDoll(ctx, texture, model, null, back, x, y, scale);
    }

    public static void playerDoll(DrawContext ctx, Identifier texture, String model,
                                  Identifier capeTexture, boolean back, int x, int y, float scale) {
        if (texture == null || scale <= 0) return;
        boolean slim = "slim".equalsIgnoreCase(model);
        var m = ctx.getMatrices();
        m.push();
        m.translate(x, y, 0f);
        m.scale(scale, scale, 1f);
        if (capeTexture != null && !back) drawDollCape(ctx, capeTexture, false);
        List<DollPart> parts = back ? DOLL_BACK : DOLL_FRONT;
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
        int u = back ? 12 : 1;
        ctx.drawTexture(capeTexture, 3, 8, (float) u, 1f, 10, 16, 64, 32);
    }

    private static void drawSkinRect(DrawContext ctx, Identifier texture, int dx, int dy, SkinRect r) {
        if (r == null || r.w <= 0 || r.h <= 0) return;
        ctx.drawTexture(texture, dx, dy, (float) r.x, (float) r.y, r.w, r.h, 64, 64);
    }

    public static void playerFace(DrawContext ctx, TextRenderer tr, Identifier texture, int x, int y, int size,
                                  String initial, int fill, int border, int textColor) {
        if (size <= 0) return;
        int r = radiusFor(Math.max(3, Math.min(5, size / 4)));
        roundRect(ctx, x, y, size, size, r, border);
        int inner = Math.max(2, size - 2);
        roundRect(ctx, x + 1, y + 1, inner, inner, Math.max(0, r - 1), fill);
        if (texture != null) {
            var m = ctx.getMatrices();
            m.push();
            m.translate(x + 1, y + 1, 0f);
            float s = inner / 8f;
            m.scale(s, s, 1f);
            ctx.drawTexture(texture, 0, 0, 8f, 8f, 8, 8, 64, 64);
            ctx.drawTexture(texture, 0, 0, 40f, 8f, 8, 8, 64, 64);
            m.pop();
        } else if (initial != null && !initial.isEmpty()) {
            int iw = MonoFont.width(tr, initial, MonoFont.SEMIBOLD);
            MonoFont.draw(ctx, tr, initial, x + (size - iw) / 2, y + (size - 8) / 2, textColor, false,
                    MonoFont.SEMIBOLD);
        }
    }

    public static void icon(DrawContext ctx, String kind, int x, int y, int color) {
        icon(ctx, null, kind, x, y, color, MonoFont.ICONS);
    }

    public static void icon(DrawContext ctx, TextRenderer tr, String kind, int x, int y, int color, Identifier font) {
        int cp = iconCode(kind);
        if (cp == 0 || tr == null) return;
        MonoFont.draw(ctx, tr, String.valueOf((char) cp), x, y, color, false, font);
    }

    public static int iconWidth(TextRenderer tr, String kind, Identifier font) {
        int cp = iconCode(kind);
        if (cp == 0 || tr == null) return 0;
        return MonoFont.width(tr, String.valueOf((char) cp), font);
    }

    private static int iconCode(String kind) {
        if (kind == null) return 0;
        return switch (kind) {
            case "home" -> 0xE0F5;
            case "users" -> 0xE1A4;
            case "skin", "shirt", "cape" -> 0xE1CA;
            case "sliders" -> 0xE29A;
            case "bolt", "zap" -> 0xE1B4;
            case "chat" -> 0xE116;
            case "plus" -> 0xE13D;
            case "check" -> 0xE06C;
            case "close" -> 0xE1B2;
            case "chevron_left" -> 0xE06E;
            case "chevron_right" -> 0xE06F;
            case "play" -> 0xE13C;
            case "globe" -> 0xE0E8;
            case "hud" -> 0xE11D;
            case "upload" -> 0xE19E;
            case "search" -> 0xE151;
            case "send" -> 0xE152;
            case "user" -> 0xE19F;
            case "eye" -> 0xE0BA;
            case "palette" -> 0xE1DD;
            case "shield" -> 0xE158;
            case "info" -> 0xE0F9;
            case "refresh" -> 0xE145;
            case "trash" -> 0xE18E;
            case "mail" -> 0xE10F;
            case "logout" -> 0xE10E;
            case "lock" -> 0xE10B;
            case "power" -> 0xE140;
            case "warning" -> 0xE193;
            case "moon" -> 0xE11E;
            case "sun" -> 0xE178;
            case "gamepad" -> 0xE0DF;
            case "sparkles" -> 0xE412;
            case "gauge" -> 0xE1BF;
            case "activity" -> 0xE038;
            case "cpu" -> 0xE0A9;
            case "settings" -> 0xE154;
            case "keyboard" -> 0xE284;
            case "cloud" -> 0xE088;
            case "link" -> 0xE102;
            case "image" -> 0xE0F6;
            case "folder" -> 0xE0D7;
            case "save" -> 0xE14D;
            case "download" -> 0xE0B2;
            case "rocket" -> 0xE286;
            case "trophy" -> 0xE373;
            default -> 0;
        };
    }

    private MonoDraw() { }
}
