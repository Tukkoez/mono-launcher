package dev.friendsmod.ui;

public final class UiTheme {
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
    public static int GLASS_DARK;

    static {
        applyTheme();
    }

    public static void applyTheme() {
        if (UiConfig.theme() == UiConfig.Theme.MONOGLASS) {
            WINDOW_BG = 0xE611171C;
            WINDOW_TOP = 0xEB151D23;
            WINDOW_BOTTOM = 0xE00D1318;
            SIDEBAR_BG = 0xD9141B21;
            SIDEBAR_TOP = 0xE3171F26;
            SIDEBAR_BOTTOM = 0xCE10161B;
            CARD_BG = 0xB3171F24;
            CARD_TOP = 0xB31A2329;
            CARD_BOTTOM = 0xB3141C21;
            CARD_HOVER = 0xC71F2830;
            CARD_HOVER_TOP = 0xCC232D35;
            CARD_HOVER_BOTTOM = 0xC71B242B;
            INPUT_BG = 0xCC1A2229;
            INPUT_TOP = 0xD11D262E;
            INPUT_BOTTOM = 0xC7172027;
            BORDER = 0x24D5DBFF;
            BORDER_STRONG = 0x4DD5DBFF;
            RIM = 0x66D5DBFF;
            TEXT = 0xFFE6EAFF;
            MUTED = 0xFF959CBA;
            FAINT = 0xFF6C7592;
            SUCCESS = 0xFF19B66F;
            WARN = 0xFFFFA908;
            DANGER = 0xFFFB7971;
            SHADOW = 0x99000000;
            GLASS_DARK = 0xCC0B1015;
        } else {
            WINDOW_BG = 0xF611171C;
            WINDOW_TOP = 0xFA141B21;
            WINDOW_BOTTOM = 0xF40E1419;
            SIDEBAR_BG = 0xFA141B21;
            SIDEBAR_TOP = 0xFA141B21;
            SIDEBAR_BOTTOM = 0xFA12191F;
            CARD_BG = 0xFF171F24;
            CARD_TOP = 0xFF171F24;
            CARD_BOTTOM = 0xFF171F24;
            CARD_HOVER = 0xFF1F2830;
            CARD_HOVER_TOP = 0xFF1F2830;
            CARD_HOVER_BOTTOM = 0xFF1F2830;
            INPUT_BG = 0xFF1A2229;
            INPUT_TOP = 0xFF1A2229;
            INPUT_BOTTOM = 0xFF1A2229;
            BORDER = 0x1AD5DBFF;
            BORDER_STRONG = 0x45D5DBFF;
            RIM = 0x66D5DBFF;
            TEXT = 0xFFE6EAFF;
            MUTED = 0xFF959CBA;
            FAINT = 0xFF6C7592;
            SUCCESS = 0xFF19B66F;
            WARN = 0xFFFFA908;
            DANGER = 0xFFFB7971;
            SHADOW = 0x99000000;
            GLASS_DARK = 0xCC0B1015;
        }
    }

    public static int accent() {
        return UiConfig.accent().color;
    }

    public static int accentBright() {
        return mix(accent(), 0xFFFFFFFF, 0.16f);
    }

    public static int accentHover() {
        return mix(accent(), 0xFFFFFFFF, 0.10f);
    }

    public static int onAccent() {
        return 0xFFFFFFFF;
    }

    public static int dangerTint() {
        return mix(CARD_HOVER, 0xFFD93637, 0.22f);
    }

    public static int accentSoft() {
        return withAlpha(mix(CARD_BG, accent(), 0.22f), 0xCC);
    }

    public static int accentBorder() {
        return accent();
    }

    public static int dimStart() {
        int a = Math.round(UiConfig.dim() / 100f * 255f);
        return (a << 24) | 0x0A0E13;
    }

    public static int dimEnd() {
        int a = Math.round(UiConfig.dim() / 100f * 255f);
        return (a << 24) | 0x05070B;
    }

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

    public static int tint(int base, int color, float t) {
        int a = base & 0xFF000000;
        int mixed = mix(base | 0xFF000000, color | 0xFF000000, t);
        return a | (mixed & 0x00FFFFFF);
    }

    public static int lighten(int argb, float t) {
        int a = argb & 0xFF000000;
        int mixed = mix(argb | 0xFF000000, 0xFFFFFFFF, t);
        return a | (mixed & 0x00FFFFFF);
    }

    public static int darken(int argb, float t) {
        int a = argb & 0xFF000000;
        int mixed = mix(argb | 0xFF000000, 0xFF000000, t);
        return a | (mixed & 0x00FFFFFF);
    }

    public static int withAlpha(int argb, int alpha) {
        return ((alpha & 0xFF) << 24) | (argb & 0x00FFFFFF);
    }

    public static int fade(int argb, float scale) {
        int a = Math.round(((argb >>> 24) & 0xFF) * Math.max(0f, Math.min(1f, scale)));
        return (a << 24) | (argb & 0x00FFFFFF);
    }

    public static int hovered(int base, boolean hovered) {
        return hovered ? mix(base, 0xFFFFFFFF, 0.07f) : base;
    }

    private UiTheme() { }
}
