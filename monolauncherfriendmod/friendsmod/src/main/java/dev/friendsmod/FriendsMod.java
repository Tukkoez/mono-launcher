package dev.friendsmod;

import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.arguments.StringArgumentType;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandManager;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.FabricClientCommandSource;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.client.MinecraftClient;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;

import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.argument;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.literal;

/**
 * Command interface (no GUI). Every command is a thin wrapper over {@link Social} and {@link Hosting},
 * so a UI can call those directly instead.
 */
public class FriendsMod implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Store.load();
        ControlServer.start();

        Social.addListener(new Social.Listener() {
            private final Map<String, String> lastHost = new HashMap<>();
            private final Set<String> seenRequests = new HashSet<>();
            private boolean first = true;

            @Override public void onMessage(Social.Message m) {
                Chat.print("§d[DM] §f" + m.from() + "§7: §f" + m.text());
            }

            @Override public void onFriends(Social.FriendsState s) {
                for (Social.Friend f : s.friends()) {
                    String prev = lastHost.put(f.name(), f.host() == null ? "" : f.host());
                    if (!first && f.host() != null && (prev == null || prev.isEmpty())) {
                        Chat.info(f.name() + " opened their world at " + f.host() + ". Join with §e/joinf " + f.name());
                    }
                }
                for (String name : s.incoming()) {
                    if (seenRequests.add(name)) Chat.info(name + " sent you a friend request. §e/friend accept " + name);
                }
                first = false;
            }
        });

        if (Social.loggedIn()) Social.startPolling();
        ServerLifecycleEvents.SERVER_STOPPING.register(server -> Hosting.unhost());
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            Hosting.tick();
            AutoJoin.tick();
        });
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) -> registerCommands(dispatcher));
    }

    private static <T> void report(CompletableFuture<T> f, Function<T, String> ok) {
        f.whenComplete((v, e) -> {
            if (e != null) Chat.error(Api.describe(e));
            else Chat.info(ok.apply(v));
        });
    }

    private static String mcName() { return MinecraftClient.getInstance().getSession().getUsername(); }

    private static void registerCommands(CommandDispatcher<FabricClientCommandSource> d) {
        // /acc register|login <password>   (account name = your in-game username)
        d.register(literal("acc")
            .then(literal("register").then(argument("password", StringArgumentType.word()).executes(c -> {
                report(Social.register(mcName(), StringArgumentType.getString(c, "password")), v -> "Registered and logged in as " + Social.username());
                return 1;
            })))
            .then(literal("login").then(argument("password", StringArgumentType.word()).executes(c -> {
                report(Social.login(mcName(), StringArgumentType.getString(c, "password")), v -> "Logged in as " + Social.username());
                return 1;
            })))
            .then(literal("logout").executes(c -> {
                report(Social.logout(), v -> "Logged out.");
                return 1;
            }))
            .then(literal("backend").then(argument("url", StringArgumentType.greedyString()).executes(c -> {
                Store.data.backendUrl = StringArgumentType.getString(c, "url").trim().replaceAll("/+$", "");
                Store.save();
                Chat.info("Backend set to " + Store.data.backendUrl);
                return 1;
            })))
            .then(literal("status").executes(c -> {
                Chat.info("Backend: " + Store.data.backendUrl + " | " + (Social.loggedIn() ? "logged in as " + Social.username() : "not logged in"));
                return 1;
            })));

        d.register(literal("friend")
            .then(literal("add").then(argument("name", StringArgumentType.word()).executes(c -> {
                report(Social.addFriend(StringArgumentType.getString(c, "name")),
                    s -> s.equals("friends") ? "You're now friends!" : "Friend request sent.");
                return 1;
            })))
            .then(literal("accept").then(argument("name", StringArgumentType.word()).executes(c -> {
                report(Social.acceptFriend(StringArgumentType.getString(c, "name")), v -> "Friend added.");
                return 1;
            })))
            .then(literal("remove").then(argument("name", StringArgumentType.word()).executes(c -> {
                report(Social.removeFriend(StringArgumentType.getString(c, "name")), v -> "Removed.");
                return 1;
            })))
            .then(literal("list").executes(c -> {
                Social.FriendsState s = Social.friends();
                if (s.friends().isEmpty()) Chat.info("No friends yet. /friend add <name>");
                for (Social.Friend f : s.friends()) {
                    Chat.print("§b[Friends] " + (f.online() ? "§a● " : "§7● ") + "§f" + f.name()
                            + (f.host() != null ? " §e(" + f.host() + ")" : ""));
                }
                if (!s.incoming().isEmpty()) Chat.info("Requests: " + String.join(", ", s.incoming()));
                if (!s.outgoing().isEmpty()) Chat.info("Pending: " + String.join(", ", s.outgoing()));
                return 1;
            })));

        // /dm <friend> <message...>
        d.register(literal("dm").then(argument("name", StringArgumentType.word())
            .then(argument("message", StringArgumentType.greedyString()).executes(c -> {
                String to = StringArgumentType.getString(c, "name"), text = StringArgumentType.getString(c, "message");
                Social.sendMessage(to, text).whenComplete((v, e) -> {
                    if (e != null) Chat.error(Api.describe(e));
                    else Chat.print("§d[DM → " + to + "] §7" + text);
                });
                return 1;
            }))));

        // /host [offline]  -> open current singleplayer world to friends. 'offline' accepts non-Mojang-session accounts.
        d.register(literal("host")
            .executes(c -> { String err = Hosting.host(false); if (err != null) Chat.error(err); return 1; })
            .then(literal("offline").executes(c -> { String err = Hosting.host(true); if (err != null) Chat.error(err); return 1; })));
        d.register(literal("unhost").executes(c -> { Hosting.unhost(); Chat.info("Stopped advertising your world."); return 1; }));

        d.register(literal("joinf").then(argument("name", StringArgumentType.word()).executes(c -> {
            String err = Hosting.join(StringArgumentType.getString(c, "name"));
            if (err != null) Chat.error(err);
            return 1;
        })));

    }
}
