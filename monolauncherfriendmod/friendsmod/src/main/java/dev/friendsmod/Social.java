package dev.friendsmod;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.friendsmod.ui.UiState;
import net.minecraft.client.MinecraftClient;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Public API for everything social. A UI layer should only need this class:
 * call the methods, and register a Listener to be told about messages / friend list changes.
 * Listeners are always invoked on the Minecraft client thread.
 */
public final class Social {
    public record Friend(String name, String minecraftName, boolean online, String host) { }
    public record Message(long id, String from, String text, long timestamp) { }
    public record FriendsState(List<Friend> friends, List<String> incoming, List<String> outgoing) { }

    public interface Listener {
        default void onMessage(Message m) { }
        default void onFriends(FriendsState s) { }
    }

    private static final List<Listener> LISTENERS = new CopyOnWriteArrayList<>();
    private static volatile FriendsState state = new FriendsState(List.of(), List.of(), List.of());
    private static ScheduledExecutorService pool;

    public static void addListener(Listener l) { LISTENERS.add(l); }
    public static FriendsState friends() { return state; }
    public static boolean loggedIn() { return Store.data.token != null; }
    public static String username() { return Store.data.username; }

    // ---------- accounts ----------
    // Accounts are Google-only. Mono Launcher signs in through Google and
    // injects the session token in memory at launch (Store.load reads the
    // friendsmod.token system property), so the mod has no password login.

    public static CompletableFuture<Void> logout() {
        CompletableFuture<Void> f = Api.call("POST", "/logout", null).thenAccept(o -> { }).exceptionally(e -> null);
        Store.data.token = null;
        Store.data.username = null;
        Store.save();
        state = new FriendsState(List.of(), List.of(), List.of());
        return f;
    }

    // ---------- friends ----------

    private static CompletableFuture<JsonObject> nameCall(String path, String name) {
        JsonObject b = new JsonObject();
        b.addProperty("name", name);
        return Api.call("POST", path, b);
    }

    /** Result is "requested" or "friends" (if they had already asked you). */
    public static CompletableFuture<String> addFriend(String name) { return nameCall("/friends/add", name).thenApply(o -> o.get("status").getAsString()); }
    public static CompletableFuture<Void> acceptFriend(String name) { return nameCall("/friends/accept", name).thenAccept(o -> { }); }
    public static CompletableFuture<Void> removeFriend(String name) { return nameCall("/friends/remove", name).thenAccept(o -> { }); }

    public static CompletableFuture<Void> sendMessage(String to, String text) {
        JsonObject b = new JsonObject();
        b.addProperty("to", to);
        b.addProperty("text", text);
        return Api.call("POST", "/messages", b).thenAccept(o -> UiState.outgoing(to, text));
    }

    // ---------- hosting presence ----------

    /** Publish "my world is open on this port". The backend records your public IP. */
    public static CompletableFuture<String> publishHost(int port) {
        JsonObject b = new JsonObject();
        b.addProperty("port", port);
        return Api.call("POST", "/host", b).thenApply(o -> o.get("address").getAsString());
    }

    /** Publish an explicit address, e.g. from a tunnel service. */
    public static CompletableFuture<String> publishHostAddress(String address) {
        JsonObject b = new JsonObject();
        b.addProperty("address", address);
        return Api.call("POST", "/host", b).thenApply(o -> o.get("address").getAsString());
    }

    public static CompletableFuture<Void> unpublishHost() {
        if (!loggedIn()) return CompletableFuture.completedFuture(null);
        return Api.call("DELETE", "/host", null).thenAccept(o -> { }).exceptionally(e -> null);
    }

    // ---------- polling ----------

    /** Starts the background poller (idempotent). Also doubles as the online heartbeat. */
    public static synchronized void startPolling() {
        if (pool != null) return;
        pool = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "friendsmod-poll");
            t.setDaemon(true);
            return t;
        });
        pool.scheduleWithFixedDelay(Social::tick, 0, 3, TimeUnit.SECONDS);
    }

    /** Asks the poller to refresh now instead of waiting for the next 3-second tick. */
    public static void refreshNow() {
        if (pool != null && loggedIn()) pool.execute(Social::tick);
    }

    private static void tick() {
        if (!loggedIn()) return;
        try {
            JsonArray msgs = Api.call("GET", "/messages", null).join().getAsJsonArray("messages");
            List<Message> out = new ArrayList<>();
            for (JsonElement e : msgs) {
                JsonObject m = e.getAsJsonObject();
                out.add(new Message(m.get("id").getAsLong(), m.get("from").getAsString(), m.get("text").getAsString(), m.get("ts").getAsLong()));
            }

            JsonObject f = Api.call("GET", "/friends", null).join();
            List<Friend> friends = new ArrayList<>();
            for (JsonElement e : f.getAsJsonArray("friends")) {
                JsonObject o = e.getAsJsonObject();
                String name = o.get("name").getAsString();
                String mcName = o.has("minecraftName") && !o.get("minecraftName").isJsonNull()
                        ? o.get("minecraftName").getAsString() : name;
                friends.add(new Friend(name, mcName, o.get("online").getAsBoolean(),
                        o.get("host").isJsonNull() ? null : o.get("host").getAsString()));
            }
            FriendsState fresh = new FriendsState(friends, strings(f.getAsJsonArray("incoming")), strings(f.getAsJsonArray("outgoing")));
            FriendsState old = state;
            state = fresh;

            MinecraftClient.getInstance().execute(() -> {
                for (Message m : out) UiState.incoming(m.from(), m.text(), m.timestamp());
                for (Listener l : LISTENERS) {
                    for (Message m : out) l.onMessage(m);
                    l.onFriends(fresh);
                }
            });
        } catch (Exception ex) {
            Throwable c = ex.getCause() != null ? ex.getCause() : ex;
            if (c instanceof Api.ApiException ae && ae.status == 401) { // token expired / revoked
                Store.data.token = null;
                Store.save();
                MinecraftClient.getInstance().execute(() -> Chat.error("Your Mono Account session expired. Sign in again with Google in Mono Launcher and relaunch."));
            }
            // otherwise: backend temporarily unreachable, try again next tick
        }
    }

    private static List<String> strings(JsonArray a) {
        List<String> l = new ArrayList<>();
        for (JsonElement e : a) l.add(e.getAsString());
        return l;
    }

    private Social() { }
}
