package dev.friendsmod;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Config: backend URL and last username (config/friendsmod.json).
 *
 * Session tokens are never written to disk. Mono Launcher injects the account
 * token, control bridge port and optional auto-join target as JVM system
 * properties at launch; those values only live in memory for this game run.
 */
public final class Store {
    public static final String DEFAULT_BACKEND = "https://mono-accounts-api.skin-api.workers.dev";

    public static final class Data {
        public String backendUrl = DEFAULT_BACKEND;
        public String username;
        /** In-memory only; never saved to config/friendsmod.json. */
        public transient String token;
        public transient int controlPort;
        public transient String controlToken;
        public transient String autoJoin;
        /** In-memory skin settings injected by Mono Launcher. */
        public transient String skinPath;
        public transient String skinModel = "classic";
        public transient String capePath;
        public transient String minecraftName;

        // In-game Mono UI (saved to config/friendsmod.json).
        public String uiTheme = "mono";
        public String uiAccent = "mono";
        public int uiDim = 58;
        /** Null on old configs so missing values default to on. */
        public Boolean uiBlur = Boolean.TRUE;
        public boolean uiRounded = true;
        public boolean uiHud = true;
        public String uiHudCorner = "left";
        public Boolean uiHudFps = Boolean.TRUE;
        public Boolean uiHudCoords = Boolean.TRUE;
        public Boolean uiHudPing = Boolean.TRUE;
        public Boolean uiHudKeys = Boolean.TRUE;
        public boolean uiIntroDone = false;
    }

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("friendsmod.json");
    public static Data data = new Data();

    public static void load() {
        Data loaded = null;
        try {
            if (Files.exists(FILE)) loaded = GSON.fromJson(Files.readString(FILE), Data.class);
        } catch (Exception ignored) {
            loaded = null;
        }
        data = loaded != null ? loaded : new Data();
        if (data.backendUrl == null || data.backendUrl.isBlank()) data.backendUrl = DEFAULT_BACKEND;
        data.token = null;

        String value = System.getProperty("friendsmod.backend");
        if (value != null && !value.isBlank()) data.backendUrl = value.trim().replaceAll("/+$", "");
        value = System.getProperty("friendsmod.token");
        if (value != null && !value.isBlank()) data.token = value.trim();
        value = System.getProperty("friendsmod.username");
        if (value != null && !value.isBlank()) data.username = value.trim();
        value = System.getProperty("friendsmod.controlPort");
        if (value != null && !value.isBlank()) {
            try { data.controlPort = Integer.parseInt(value.trim()); } catch (NumberFormatException ignored) { }
        }
        value = System.getProperty("friendsmod.controlToken");
        if (value != null && !value.isBlank()) data.controlToken = value.trim();
        value = System.getProperty("friendsmod.autoJoin");
        if (value != null && !value.isBlank()) data.autoJoin = value.trim();
        value = System.getProperty("friendsmod.cape");
        if (value != null && !value.isBlank()) data.capePath = value.trim();
        value = System.getProperty("friendsmod.skin");
        if (value != null && !value.isBlank()) data.skinPath = value.trim();
        value = System.getProperty("friendsmod.skinModel");
        if (value != null && !value.isBlank()) {
            data.skinModel = "slim".equalsIgnoreCase(value.trim()) ? "slim" : "classic";
        }
        value = System.getProperty("friendsmod.minecraftName");
        if (value != null && !value.isBlank()) data.minecraftName = value.trim();
        if (data.minecraftName == null || data.minecraftName.isBlank()) data.minecraftName = data.username;
        // Migrate pre-Mono theme ids from old configs.
        if ("essentials".equals(data.uiTheme)) data.uiTheme = "mono";
        if ("polyglass".equals(data.uiTheme)) data.uiTheme = "monoglass";
        if (!java.util.Set.of("mono", "monoglass").contains(data.uiTheme)) data.uiTheme = "mono";
        if (!java.util.Set.of("mono", "blue", "green", "aqua", "violet", "amber", "rose", "orange").contains(data.uiAccent)) data.uiAccent = "mono";
        if (data.uiDim < 30) data.uiDim = 30;
        if (data.uiDim > 90) data.uiDim = 90;
        if (data.uiBlur == null) data.uiBlur = Boolean.TRUE;
        if (!"right".equals(data.uiHudCorner)) data.uiHudCorner = "left";
        if (data.uiHudFps == null) data.uiHudFps = Boolean.TRUE;
        if (data.uiHudCoords == null) data.uiHudCoords = Boolean.TRUE;
        if (data.uiHudPing == null) data.uiHudPing = Boolean.TRUE;
        if (data.uiHudKeys == null) data.uiHudKeys = Boolean.TRUE;
        dev.friendsmod.ui.UiTheme.applyTheme();
    }

    public static void save() {
        try {
            Data disk = new Data();
            disk.backendUrl = data.backendUrl;
            disk.username = data.username;
            disk.uiTheme = data.uiTheme;
            disk.uiAccent = data.uiAccent;
            disk.uiDim = data.uiDim;
            disk.uiBlur = data.uiBlur;
            disk.uiRounded = data.uiRounded;
            disk.uiHud = data.uiHud;
            disk.uiHudCorner = data.uiHudCorner;
            disk.uiHudFps = data.uiHudFps;
            disk.uiHudCoords = data.uiHudCoords;
            disk.uiHudPing = data.uiHudPing;
            disk.uiHudKeys = data.uiHudKeys;
            disk.uiIntroDone = data.uiIntroDone;
            if (FILE.getParent() != null) Files.createDirectories(FILE.getParent());
            Files.writeString(FILE, GSON.toJson(disk));
        } catch (Exception ignored) { }
    }

    private Store() { }
}
