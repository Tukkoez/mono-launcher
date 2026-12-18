package dev.friendsmod;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

/** Thin async HTTP/JSON client for the backend. */
public final class Api {
    public static final class ApiException extends RuntimeException {
        public final int status;
        public ApiException(int status, String msg) { super(msg); this.status = status; }
    }

    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public static CompletableFuture<JsonObject> call(String method, String path, JsonObject body) {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(Store.data.backendUrl + path))
                .timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json");
        if (Store.data.token != null) b.header("Authorization", "Bearer " + Store.data.token);
        b.method(method, body == null ? BodyPublishers.noBody() : BodyPublishers.ofString(body.toString()));
        return HTTP.sendAsync(b.build(), BodyHandlers.ofString()).thenApply(r -> {
            JsonObject o;
            try { o = JsonParser.parseString(r.body()).getAsJsonObject(); } catch (Exception e) { o = new JsonObject(); }
            if (r.statusCode() >= 400) {
                throw new ApiException(r.statusCode(), o.has("error") ? o.get("error").getAsString() : "HTTP " + r.statusCode());
            }
            return o;
        });
    }

    /** Human-readable message from a (possibly wrapped) failure. */
    public static String describe(Throwable t) {
        while (t instanceof CompletionException && t.getCause() != null) t = t.getCause();
        if (t instanceof ApiException) return t.getMessage();
        return "Can't reach backend (" + Store.data.backendUrl + ")";
    }

    private Api() { }
}
