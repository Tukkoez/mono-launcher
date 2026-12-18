package dev.friendsmod;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.minecraft.client.MinecraftClient;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Loopback HTTP bridge for Mono Launcher: /status, /host, /unhost, /join.
 * Only listens on 127.0.0.1 with the random bearer token the launcher supplies.
 */
public final class ControlServer {
    private static HttpServer server;

    public static synchronized void start() {
        int port = Store.data.controlPort;
        String token = Store.data.controlToken;
        if (port <= 0 || token == null || token.isBlank() || server != null) return;
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
            s.createContext("/", exchange -> handle(exchange, token));
            s.setExecutor(Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "friendsmod-control");
                t.setDaemon(true);
                return t;
            }));
            s.start();
            server = s;
        } catch (Exception e) {
            System.err.println("[FriendsMod] Could not start launcher control bridge: " + e);
        }
    }

    private static void handle(HttpExchange ex, String token) throws IOException {
        try {
            if (!authorized(ex, token)) {
                respond(ex, 401, error("Unauthorized"));
                return;
            }
            String method = ex.getRequestMethod();
            String path = ex.getRequestURI().getPath();
            if (path.length() > 1 && path.endsWith("/")) path = path.substring(0, path.length() - 1);

            switch (method + " " + path) {
                case "GET /status" -> respond(ex, 200, status());
                case "POST /host" -> {
                    JsonObject body = readJson(ex);
                    boolean offline = !body.has("offline") || body.get("offline").getAsBoolean();
                    CompletableFuture<String> hosted = Hosting.hostAsync(offline);
                    try {
                        String address = hosted.get(14, TimeUnit.SECONDS);
                        JsonObject out = new JsonObject();
                        out.addProperty("ok", true);
                        out.addProperty("hosting", true);
                        out.addProperty("address", address);
                        out.addProperty("joining", Hosting.isJoining());
                        respond(ex, 200, out);
                    } catch (Exception e) {
                        Throwable cause = e.getCause() != null ? e.getCause() : e;
                        respond(ex, 400, error(Api.describe(cause)));
                    }
                }
                case "POST /unhost", "POST /stop" -> {
                    MinecraftClient.getInstance().execute(Hosting::unhost);
                    JsonObject out = new JsonObject();
                    out.addProperty("ok", true);
                    out.addProperty("hosting", false);
                    out.addProperty("joining", Hosting.isJoining());
                    respond(ex, 200, out);
                }
                case "POST /join" -> {
                    JsonObject body = readJson(ex);
                    String friend = stringField(body, "friend");
                    if (friend == null) friend = stringField(body, "name");
                    if (friend == null) friend = stringField(body, "code");
                    if (friend == null || friend.isBlank()) {
                        respond(ex, 400, error("Missing friend name."));
                        return;
                    }
                    String name = friend.trim();
                    CompletableFuture<String> out = new CompletableFuture<>();
                    MinecraftClient.getInstance().execute(() -> out.complete(Hosting.join(name)));
                    String err;
                    try {
                        err = out.get(8, TimeUnit.SECONDS);
                    } catch (Exception e) {
                        Throwable cause = e.getCause() != null ? e.getCause() : e;
                        err = Api.describe(cause);
                    }
                    if (err != null) {
                        respond(ex, 400, error(err));
                    } else {
                        JsonObject ok = new JsonObject();
                        ok.addProperty("ok", true);
                        ok.addProperty("joining", true);
                        respond(ex, 200, ok);
                    }
                }
                default -> respond(ex, 404, error("Not found."));
            }
        } catch (Exception e) {
            respond(ex, 500, error(Api.describe(e)));
        }
    }

    private static JsonObject status() {
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("hosting", Hosting.isHosting());
        out.addProperty("address", Hosting.address());
        out.addProperty("joining", Hosting.isJoining());
        out.addProperty("loggedIn", Social.loggedIn());
        out.addProperty("username", Social.username());
        out.addProperty("backend", Store.data.backendUrl);
        return out;
    }

    private static boolean authorized(HttpExchange ex, String token) {
        String header = ex.getRequestHeaders().getFirst("Authorization");
        if (header == null || !header.startsWith("Bearer ")) return false;
        String supplied = header.substring(7).trim();
        return MessageDigest.isEqual(
            supplied.getBytes(StandardCharsets.UTF_8),
            token.getBytes(StandardCharsets.UTF_8));
    }

    private static JsonObject readJson(HttpExchange ex) {
        try (InputStream in = ex.getRequestBody()) {
            byte[] bytes = in.readNBytes(64 * 1024);
            if (bytes.length == 0) return new JsonObject();
            JsonElement parsed = JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8));
            return parsed != null && parsed.isJsonObject() ? parsed.getAsJsonObject() : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    private static String stringField(JsonObject body, String key) {
        if (!body.has(key) || body.get(key).isJsonNull()) return null;
        try {
            return body.get(key).getAsString();
        } catch (Exception e) {
            return null;
        }
    }

    private static JsonObject error(String message) {
        JsonObject out = new JsonObject();
        out.addProperty("ok", false);
        out.addProperty("error", message == null || message.isBlank() ? "Request failed." : message);
        return out;
    }

    private static void respond(HttpExchange ex, int status, JsonObject body) throws IOException {
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }

    private ControlServer() { }
}
