package app.mono;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Loopback-only control endpoint used by Mono Launcher to ask the mod to host
 * or join a world. Protected by a random per-launch bearer token passed on the
 * JVM command line; never exposed beyond 127.0.0.1.
 */
public final class MonoBridge {
    private HttpServer server;
    private String token;

    public void start() {
        String portValue = System.getProperty("mono.controlPort", "").trim();
        token = System.getProperty("mono.controlToken", "").trim();
        if (portValue.isEmpty() || token.isEmpty()) {
            return;
        }
        try {
            int port = Integer.parseInt(portValue);
            if (port <= 0 || port > 65535) return;
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 4);
            server.createContext("/", this::handle);
            ExecutorService pool = Executors.newFixedThreadPool(2, r -> {
                Thread t = new Thread(r, "mono-bridge");
                t.setDaemon(true);
                return t;
            });
            server.setExecutor(pool);
            server.start();
            MonoMod.LOGGER.info("Mono control bridge listening on 127.0.0.1:{}", port);
        } catch (Exception e) {
            MonoMod.LOGGER.warn("Mono control bridge could not start: {}", e.getMessage());
        }
    }

    private void handle(HttpExchange exchange) throws IOException {
        try {
            String auth = exchange.getRequestHeaders().getFirst("Authorization");
            if (auth == null || !auth.equals("Bearer " + token)) {
                respond(exchange, 403, error("Forbidden"));
                return;
            }
            String path = exchange.getRequestURI().getPath();
            String method = exchange.getRequestMethod();
            if ("GET".equals(method) && "/status".equals(path)) {
                JsonObject out = new JsonObject();
                out.addProperty("ok", true);
                out.addProperty("licensed", MonoMod.licensed);
                out.addProperty("hosting", MonoMod.world != null && MonoMod.world.isHosting());
                out.addProperty("code", MonoMod.world != null && MonoMod.world.hostingCode() != null ? MonoMod.world.hostingCode() : "");
                out.addProperty("joining", MonoMod.world != null && MonoMod.world.isJoining());
                respond(exchange, 200, out);
                return;
            }
            if (!"POST".equals(method)) {
                respond(exchange, 405, error("Method not allowed"));
                return;
            }
            if ("/host".equals(path)) {
                if (!MonoMod.licensed) {
                    respond(exchange, 403, error(MonoMod.licenseError));
                    return;
                }
                try {
                    String code = MonoMod.world.host().get(40, TimeUnit.SECONDS);
                    JsonObject out = new JsonObject();
                    out.addProperty("ok", true);
                    out.addProperty("code", code);
                    respond(exchange, 200, out);
                } catch (Exception e) {
                    respond(exchange, 409, error(rootMessage(e)));
                }
                return;
            }
            if ("/join".equals(path)) {
                if (!MonoMod.licensed) {
                    respond(exchange, 403, error(MonoMod.licenseError));
                    return;
                }
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                String code = "";
                try {
                    JsonObject parsed = JsonParser.parseString(body).getAsJsonObject();
                    if (parsed.has("code")) code = parsed.get("code").getAsString();
                } catch (Exception ignored) {
                }
                try {
                    String joined = MonoMod.world.join(code).get(40, TimeUnit.SECONDS);
                    JsonObject out = new JsonObject();
                    out.addProperty("ok", true);
                    out.addProperty("code", joined);
                    respond(exchange, 200, out);
                } catch (Exception e) {
                    respond(exchange, 409, error(rootMessage(e)));
                }
                return;
            }
            if ("/stop".equals(path)) {
                MonoMod.world.stop(true);
                JsonObject out = new JsonObject();
                out.addProperty("ok", true);
                respond(exchange, 200, out);
                return;
            }
            respond(exchange, 404, error("Not found"));
        } catch (Throwable t) {
            try {
                respond(exchange, 500, error(rootMessage(t)));
            } catch (IOException ignored) {
            }
        }
    }

    private static String rootMessage(Throwable t) {
        Throwable cause = t;
        String message = null;
        while (cause != null) {
            if (cause.getMessage() != null && !cause.getMessage().isBlank()) message = cause.getMessage();
            cause = cause.getCause();
        }
        return message != null ? message : "Mono mod request failed";
    }

    private static JsonObject error(String message) {
        JsonObject out = new JsonObject();
        out.addProperty("ok", false);
        out.addProperty("error", message);
        return out;
    }

    private static void respond(HttpExchange exchange, int status, JsonObject body) throws IOException {
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
