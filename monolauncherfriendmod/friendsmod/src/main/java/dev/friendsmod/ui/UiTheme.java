package dev.friendsmod.ui;

/**
 * Mono colour system. Two visual themes are available: Mono (default, black
 * glass with white accents) and Mono Glass (frosted monochrome surfaces with
 * soft white rims and pale text). Every colour is re-applied when the theme
 * changes, so the whole UI recolours instantly.
 */
public final class UiTheme {
    // Glass surfaces (alpha blended over the blurred backdrop).
    public static int WINDOW_BG;
    public static int WINDOW_TOP;
    public static int WINDOW_BOTTOM;
    public static int SIDEBAR_BG;
    public static int SIDEBAR_TOP;
    public static int SIDEBAR_BOTTOM;
    public static int CARD_BG;
    public static int CARD_TOP;
    public static int CARD_BOTTOM;
    public static int CARD_HOVER;
    public static int CARD_HOVER_TOP;
    public static int CARD_HOVER_BOTTOM;
    public static int INPUT_BG;
    public static int INPUT_TOP;
    public static int INPUT_BOTTOM;
    public static int BORDER;
    public static int BORDER_STRONG;
    public static int RIM;
    public static int TEXT;
    public static int MUTED;
    public static int FAINT;
    public static int SUCCESS;
    public static int WARN;
    public static int DANGER;
    public static int SHADOW;

    /** Translucent dark tint used on top of everything (slide-over/refraction layers). */
    public static int GLASS_DARK;

    static {
        applyTheme();
    }

    /** Rebuilds the palette for the currently selected theme. */
    public static void applyTheme() {
        if (UiConfig.theme() == UiConfig.Theme.MONOGLASS) {
            WINDOW_BG = 0xC70E0E10;
            WINDOW_TOP = 0xCF17171A;
            WINDOW_BOTTOM = 0xC30B0B0D;
            SIDEBAR_BG = 0xB80D0D0F;
            SIDEBAR_TOP = 0xBF141416;
            SIDEBAR_BOTTOM = 0xB8080809;
            CARD_BG = 0x801A1A1D;
            CARD_TOP = 0x8C212124;
            CARD_BOTTOM = 0x7A161618;
            CARD_HOVER = 0xA6252529;
            CARD_HOVER_TOP = 0xB22F2F34;
            CARD_HOVER_BOTTOM = 0x9C222225;
            INPUT_BG = 0x99101012;
            INPUT_TOP = 0xA6151518;
            INPUT_BOTTOM = 0x8F0B0B0D;
            BORDER = 0x26FFFFFF;
            BORDER_STRONG = 0x66FFFFFF;
            RIM = 0x3DFFFFFF;
            TEXT = 0xFFF5F5F3;
            MUTED = 0xB8A8A8A6;
            FAINT = 0x7A858583;
            SUCCESS = 0xFF4FE03E;
            WARN = 0xFFFFAA2B;
            DANGER = 0xFFFB7971;
            SHADOW = 0x99000000;
            GLASS_DARK = 0x99101012;
        } else {
            // Mono: black glass, white rims and neutral monochrome text.
            WINDOW_BG = 0xE8141416;
            WINDOW_TOP = 0xEE1C1C1F;
            WINDOW_BOTTOM = 0xE20F0F11;
            SIDEBAR_BG = 0xD9101012;
            SIDEBAR_TOP = 0xE017171A;
            SIDEBAR_BOTTOM = 0xD60A0A0C;
            CARD_BG = 0xA81C1C1F;
            CARD_TOP = 0xB227272A;
            CARD_BOTTOM = 0x9E18181A;
            CARD_HOVER = 0xBF29292C;
            CARD_HOVER_TOP = 0xCC343438;
            CARD_HOVER_BOTTOM = 0xB5222225;
            INPUT_BG = 0xC0111113;
            INPUT_TOP = 0xC817171A;
            INPUT_BOTTOM = 0xB80A0A0C;
            BORDER = 0x30FFFFFF;
            BORDER_STRONG = 0x66FFFFFF;
            RIM = 0x4DFFFFFF;
            TEXT = 0xFFF7F7F5;
            MUTED = 0xB8A8A8A6;
            FAINT = 0x7A828280;
            SUCCESS = 0xFF4FE03E;
            WARN = 0xFFFFAA2B;
            DANGER = 0xFFFB7971;
            SHADOW = 0x99000000;
            GLASS_DARK = 0x99101012;
        }
    }

    public static int accent() {
        return UiConfig.accent().color;
    }

    /** A slightly brighter accent for text on dark surfaces. */
    public static int accentBright() {
        int a = accent();
        if (a == 0xFFF2F4F2) return TEXT;
        return mix(a, 0xFFFFFFFF, 0.28f);
    }

    public static int onAccent() {
        int a = accent();
        int r = (a >> 16) & 0xFF;
        int g = (a >> 8) & 0xFF;
        int b = a & 0xFF;
        double luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0;
        return luminance > 0.62 ? 0xFF0A1018 : 0xFFFFFFFF;
    }

    /** Translucent accent-tinted surface for selected items. */
    public static int accentSoft() {
        int base = UiConfig.theme() == UiConfig.Theme.MONOGLASS ? 0xC5222225 : 0xC9252528;
        return mix(base, accent(), 0.24f);
    }

    /** Hairline rim that picks up the accent colour. */
    public static int accentBorder() {
        return mix(0x73FFFFFF, accent(), 0.55f);
    }

    public static int dimStart() {
        int a = Math.round(UiConfig.dim() / 100f * 255f);
        return (a << 24) | 0x070707;
    }

    public static int dimEnd() {
        int a = Math.round(UiConfig.dim() / 100f * 255f);
        return (a << 24) | 0x020202;
    }

    /** Colour interpolation (including alpha). */
    public static int mix(int a, int b, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int aa = (a >>> 24) & 0xFF;
        int ar = (a >> 16) & 0xFF;
        int ag = (a >> 8) & 0xFF;
        int ab = a & 0xFF;
        int ba = (b >>> 24) & 0xFF;
        int br = (b >> 16) & 0xFF;
        int bg = (b >> 8) & 0xFF;
        int bb = b & 0xFF;
        int ra = Math.round(aa + (ba - aa) * t);
        int rr = Math.round(ar + (br - ar) * t);
        int rg = Math.round(ag + (bg - ag) * t);
        int rb = Math.round(ab + (bb - ab) * t);
        return (ra << 24) | (rr << 16) | (rg << 8) | rb;
    }

    /** Blends only the RGB channels, keeping the alpha of {@code base}. */
    public static int tint(int base, int color, float t) {
        int a = base & 0xFF000000;
        int mixed = mix(base | 0xFF000000, color | 0xFF000000, t);
        return a | (mixed & 0x00FFFFFF);
    }

    /** Moves RGB toward white while keeping alpha. */
    public static int lighten(int argb, float t) {
        int a = argb & 0xFF000000;
        int mixed = mix(argb | 0xFF000000, 0xFFFFFFFF, t);
        return a | (mixed & 0x00FFFFFF);
    }

    /** Moves RGB toward black while keeping alpha. */
    public static int darken(int argb, float t) {
        int a = argb & 0xFF000000;
        int mixed = mix(argb | 0xFF000000, 0xFF000000, t);
        return a | (mixed & 0x00FFFFFF);
    }

    public static int withAlpha(int argb, int alpha) {
        return ((alpha & 0xFF) << 24) | (argb & 0x00FFFFFF);
    }

    /** Replaces the alpha with a scaled version of the colour's own alpha. */
    public static int fade(int argb, float scale) {
        int a = Math.round(((argb >>> 24) & 0xFF) * Math.max(0f, Math.min(1f, scale)));
        return (a << 24) | (argb & 0x00FFFFFF);
    }

    public static int hovered(int base, boolean hovered) {
        return hovered ? mix(base, 0xFFFFFFFF, 0.07f) : base;
    }

    private UiTheme() { }
}
