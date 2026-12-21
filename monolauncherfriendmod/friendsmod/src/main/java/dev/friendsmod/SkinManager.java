package dev.friendsmod;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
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
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Renders Mono Account skins in-game.
 *
 * The local player's 64x64 PNG is injected by Mono Launcher as an in-memory
 * file path (-Dfriendsmod.skin / -Dfriendsmod.skinModel / -Dfriendsmod.minecraftName).
 * Other players' skins are fetched from the public backend endpoint
 * GET /skins/:name and cached for the session.
 */
public final class SkinManager {
    private static final class Entry {
        final SkinTextures textures;
        final long nextFetchAt;

        Entry(SkinTextures textures, long nextFetchAt) {
            this.textures = textures;
            this.nextFetchAt = nextFetchAt;
        }
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final ExecutorService POOL = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "friendsmod-skin");
        t.setDaemon(true);
        return t;
    });
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private static volatile boolean localLoaded = false;
    private static volatile Entry localEntry = null;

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
        if (local != null && local.equalsIgnoreCase(name)) {
            ensureLocalLoaded();
            Entry entry = localEntry;
            return entry == null ? null : entry.textures;
        }
        String key = name.toLowerCase(Locale.ROOT);
        long now = System.currentTimeMillis();
        Entry cached = CACHE.get(key);
        if (cached != null) {
            if (cached.textures != null || now < cached.nextFetchAt) return cached.textures;
        }
        fetchRemote(name, key, cached, now);
        return cached == null ? null : cached.textures;
    }

    private static String localName() {
        if (Store.data.minecraftName != null && !Store.data.minecraftName.isBlank()) return Store.data.minecraftName;
        return Store.data.username;
    }

    private static synchronized void ensureLocalLoaded() {
        String path = Store.data.skinPath;
        if (localLoaded) return;
        localLoaded = true;
        if (path == null || path.isBlank()) return;
        try {
            Path file = Path.of(path);
            if (!Files.isRegularFile(file)) return;
            byte[] bytes = Files.readAllBytes(file);
            SkinTextures textures = register("local", bytes, Store.data.skinModel);
            if (textures != null) localEntry = new Entry(textures, Long.MAX_VALUE);
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not load local skin: " + t);
        }
    }

    private static void fetchRemote(String name, String key, Entry stale, long now) {
        Entry pending = new Entry(null, now + 15_000);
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
                        CACHE.put(key, new Entry(null, System.currentTimeMillis() + wait));
                        return;
                    }
                    JsonObject body = JsonParser.parseString(response.body()).getAsJsonObject();
                    if (!body.has("data") || body.get("data").isJsonNull()) {
                        CACHE.put(key, new Entry(null, System.currentTimeMillis() + 120_000));
                        return;
                    }
                    String model = body.has("model") ? body.get("model").getAsString() : "classic";
                    byte[] bytes = Base64.getDecoder().decode(body.get("data").getAsString());
                    if (bytes.length == 0 || bytes.length > 128 * 1024) throw new IllegalArgumentException("skin too large");
                    MinecraftClient client = MinecraftClient.getInstance();
                    if (client == null) return;
                    client.execute(() -> {
                        try {
                            SkinTextures textures = register(key, bytes, model);
                            CACHE.put(key, new Entry(textures, Long.MAX_VALUE));
                        } catch (Throwable t) {
                            CACHE.put(key, new Entry(null, System.currentTimeMillis() + 60_000));
                        }
                    });
                } catch (Throwable t) {
                    CACHE.put(key, new Entry(null, System.currentTimeMillis() + 20_000));
                }
            });
        } catch (Throwable t) {
            CACHE.put(key, new Entry(null, System.currentTimeMillis() + 20_000));
        }
    }

    private static SkinTextures register(String key, byte[] bytes, String model) {
        try {
            NativeImage image = NativeImage.read(bytes);
            if (image.getWidth() != 64 || image.getHeight() != 64) {
                image.close();
                return null;
            }
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            String safeKey = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            String name = "friendsmod_skin_" + safeKey + "_" + Integer.toHexString(Arrays.hashCode(bytes));
            Identifier id = MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(name, texture);
            SkinTextures.Model m = "slim".equalsIgnoreCase(model) ? SkinTextures.Model.SLIM : SkinTextures.Model.WIDE;
            return new SkinTextures(id, null, null, null, m, false);
        } catch (Throwable t) {
            System.err.println("[FriendsMod] Could not register skin texture: " + t);
            return null;
        }
    }

    private SkinManager() { }
}
