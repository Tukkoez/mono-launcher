package dev.friendsmod.ui;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

public final class MonoFont {
    public static final Identifier REGULAR = Identifier.of("friendsmod", "ui_regular");
    public static final Identifier MEDIUM = Identifier.of("friendsmod", "ui");
    public static final Identifier SEMIBOLD = Identifier.of("friendsmod", "ui_semibold");
    public static final Identifier BOLD = Identifier.of("friendsmod", "ui_bold");
    public static final Identifier TITLE = Identifier.of("friendsmod", "ui_title");
    public static final Identifier TITLE_BOLD = Identifier.of("friendsmod", "ui_title_bold");
    public static final Identifier LOGO = Identifier.of("friendsmod", "ui_logo");
    public static final Identifier SMALL = Identifier.of("friendsmod", "ui_small");
    public static final Identifier SMALL_REGULAR = Identifier.of("friendsmod", "ui_small_regular");
    public static final Identifier ICONS = Identifier.of("friendsmod", "icons");
    public static final Identifier ICONS_SMALL = Identifier.of("friendsmod", "icons_small");
    public static final Identifier ICONS_LARGE = Identifier.of("friendsmod", "icons_large");

    public static Text styled(String s, Identifier font) {
        return Text.literal(s == null ? "" : s).styled(style -> style.withFont(font));
    }

    public static int width(TextRenderer tr, String s, Identifier font) {
        if (s == null || s.isEmpty()) return 0;
        return tr.getWidth(styled(s, font));
    }

    public static int width(TextRenderer tr, String s) {
        return width(tr, s, MEDIUM);
    }

    public static void draw(DrawContext ctx, TextRenderer tr, String s, float x, float y, int color, boolean shadow, Identifier font) {
        if (s == null || s.isEmpty()) return;
        ctx.drawText(tr, styled(s, font), (int) x, (int) y, color, shadow);
    }

    public static void draw(DrawContext ctx, TextRenderer tr, String s, float x, float y, int color, boolean shadow) {
        draw(ctx, tr, s, x, y, color, shadow, MEDIUM);
    }

    public static void drawScaled(DrawContext ctx, TextRenderer tr, String s, float x, float y, float scale, int color,
                                  boolean shadow, Identifier font) {
        if (s == null || s.isEmpty() || scale <= 0) return;
        var m = ctx.getMatrices();
        m.push();
        m.translate(x, y, 0f);
        m.scale(scale, scale, 1f);
        ctx.drawText(tr, styled(s, font), 0, 0, color, shadow);
        m.pop();
    }

    public static void right(DrawContext ctx, TextRenderer tr, String s, int right, int y, int color, Identifier font) {
        draw(ctx, tr, s, right - width(tr, s, font), y, color, false, font);
    }

    public static void centered(DrawContext ctx, TextRenderer tr, String s, int cx, int y, int color, Identifier font) {
        draw(ctx, tr, s, cx - width(tr, s, font) / 2, y, color, false, font);
    }

    private MonoFont() { }
}
