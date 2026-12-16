package app.mono;

import com.mojang.authlib.GameProfile;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.client.util.SkinTextures;
import net.minecraft.util.Identifier;

/**
 * First-party skin and cape loading for the Mono mod. Skins are staged by Mono
 * Launcher in {@code config/mono/{skins,capes}/<Player>.png}; shared textures
 * for Mono friends are fetched from the configured Mono skin service. No
 * third-party skin mod is required.
 */
public final class MonoSkins {
    private static final long CACHE_MS = 60_000;
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final HttpClient HTTP = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(8))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private static final Map<String, Cached> CACHE = new ConcurrentHashMap<>();
    private static volatile Set<String> friends = Set.of();

    private record Cached(CompletableFuture<SkinTextures> future, long at) {}

    private MonoSkins() {
    }

    /** Remembers accepted Mono friends so only their shared textures are requested. */
    public static void setFriends(List<MonoApi.Friend> list) {
        if (list == null) {
            friends = Set.of();
            return;
        }
        friends = list.stream()
            .map(friend -> friend.username().toLowerCase(Locale.ROOT))
            .collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    /**
     * Returns custom skin textures for this Mono session, or {@code null} when
     * vanilla loading should handle the profile.
     */
    public static CompletableFuture<SkinTextures> fetch(GameProfile profile) {
        if (!MonoMod.licensed || profile == null || profile.getName() == null || profile.getId() == null) {
            return null;
        }
        String name = profile.getName();
        UUID id = profile.getId();
        boolean self = isSelf(name, id);
        boolean sharedCandidate = self || friends.contains(name.toLowerCase(Locale.ROOT));
        Path skinPath = Path.of("config", "mono", "skins", name + ".png");
        Path capePath = Path.of("config", "mono", "capes", name + ".png");
        boolean localSkin = self && Files.isRegularFile(skinPath);
        boolean localCape = self && Files.isRegularFile(capePath);
        String skinApi = System.getProperty("mono.skinApi", "").trim().replaceAll("/+$", "");

        if (self && (localSkin || localCape)) {
            return cached(profile, () -> CompletableFuture.supplyAsync(() -> {
                try {
                    byte[] skin = localSkin ? readLocal(skinPath) : null;
                    byte[] cape = localCape ? readLocal(capePath) : null;
                    if (skin == null && cape == null) return null;
                    return register(profile, skin, cape);
                } catch (Exception e) {
                    MonoMod.LOGGER.warn("Could not load local skin for {}: {}", name, e.getMessage());
                    return null;
                }
            }));
        }

        if (sharedCandidate && !skinApi.isEmpty()) {
            return cached(profile, () -> fetchRemote(profile, skinApi));
        }
        return null;
    }

    private static CompletableFuture<SkinTextures> cached(GameProfile profile, java.util.function.Supplier<CompletableFuture<SkinTextures>> loader) {
        String key = profile.getId().toString();
        long now = System.currentTimeMillis();
        Cached existing = CACHE.get(key);
        if (existing != null && now - existing.at() < CACHE_MS) {
            return existing.future();
        }
        CompletableFuture<SkinTextures> future = loader.get();
        if (future == null) return null;
        CACHE.put(key, new Cached(future, now));
        future.whenComplete((value, error) -> {
            if (value == null || error != null) CACHE.remove(key, new Cached(future, now));
        });
        return future;
    }

    private static boolean isSelf(String name, UUID id) {
        String configuredUuid = System.getProperty("mono.uuid", "").trim();
        if (!configuredUuid.isEmpty()) {
            try {
                if (UUID.fromString(configuredUuid).equals(id)) return true;
            } catch (IllegalArgumentException ignored) {
            }
        }
        String configuredName = System.getProperty("mono.username", "").trim();
        return !configuredName.isEmpty() && configuredName.equalsIgnoreCase(name);
    }

    private static byte[] readLocal(Path path) throws IOException {
        if (Files.size(path) > MAX_BYTES) return null;
        return Files.readAllBytes(path);
    }

    private static CompletableFuture<SkinTextures> fetchRemote(GameProfile profile, String root) {
        String name = profile.getName();
        CompletableFuture<byte[]> skinFuture = download(root + "/api/skins/" + name + "/skin.png");
        CompletableFuture<byte[]> capeFuture = download(root + "/api/skins/" + name + "/cape.png");
        return CompletableFuture.allOf(skinFuture, capeFuture).thenApply(ignored -> {
            byte[] skin = skinFuture.join();
            byte[] cape = capeFuture.join();
            if (skin == null && cape == null) return null;
            try {
                return register(profile, skin, cape);
            } catch (Exception e) {
                MonoMod.LOGGER.warn("Could not decode shared skin for {}: {}", name, e.getMessage());
                return null;
            }
        }).exceptionally(error -> null);
    }

    private static CompletableFuture<byte[]> download(String url) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(10))
                .header("Accept", "image/png")
                .GET()
                .build();
            return HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray())
                .orTimeout(12, TimeUnit.SECONDS)
                .thenApply(response -> {
                    if (response.statusCode() != 200) return null;
                    byte[] bytes = response.body();
                    if (bytes == null || bytes.length < 24 || bytes.length > MAX_BYTES) return null;
                    return bytes;
                })
                .exceptionally(error -> null);
        } catch (Exception e) {
            return CompletableFuture.completedFuture(null);
        }
    }

    private static SkinTextures register(GameProfile profile, byte[] skinBytes, byte[] capeBytes) throws Exception {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) throw new IllegalStateException("Minecraft client is not ready");
        Identifier skinId = skinBytes != null ? registerTexture(skinBytes, profile.getId(), "skin") : null;
        Identifier capeId = capeBytes != null ? registerTexture(capeBytes, profile.getId(), "cape") : null;
        if (skinId == null && capeId == null) return null;
        if (skinId == null) {
            // A cape-only override still needs a skin texture; use the default
            // offline skin so the player stays visible.
            SkinTextures fallback = net.minecraft.client.util.DefaultSkinHelper.getSkinTextures(profile);
            skinId = fallback.texture();
        }
        String source = skinBytes != null ? "mono-local" : "mono-cape";
        return new SkinTextures(skinId, source, capeId, capeId, SkinTextures.Model.WIDE, false);
    }

    private static Identifier registerTexture(byte[] bytes, UUID uuid, String kind) {
        NativeImage image;
        try {
            image = NativeImage.read(bytes);
        } catch (Exception e) {
            return null;
        }
        int width = image.getWidth();
        int height = image.getHeight();
        if (width < 32 || height < 32 || width > 4096 || height > 4096 || (width != height && width != height * 2)) {
            image.close();
            return null;
        }
        MinecraftClient client = MinecraftClient.getInstance();
        Identifier identifier = Identifier.of("mono", kind + "/" + uuid.toString().replace("-", ""));
        client.execute(() -> client.getTextureManager().registerTexture(identifier, new NativeImageBackedTexture(image)));
        return identifier;
    }
}
