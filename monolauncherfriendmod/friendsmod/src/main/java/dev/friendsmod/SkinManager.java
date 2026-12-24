package dev.friendsmod;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.client.util.SkinTextures;
import net.minecraft.util.Identifier;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Renders Mono Account skins and capes in-game.
 *
 * The local player's 64x64 skin and 64x32 cape PNGs are injected by Mono Launcher
 * as in-memory file paths (-Dfriendsmod.skin / -Dfriendsmod.skinModel /
 * -Dfriendsmod.cape / -Dfriendsmod.minecraftName). Other players' skins and
 * capes are fetched from the public backend endpoints GET /skins/:name and
 * GET /capes/:name and cached for the session. Players can also change their
 * own look from the in-game Mono home screen, which uploads to POST /me/skin
 * and POST /me/cape.
 */
public final class SkinManager {
    public record Preview(Identifier texture, String model) { }

    public static final int MAX_SKIN_BYTES = 128 * 1024;
    public static final int CAPE_WIDTH = 64;
    public static final int CAPE_HEIGHT = 32;
    private static final Identifier DEFAULT_WIDE = Identifier.of("minecraft", "textures/entity/player/wide/steve.png");
    private static final Identifier DEFAULT_SLIM = Identifier.of("minecraft", "textures/entity/player/slim/alex.png");
    private static final String LOCAL_CONFIG_NAME = "friendsmod-skin.png";
    private static final String LOCAL_MODEL_NAME = "friendsmod-skin-model.txt";
    private static final String LOCAL_CLEARED_NAME = "friendsmod-skin-cleared";
    private static final String LOCAL_CAPE_NAME = "friendsmod-cape.png";
    private static final String LOCAL_CAPE_CLEARED_NAME = "friendsmod-cape-cleared";
    private static final Set<Identifier> REGISTERED_TEXTURES = ConcurrentHashMap.newKeySet();

    private static final class Entry {
        final Identifier texture;
        final String model;
        final long nextFetchAt;

        Entry(Identifier texture, String model, long nextFetchAt) {
            this.texture = texture;
            this.model = model;
            this.nextFetchAt = nextFetchAt;
        }
    }

    private static final class CapeEntry {
        final Identifier texture;
        final long nextFetchAt;

        CapeEntry(Identifier texture, long nextFetchAt) {
            this.texture = texture;
            this.nextFetchAt = nextFetchAt;
        }
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Map<String, CapeEntry> CAPE_CACHE = new ConcurrentHashMap<>();
    private static final ExecutorService POOL = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "friendsmod-skin");
        t.setDaemon(true);
        return t;
    });
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private static volatile boolean localLoaded = false;
    private static volatile Entry localEntry = null;
    private static volatile byte[] localBytes = null;
    private static volatile boolean localCapeLoaded = false;
    private static volatile Identifier localCapeId = null;
    private static volatile byte[] localCapeBytes = null;

    public static SkinTextures skinFor(AbstractClientPlayerEntity player) {
        try {
            GameProfile profile = player.getGameProfile();
            if (profile == null) return null;
            return skinForName(profile.getName());
        } catch (Throwable t) {
            return null;
        }
    }

    public static SkinTextures skinForName(String name) {
        if (name == null || name.isBlank()) return null;
        String local = localName();
        boolean isLocal = local != null && local.equalsIgnoreCase(name);
        String key = name.toLowerCase(Locale.ROOT);
        Entry skin = resolveSkin(name, key, isLocal);
        Identifier cape = resolveCape(name, key, isLocal);
        if (skin == null && cape == null) return null;
        if (skin == null) {
            // A cape without a custom skin still needs a base player texture.
            String model = isLocal ? localModel() : "classic";
            Identifier base = "slim".equals(model) ? DEFAULT_SLIM : DEFAULT_WIDE;
            return new SkinTextures(base, null, cape, null, modelEnum(model), false);
        }
        return new SkinTextures(skin.texture, null, cape, null, modelEnum(skin.model), false);
    }

    private static SkinTextures.Model modelEnum(String model) {
        return "slim".equalsIgnoreCase(model) ? SkinTextures.Model.SLIM : SkinTextures.Model.WIDE;
    }

    private static Entry resolveSkin(String name, String key, boolean isLocal) {
        if (isLocal) {
            ensureLocalLoaded();
            Entry entry = localEntry;
            if (entry != null && entry.texture != null) return entry;
            // A cleared local skin must stay default even if an old copy is
            // still on the backend (e.g. removed while signed out).
            if (markerPresent()) return null;
        }
        long now = System.currentTimeMillis();
        Entry cached = CACHE.get(key);
        if (cached != null && (cached.texture != null || now < cached.nextFetchAt)) return cached;
        fetchRemote(name, key, cached, now);
        return cached;
    }

    private static Identifier resolveCape(String name, String key, boolean isLocal) {
        if (isLocal) {
            ensureLocalCapeLoaded();
            Identifier cape = localCapeId;
            if (cape != null) return cape;
            // Same semantics as skins: removing a cape locally suppresses an
            // older cached copy injected by the launcher.
            if (capeMarkerPresent()) return null;
        }
        long now = System.currentTimeMillis();
        CapeEntry cached = CAPE_CACHE.get(key);
        if (cached != null && (cached.texture != null || now < cached.nextFetchAt)) return cached.texture;
        fetchRemoteCape(name, key, cached, now);
        return cached == null ? null : cached.texture;
    }

    private static String localName() {
        if (Store.data.minecraftName != null && !Store.data.minecraftName.isBlank()) return Store.data.minecraftName;
        return Store.data.username;
    }

    private static synchronized void ensureLocalLoaded() {
        if (localLoaded) return;
        localLoaded = true;
        try {
            Path injected = null;
            if (Store.data.skinPath != null && !Store.data.skinPath.isBlank()) {
                Path candidate = Path.of(Store.data.skinPath);
                if (Files.isRegularFile(candidate)) injected = candidate;
            }
            Path fallback = localConfigPath();
            boolean hasFallback = Files.isRegularFile(fallback);
            long clearStamp = fileStamp(clearMarkerPath());
            if (injected != null && clearStamp > 0) {
                long injectedStamp = fileStamp(injected);
                if (clearStamp >= injectedStamp) injected = null;
            }
            Path file;
            if (injected != null && hasFallback) {
                file = fileStamp(fallback) > fileStamp(injected) ? fallback : injected;
            } else if (injected != null) {
                file = injected;
            } else if (hasFallback) {
                file = fallback;
            } else {
                file = null;
            }
            if (file == null) {
                if (clearStamp > 0) Store.data.skinModel = "classic";
                return;
            }
            byte[] bytes = Files.readAllBytes(file);
            if (bytes.length == 0 || bytes.length > MAX_SKIN_BYTES) return;
            String model;
            if (file.equals(fallback)) {
                String stored = null;
                try {
                    if (Files.isRegularFile(localModelPath())) stored = Files.readString(localModelPath()).trim();
                } catch (Throwable ignored) { }
                model = normalizeModel(stored != null ? stored : Store.data.skinModel);
                Store.data.skinModel = model;
            } else {
                model = normalizeModel(Store.data.skinModel);
            }
            Identifier texture = registerSkin("local_" + model, bytes);
            if (texture != null) {
                localEntry = new Entry(texture, model, Long.MAX_VALUE);
                localBytes = bytes;
            }
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not load local skin: " + t);
        }
    }

    private static synchronized void ensureLocalCapeLoaded() {
        if (localCapeLoaded) return;
        localCapeLoaded = true;
        try {
            Path injected = null;
            if (Store.data.capePath != null && !Store.data.capePath.isBlank()) {
                Path candidate = Path.of(Store.data.capePath);
                if (Files.isRegularFile(candidate)) injected = candidate;
            }
            Path fallback = localCapeConfigPath();
            boolean hasFallback = Files.isRegularFile(fallback);
            long clearStamp = fileStamp(localCapeClearedPath());
            if (injected != null && clearStamp > 0) {
                long injectedStamp = fileStamp(injected);
                if (clearStamp >= injectedStamp) injected = null;
            }
            Path file;
            if (injected != null && hasFallback) {
                file = fileStamp(fallback) > fileStamp(injected) ? fallback : injected;
            } else if (injected != null) {
                file = injected;
            } else if (hasFallback) {
                file = fallback;
            } else {
                file = null;
            }
            if (file == null) return;
            byte[] bytes = Files.readAllBytes(file);
            if (bytes.length == 0 || bytes.length > MAX_SKIN_BYTES) return;
            Identifier texture = registerCape("local", bytes);
            if (texture != null) {
                localCapeId = texture;
                localCapeBytes = bytes;
            }
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not load local cape: " + t);
        }
    }

    private static long fileStamp(Path path) {
        try {
            return Files.getLastModifiedTime(path).toMillis();
        } catch (Throwable ignored) {
            return 0L;
        }
    }

    /** True after a local skin removal until a newer local skin is applied. */
    private static boolean markerPresent() {
        return fileStamp(clearMarkerPath()) > 0L;
    }

    private static boolean capeMarkerPresent() {
        return fileStamp(localCapeClearedPath()) > 0L;
    }

    /** A preview of the local player's skin (custom uploaded skin, or the default Steve/Alex). */
    public static Preview displayPreview() {
        Preview local = localPreview();
        if (local != null) return local;
        String name = localName();
        if (name != null && !name.isBlank() && !markerPresent()) {
            SkinTextures textures = skinForName(name);
            if (textures != null && textures.texture() != null) {
                return new Preview(textures.texture(),
                        textures.model() == SkinTextures.Model.SLIM ? "slim" : "classic");
            }
        }
        return defaultPreview(localModel());
    }

    public static Preview localPreview() {
        ensureLocalLoaded();
        Entry entry = localEntry;
        if (entry == null || entry.texture == null) return null;
        return new Preview(entry.texture, localModel());
    }

    /** Resolves a face/doll preview for any player name, falling back to the default skin. */
    public static Preview previewForName(String name) {
        if (name == null || name.isBlank()) return defaultPreview("classic");
        String local = localName();
        if (local != null && local.equalsIgnoreCase(name)) return displayPreview();
        SkinTextures textures = skinForName(name);
        if (textures != null && textures.texture() != null) {
            String model = textures.model() == SkinTextures.Model.SLIM ? "slim" : "classic";
            return new Preview(textures.texture(), model);
        }
        return defaultPreview("classic");
    }

    public static Preview defaultPreview(String model) {
        String m = normalizeModel(model);
        Identifier id = "slim".equals(m) ? DEFAULT_SLIM : DEFAULT_WIDE;
        ensureResource(id);
        return new Preview(id, m);
    }

    public static boolean hasLocalCustom() {
        ensureLocalLoaded();
        Entry entry = localEntry;
        return entry != null && entry.texture != null;
    }

    public static byte[] localBytes() {
        ensureLocalLoaded();
        byte[] bytes = localBytes;
        return bytes == null ? null : bytes.clone();
    }

    public static String localModel() {
        ensureLocalLoaded();
        return normalizeModel(Store.data.skinModel);
    }

    public static String normalizeModel(String model) {
        return "slim".equalsIgnoreCase(model) ? "slim" : "classic";
    }

    public static String skinModel() {
        return localModel();
    }

    // ------------------------------------------------------------------ capes

    public static boolean hasLocalCustomCape() {
        ensureLocalCapeLoaded();
        return localCapeId != null;
    }

    /** Registered texture for the local cape preview, or null when none is active. */
    public static Identifier localCapeTexture() {
        ensureLocalCapeLoaded();
        return localCapeId;
    }

    /**
     * Active cape for the local player's UI previews: the local/injected cape if
     * present, otherwise a cape synced from the account, unless it was cleared locally.
     */
    public static Identifier displayCapeTexture() {
        Identifier local = localCapeTexture();
        if (local != null) return local;
        if (capeMarkerPresent()) return null;
        String name = localName();
        if (name == null || name.isBlank()) return null;
        SkinTextures textures = skinForName(name);
        return textures == null ? null : textures.capeTexture();
    }

    public static byte[] localCapeBytes() {
        ensureLocalCapeLoaded();
        byte[] bytes = localCapeBytes;
        return bytes == null ? null : bytes.clone();
    }

    /** Loads and registers a resource texture once (mod panorama, default player skins). */
    public static void ensureResource(Identifier id) {
        ensureResource(id, false);
    }

    /** Same as {@link #ensureResource(Identifier)}; {@code smooth} enables linear filtering. */
    public static void ensureResource(Identifier id, boolean smooth) {
        if (id == null || !REGISTERED_TEXTURES.add(id)) return;
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) {
            REGISTERED_TEXTURES.remove(id);
            return;
        }
        try {
            var resource = client.getResourceManager().getResource(id);
            if (resource.isEmpty()) {
                System.err.println("[FriendsMod] Missing texture resource " + id);
                return;
            }
            NativeImage image;
            try (var in = resource.get().getInputStream()) {
                image = NativeImage.read(in);
            }
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            if (smooth) texture.setFilter(true, false);
            client.getTextureManager().registerTexture(id, texture);
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not register texture " + id + ": " + t);
        }
    }

    /** Validates a 64x64 PNG skin file and returns its bytes. */
    public static byte[] readSkinFile(Path path) {
        if (path == null) throw new IllegalArgumentException("Choose a PNG file first.");
        try {
            if (!Files.isRegularFile(path)) throw new IllegalArgumentException("That file doesn't exist.");
            long size = Files.size(path);
            if (size <= 0 || size > MAX_SKIN_BYTES) {
                throw new IllegalArgumentException("Skins must be a 64x64 PNG image up to 128 KB.");
            }
            byte[] bytes = Files.readAllBytes(path);
            validateSkinBytes(bytes);
            return bytes;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Could not read that file.");
        }
    }

    public static void validateSkinBytes(byte[] bytes) {
        if (bytes == null || bytes.length < 24 || bytes.length > MAX_SKIN_BYTES) {
            throw new IllegalArgumentException("Skins must be a 64x64 PNG image up to 128 KB.");
        }
        try (NativeImage image = NativeImage.read(bytes)) {
            if (image.getWidth() != 64 || image.getHeight() != 64) {
                throw new IllegalArgumentException("Skins must be 64x64 pixels. Choose a standard Minecraft skin PNG.");
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("That file isn't a valid PNG image.");
        }
    }

    /** Validates a 64x32 PNG cape file and returns its bytes. */
    public static byte[] readCapeFile(Path path) {
        if (path == null) throw new IllegalArgumentException("Choose a PNG file first.");
        try {
            if (!Files.isRegularFile(path)) throw new IllegalArgumentException("That file doesn't exist.");
            long size = Files.size(path);
            if (size <= 0 || size > MAX_SKIN_BYTES) {
                throw new IllegalArgumentException("Capes must be a 64x32 PNG image up to 128 KB.");
            }
            byte[] bytes = Files.readAllBytes(path);
            validateCapeBytes(bytes);
            return bytes;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Could not read that file.");
        }
    }

    public static void validateCapeBytes(byte[] bytes) {
        if (bytes == null || bytes.length < 24 || bytes.length > MAX_SKIN_BYTES) {
            throw new IllegalArgumentException("Capes must be a 64x32 PNG image up to 128 KB.");
        }
        try (NativeImage image = NativeImage.read(bytes)) {
            if (image.getWidth() != CAPE_WIDTH || image.getHeight() != CAPE_HEIGHT) {
                throw new IllegalArgumentException("Capes must be 64x32 pixels. Choose a standard Minecraft cape PNG.");
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("That file isn't a valid PNG image.");
        }
    }

    /** Registers an in-memory preview texture for a pending skin upload. */
    public static Identifier previewTexture(byte[] bytes, String model) {
        String m = normalizeModel(model);
        return registerSkin("preview_" + m, bytes);
    }

    /** Registers an in-memory preview texture for a pending cape upload. */
    public static Identifier previewCapeTexture(byte[] bytes) {
        return registerCape("preview", bytes);
    }

    /**
     * Applies a new local skin (after an upload) so the player, previews and
     * subsequent lookups use it for the rest of this game session.
     */
    public static boolean applyLocalSkin(byte[] bytes, String model) {
        String m = normalizeModel(model);
        Identifier texture = registerSkin("local_" + m, bytes);
        if (texture == null) return false;
        Store.data.skinModel = m;
        try {
            Path file = localConfigPath();
            if (file.getParent() != null) Files.createDirectories(file.getParent());
            Files.write(file, bytes);
            Files.writeString(localModelPath(), m);
            Files.deleteIfExists(clearMarkerPath());
            Store.data.skinPath = file.toString();
        } catch (Throwable ignored) { }
        localEntry = new Entry(texture, m, Long.MAX_VALUE);
        localBytes = bytes.clone();
        localLoaded = true;
        return true;
    }

    /** Restores the default Minecraft skin for the rest of this session. */
    public static void clearLocalSkin() {
        localEntry = null;
        localBytes = null;
        localLoaded = true;
        Store.data.skinModel = "classic";
        Store.data.skinPath = null;
        try {
            Path marker = clearMarkerPath();
            if (marker.getParent() != null) Files.createDirectories(marker.getParent());
            Files.writeString(marker, Long.toString(System.currentTimeMillis()));
        } catch (Throwable ignored) { }
        try { Files.deleteIfExists(localConfigPath()); } catch (Throwable ignored) { }
        try { Files.deleteIfExists(localModelPath()); } catch (Throwable ignored) { }
    }

    /** Applies a new local cape (after an upload) for the rest of this game session. */
    public static boolean applyLocalCape(byte[] bytes) {
        Identifier texture = registerCape("local", bytes);
        if (texture == null) return false;
        try {
            Path file = localCapeConfigPath();
            if (file.getParent() != null) Files.createDirectories(file.getParent());
            Files.write(file, bytes);
            Files.deleteIfExists(localCapeClearedPath());
            Store.data.capePath = file.toString();
        } catch (Throwable ignored) { }
        localCapeId = texture;
        localCapeBytes = bytes.clone();
        localCapeLoaded = true;
        return true;
    }

    /** Removes the custom cape for this session and suppresses older injected caches. */
    public static void clearLocalCape() {
        localCapeId = null;
        localCapeBytes = null;
        localCapeLoaded = true;
        Store.data.capePath = null;
        try {
            Path marker = localCapeClearedPath();
            if (marker.getParent() != null) Files.createDirectories(marker.getParent());
            Files.writeString(marker, Long.toString(System.currentTimeMillis()));
        } catch (Throwable ignored) { }
        try { Files.deleteIfExists(localCapeConfigPath()); } catch (Throwable ignored) { }
    }

    /** Uploads a 64x64 PNG to the signed-in Mono Account (POST /me/skin). */
    public static CompletableFuture<JsonObject> uploadSkin(byte[] bytes, String model) {
        JsonObject body = new JsonObject();
        body.addProperty("data", Base64.getEncoder().encodeToString(bytes));
        body.addProperty("model", normalizeModel(model));
        return Api.call("POST", "/me/skin", body);
    }

    /** Removes the Mono Account's custom skin (DELETE /me/skin). */
    public static CompletableFuture<JsonObject> removeSkin() {
        return Api.call("DELETE", "/me/skin", null);
    }

    /** Uploads a 64x32 PNG to the signed-in Mono Account (POST /me/cape). */
    public static CompletableFuture<JsonObject> uploadCape(byte[] bytes) {
        JsonObject body = new JsonObject();
        body.addProperty("data", Base64.getEncoder().encodeToString(bytes));
        return Api.call("POST", "/me/cape", body);
    }

    /** Removes the Mono Account's custom cape (DELETE /me/cape). */
    public static CompletableFuture<JsonObject> removeCape() {
        return Api.call("DELETE", "/me/cape", null);
    }

    private static Path localConfigPath() {
        return FabricLoader.getInstance().getConfigDir().resolve(LOCAL_CONFIG_NAME);
    }

    private static Path localModelPath() {
        return FabricLoader.getInstance().getConfigDir().resolve(LOCAL_MODEL_NAME);
    }

    private static Path clearMarkerPath() {
        return FabricLoader.getInstance().getConfigDir().resolve(LOCAL_CLEARED_NAME);
    }

    private static Path localCapeConfigPath() {
        return FabricLoader.getInstance().getConfigDir().resolve(LOCAL_CAPE_NAME);
    }

    private static Path localCapeClearedPath() {
        return FabricLoader.getInstance().getConfigDir().resolve(LOCAL_CAPE_CLEARED_NAME);
    }

    private static void fetchRemote(String name, String key, Entry stale, long now) {
        Entry pending = new Entry(null, null, now + 15_000);
        if (stale == null) {
            if (CACHE.putIfAbsent(key, pending) != null) return;
        } else if (!CACHE.replace(key, stale, pending)) {
            return;
        }
        try {
            String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
            HttpRequest request = HttpRequest.newBuilder(URI.create(Store.data.backendUrl + "/skins/" + encoded))
                    .timeout(Duration.ofSeconds(8))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            POOL.submit(() -> {
                try {
                    HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
                    if (response.statusCode() != 200) {
                        long wait = response.statusCode() == 404 ? 120_000 : 20_000;
                        CACHE.put(key, new Entry(null, null, System.currentTimeMillis() + wait));
                        return;
                    }
                    JsonObject body = JsonParser.parseString(response.body()).getAsJsonObject();
                    if (!body.has("data") || body.get("data").isJsonNull()) {
                        CACHE.put(key, new Entry(null, null, System.currentTimeMillis() + 120_000));
                        return;
                    }
                    String model = body.has("model") ? body.get("model").getAsString() : "classic";
                    byte[] bytes = Base64.getDecoder().decode(body.get("data").getAsString());
                    if (bytes.length == 0 || bytes.length > MAX_SKIN_BYTES) throw new IllegalArgumentException("skin too large");
                    MinecraftClient client = MinecraftClient.getInstance();
                    if (client == null) return;
                    client.execute(() -> {
                        try {
                            Identifier texture = registerSkin(key, bytes);
                            if (texture == null) throw new IllegalArgumentException("invalid skin");
                            CACHE.put(key, new Entry(texture, model, Long.MAX_VALUE));
                        } catch (Throwable t) {
                            CACHE.put(key, new Entry(null, null, System.currentTimeMillis() + 60_000));
                        }
                    });
                } catch (Throwable t) {
                    CACHE.put(key, new Entry(null, null, System.currentTimeMillis() + 20_000));
                }
            });
        } catch (Throwable t) {
            CACHE.put(key, new Entry(null, null, System.currentTimeMillis() + 20_000));
        }
    }

    private static void fetchRemoteCape(String name, String key, CapeEntry stale, long now) {
        CapeEntry pending = new CapeEntry(null, now + 15_000);
        if (stale == null) {
            if (CAPE_CACHE.putIfAbsent(key, pending) != null) return;
        } else if (!CAPE_CACHE.replace(key, stale, pending)) {
            return;
        }
        try {
            String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
            HttpRequest request = HttpRequest.newBuilder(URI.create(Store.data.backendUrl + "/capes/" + encoded))
                    .timeout(Duration.ofSeconds(8))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            POOL.submit(() -> {
                try {
                    HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
                    if (response.statusCode() != 200) {
                        long wait = response.statusCode() == 404 ? 120_000 : 20_000;
                        CAPE_CACHE.put(key, new CapeEntry(null, System.currentTimeMillis() + wait));
                        return;
                    }
                    JsonObject body = JsonParser.parseString(response.body()).getAsJsonObject();
                    if (!body.has("data") || body.get("data").isJsonNull()) {
                        CAPE_CACHE.put(key, new CapeEntry(null, System.currentTimeMillis() + 120_000));
                        return;
                    }
                    byte[] bytes = Base64.getDecoder().decode(body.get("data").getAsString());
                    if (bytes.length == 0 || bytes.length > MAX_SKIN_BYTES) throw new IllegalArgumentException("cape too large");
                    MinecraftClient client = MinecraftClient.getInstance();
                    if (client == null) return;
                    client.execute(() -> {
                        try {
                            Identifier texture = registerCape(key, bytes);
                            if (texture == null) throw new IllegalArgumentException("invalid cape");
                            CAPE_CACHE.put(key, new CapeEntry(texture, Long.MAX_VALUE));
                        } catch (Throwable t) {
                            CAPE_CACHE.put(key, new CapeEntry(null, System.currentTimeMillis() + 60_000));
                        }
                    });
                } catch (Throwable t) {
                    CAPE_CACHE.put(key, new CapeEntry(null, System.currentTimeMillis() + 20_000));
                }
            });
        } catch (Throwable t) {
            CAPE_CACHE.put(key, new CapeEntry(null, System.currentTimeMillis() + 20_000));
        }
    }

    private static Identifier registerSkin(String key, byte[] bytes) {
        try {
            NativeImage image = NativeImage.read(bytes);
            if (image.getWidth() != 64 || image.getHeight() != 64) {
                image.close();
                return null;
            }
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            String safeKey = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            String name = "friendsmod_skin_" + safeKey + "_" + Integer.toHexString(Arrays.hashCode(bytes));
            return MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(name, texture);
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not register skin texture: " + t);
            return null;
        }
    }

    private static Identifier registerCape(String key, byte[] bytes) {
        try {
            NativeImage image = NativeImage.read(bytes);
            if (image.getWidth() != CAPE_WIDTH || image.getHeight() != CAPE_HEIGHT) {
                image.close();
                return null;
            }
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            String safeKey = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            String name = "friendsmod_cape_" + safeKey + "_" + Integer.toHexString(Arrays.hashCode(bytes));
            return MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(name, texture);
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not register cape texture: " + t);
            return null;
        }
    }

    private SkinManager() { }
}
