package app.mono;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Thin client for the hosted Mono service. The session token is injected into
 * the JVM by Mono Launcher and never written to disk. Without a valid token
 * every feature in this mod stays disabled.
 */
public final class MonoApi {
    public record Friend(String id, String username, String uuid, boolean online, boolean hosting, String world) {}
    public record Message(String id, String from, String to, String kind, String body, long durationMs, long createdAt, boolean read) {}

    private static final HttpClient HTTP = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .build();

    private final String base;
    private final String token;

    public MonoApi() {
        String configured = System.getProperty("mono.api", "https://mono-accounts-api.skin-api.workers.dev");
        this.base = configured.replaceAll("/+$", "");
        this.token = System.getProperty("mono.token", "").trim();
    }

    public boolean hasToken() {
        return !token.isEmpty();
    }

    public String token() {
        return token;
    }

    public String base() {
        return base;
    }

    public String websocketBase() {
        if (base.startsWith("https://")) return "wss://" + base.substring("https://".length());
        if (base.startsWith("http://")) return "ws://" + base.substring("http://".length());
        return base;
    }

    public CompletableFuture<JsonObject> request(String method, String path, JsonObject body) {
        if (!hasToken()) {
            return CompletableFuture.failedFuture(new IOException("Sign in to Mono Launcher to use Mono features."));
        }
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(base + path))
            .timeout(Duration.ofSeconds(25))
            .header("Authorization", "Bearer " + token)
            .header("Accept", "application/json");
        if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.header("Content-Type", "application/json");
            builder.method(method, HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8));
        }
        return HTTP.sendAsync(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
            .thenApply(response -> {
                JsonElement parsed;
                try {
                    parsed = JsonParser.parseString(response.body());
                } catch (Exception e) {
                    parsed = null;
                }
                if (response.statusCode() >= 200 && response.statusCode() < 300) {
                    return parsed != null && parsed.isJsonObject() ? parsed.getAsJsonObject() : new JsonObject();
                }
                String message = "Mono service returned HTTP " + response.statusCode();
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject obj = parsed.getAsJsonObject();
                    if (obj.has("error") && obj.get("error").isJsonPrimitive()) {
                        message = obj.get("error").getAsString();
                    }
                }
                throw new MonoApiException(message, response.statusCode());
            });
    }

    public CompletableFuture<Boolean> verify() {
        return request("GET", "/api/mod/verify", null).thenApply(body -> body.has("valid") && body.get("valid").getAsBoolean());
    }

    public CompletableFuture<List<Friend>> friends() {
        return request("GET", "/api/friends", null).thenApply(body -> {
            List<Friend> list = new ArrayList<>();
            JsonArray arr = body.has("friends") && body.get("friends").isJsonArray() ? body.getAsJsonArray("friends") : new JsonArray();
            for (JsonElement element : arr) {
                if (!element.isJsonObject()) continue;
                JsonObject o = element.getAsJsonObject();
                list.add(new Friend(
                    str(o, "id"),
                    str(o, "username"),
                    str(o, "uuid"),
                    bool(o, "online"),
                    bool(o, "hosting"),
                    o.has("world") && !o.get("world").isJsonNull() ? o.get("world").getAsString() : null
                ));
            }
            return list;
        });
    }

    public CompletableFuture<List<Message>> messages(String friendId, long after) {
        String query = "/api/messages?with=" + encode(friendId) + "&after=" + Math.max(0, after);
        return request("GET", query, null).thenApply(body -> parseMessages(body));
    }

    public CompletableFuture<Message> sendText(String friendId, String text) {
        JsonObject body = new JsonObject();
        body.addProperty("to", friendId);
        body.addProperty("kind", "text");
        body.addProperty("body", text);
        body.addProperty("durationMs", 0);
        return request("POST", "/api/messages", body).thenApply(response -> {
            JsonObject m = response.has("message") ? response.getAsJsonObject("message") : response;
            return parseMessage(m);
        });
    }

    public CompletableFuture<Void> markRead(String friendId) {
        JsonObject body = new JsonObject();
        body.addProperty("with", friendId);
        return request("POST", "/api/messages/read", body).thenApply(ignored -> null);
    }

    public CompletableFuture<JsonObject> worldHost() {
        return request("POST", "/api/world/host", new JsonObject());
    }

    public CompletableFuture<JsonObject> worldJoin(String code) {
        JsonObject body = new JsonObject();
        body.addProperty("code", code);
        return request("POST", "/api/world/join", body);
    }

    public CompletableFuture<Void> worldStop() {
        return request("POST", "/api/world/stop", new JsonObject()).thenApply(ignored -> null);
    }

    public CompletableFuture<Void> setPresence(String code) {
        JsonObject body = new JsonObject();
        if (code == null) body.add("world", com.google.gson.JsonNull.INSTANCE);
        else body.addProperty("world", code);
        return request("POST", "/api/presence", body).thenApply(ignored -> null);
    }

    public CompletableFuture<String> me() {
        return request("GET", "/api/me", null).thenApply(body -> {
            if (body.has("account") && body.get("account").isJsonObject()) {
                JsonObject account = body.getAsJsonObject("account");
                return str(account, "username");
            }
            return str(body, "username");
        });
    }

    private static List<Message> parseMessages(JsonObject body) {
        List<Message> list = new ArrayList<>();
        JsonArray arr = body.has("messages") && body.get("messages").isJsonArray() ? body.getAsJsonArray("messages") : new JsonArray();
        for (JsonElement element : arr) {
            if (element.isJsonObject()) list.add(parseMessage(element.getAsJsonObject()));
        }
        return list;
    }

    private static Message parseMessage(JsonObject o) {
        return new Message(
            str(o, "id"),
            str(o, "from"),
            str(o, "to"),
            str(o, "kind"),
            str(o, "body"),
            o.has("durationMs") && o.get("durationMs").isJsonPrimitive() ? o.get("durationMs").getAsLong() : 0,
            o.has("createdAt") && o.get("createdAt").isJsonPrimitive() ? o.get("createdAt").getAsLong() : 0,
            bool(o, "read")
        );
    }

    private static String str(JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonPrimitive() ? o.get(key).getAsString() : "";
    }

    private static boolean bool(JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonPrimitive() && o.get(key).getAsBoolean();
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    public static final class MonoApiException extends RuntimeException {
        private final int status;

        public MonoApiException(String message, int status) {
            super(message);
            this.status = status;
        }

        public int status() {
            return status;
        }
    }
}
