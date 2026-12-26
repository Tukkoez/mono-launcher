package dev.friendsmod.ui;

import dev.friendsmod.Store;

public final class UiConfig {
    public enum Accent {
        MONO("mono", "Monochrome", "Mono", 0xFFF2F4F2),
        BLUE("blue", "Mono Blue", "Blue", 0xFF405DFF),
        GREEN("green", "Mono Green", "Green", 0xFF42C97A),
        AQUA("aqua", "Aqua", "Aqua", 0xFF42CFDE),
        VIOLET("violet", "Violet", "Violet", 0xFF9A83F2),
        AMBER("amber", "Amber", "Amber", 0xFFE8AD4E),
        ROSE("rose", "Rose", "Rose", 0xFFEE85AA),
        ORANGE("orange", "Orange", "Orange", 0xFFEC9460);

        public final String id;
        public final String label;
        public final String shortLabel;
        public final int color;

        Accent(String id, String label, String shortLabel, int color) {
            this.id = id;
            this.label = label;
            this.shortLabel = shortLabel;
            this.color = color;
        }
    }

    public enum Theme {
        MONO("mono", "Mono", "Polyfrost dark glass"),
        MONOGLASS("monoglass", "Mono Glass", "Frosted translucent glass");

        public final String id;
        public final String label;
        public final String detail;

        Theme(String id, String label, String detail) {
            this.id = id;
            this.label = label;
            this.detail = detail;
        }
    }

    public static Theme theme() {
        String id = Store.data.uiTheme;
        for (Theme t : Theme.values()) {
            if (t.id.equals(id)) return t;
        }
        return Theme.MONO;
    }

    public static void setTheme(Theme theme) {
        Store.data.uiTheme = theme.id;
        UiTheme.applyTheme();
        Store.save();
    }

    public static Accent accent() {
        String id = Store.data.uiAccent;
        for (Accent a : Accent.values()) {
            if (a.id.equals(id)) return a;
        }
        return Accent.BLUE;
    }

    public static void setAccent(Accent accent) {
        Store.data.uiAccent = accent.id;
        Store.save();
    }

    public static int dim() {
        int v = Store.data.uiDim;
        return Math.max(30, Math.min(90, v));
    }

    public static void setDimValue(int value) {
        Store.data.uiDim = Math.max(30, Math.min(90, value));
    }

    public static boolean blur() {
        return !Boolean.FALSE.equals(Store.data.uiBlur);
    }

    public static void setBlur(boolean on) {
        Store.data.uiBlur = on;
        Store.save();
    }

    public static boolean rounded() {
        return Store.data.uiRounded;
    }

    public static void setRounded(boolean on) {
        Store.data.uiRounded = on;
        Store.save();
    }

    public static boolean hud() {
        return Store.data.uiHud;
    }

    public static void setHud(boolean on) {
        Store.data.uiHud = on;
        Store.save();
    }

    public static boolean hudRight() {
        return "right".equals(Store.data.uiHudCorner);
    }

    public static void setHudRight(boolean right) {
        Store.data.uiHudCorner = right ? "right" : "left";
        Store.save();
    }

    private static boolean flag(Boolean value) {
        return value == null || value;
    }

    public static boolean hudFps() {
        return hud() && flag(Store.data.uiHudFps);
    }

    public static void setHudFps(boolean on) {
        Store.data.uiHudFps = on;
        Store.save();
    }

    public static boolean hudCoords() {
        return hud() && flag(Store.data.uiHudCoords);
    }

    public static void setHudCoords(boolean on) {
        Store.data.uiHudCoords = on;
        Store.save();
    }

    public static boolean hudPing() {
        return hud() && flag(Store.data.uiHudPing);
    }

    public static void setHudPing(boolean on) {
        Store.data.uiHudPing = on;
        Store.save();
    }

    public static boolean hudKeys() {
        return hud() && flag(Store.data.uiHudKeys);
    }

    public static void setHudKeys(boolean on) {
        Store.data.uiHudKeys = on;
        Store.save();
    }

    public static boolean introDone() {
        return Store.data.uiIntroDone;
    }

    public static void setIntroDone(boolean done) {
        Store.data.uiIntroDone = done;
        Store.save();
    }

    private UiConfig() { }
}
