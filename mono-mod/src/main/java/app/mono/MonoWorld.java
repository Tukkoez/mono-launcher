package app.mono;

import com.google.gson.JsonObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.multiplayer.ConnectScreen;
import net.minecraft.client.network.ServerAddress;
import net.minecraft.client.network.ServerInfo;
import net.minecraft.server.integrated.IntegratedServer;
import net.minecraft.world.GameMode;

/**
 * First-party world hosting: opens the integrated server to LAN, connects a
 * WebSocket tunnel to Mono's relay and bridges the Minecraft TCP stream over
 * it. Joining does the same in reverse on a loopback port and connects the
 * client to it. No third-party tunnel mod is involved.
 */
public final class MonoWorld {
    private static final ExecutorService EXEC = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "mono-world");
        t.setDaemon(true);
        return t;
    });
    private static final HttpClient WS_HTTP = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .build();

    private final Object lock = new Object();
    private volatile String hostingCode;
    private volatile Socket hostSocket;
    private volatile WebSocket hostWebSocket;
    private volatile ServerSocket guestServer;
    private volatile Socket guestSocket;
    private volatile WebSocket guestWebSocket;
    private volatile String joiningHost;

    public boolean isHosting() {
        return hostingCode != null;
    }

    public String hostingCode() {
        return hostingCode;
    }

    public boolean isJoining() {
        return guestWebSocket != null || guestServer != null;
    }

    public CompletableFuture<String> host() {
        return CompletableFuture.supplyAsync(() -> {
            ensureLicensed();
            MinecraftClient client = MinecraftClient.getInstance();
            IntegratedServer server = client.getServer();
            if (server == null) {
                throw new IllegalStateException("Load a singleplayer world first, then host it for friends.");
            }
            synchronized (lock) {
                if (hostingCode != null) return hostingCode;
            }
            stop(false);
            server.openToLan(GameMode.SURVIVAL, false, 0);
            int port = server.getServerPort();
            if (port <= 0) {
                throw new IllegalStateException("Minecraft could not open this world to LAN.");
            }
            JsonObject room = join(MonoMod.api.worldHost(), "Mono could not create a world room.");
            String code = room.has("code") ? room.get("code").getAsString() : "";
            String wsUrl = room.has("ws") ? room.get("ws").getAsString() : "";
            if (code.isEmpty() || wsUrl.isEmpty()) {
                throw new IllegalStateException("Mono returned an incomplete world room.");
            }
            try {
                Socket tcp = new Socket();
                tcp.connect(new InetSocketAddress("127.0.0.1", port), 5000);
                tcp.setTcpNoDelay(true);
                WebSocket ws = connect(wsUrl, new BridgeListener("host"));
                hostingCode = code;
                hostSocket = tcp;
                hostWebSocket = ws;
                startTcpReader("mono-host-tcp", tcp, ws);
                MonoMod.api.setPresence(code).exceptionally(err -> null);
                MonoMod.LOGGER.info("Hosting Mono world {} on LAN port {}", code, port);
                return code;
            } catch (Exception e) {
                stop(true);
                throw new IllegalStateException("Could not open the Mono tunnel: " + e.getMessage(), e);
            }
        }, EXEC);
    }

    public CompletableFuture<String> join(String rawCode) {
        return CompletableFuture.supplyAsync(() -> {
            ensureLicensed();
            String code = normalizeCode(rawCode);
            if (code.isEmpty()) throw new IllegalStateException("Enter a Mono world code like ABCD-1234.");
            stopGuest();
            JsonObject response;
            try {
                JsonObject body = new JsonObject();
                body.addProperty("code", code);
                response = MonoMod.api.worldJoin(code).get(25, TimeUnit.SECONDS);
            } catch (Exception e) {
                throw new IllegalStateException(message(e, "Could not join that Mono world."), e);
            }
            String wsUrl = response.has("ws") ? response.get("ws").getAsString() : "";
            if (wsUrl.isEmpty()) throw new IllegalStateException("Mono returned no relay for that world.");
            String hostName = response.has("host") ? response.get("host").getAsString() : "friend";
            try {
                ServerSocket listener = new ServerSocket(0, 4, InetAddress.getLoopbackAddress());
                listener.setSoTimeout(90_000);
                guestServer = listener;
                WebSocket ws = connect(wsUrl, new BridgeListener("guest"));
                guestWebSocket = ws;
                joiningHost = hostName;
                int localPort = listener.getLocalPort();
                Thread acceptor = new Thread(() -> acceptGuest(listener, ws), "mono-guest-accept");
                acceptor.setDaemon(true);
                acceptor.start();
                MinecraftClient client = MinecraftClient.getInstance();
                client.execute(() -> {
                    if (client.world != null) {
                        client.disconnect();
                    }
                    ServerAddress address = new ServerAddress("127.0.0.1", localPort);
                    ServerInfo info = new ServerInfo("Mono · " + hostName, "127.0.0.1", ServerInfo.ServerType.OTHER);
                    ConnectScreen.connect(null, client, address, info, false, null);
                });
                MonoMod.LOGGER.info("Joining Mono world {} hosted by {}", code, hostName);
                return code;
            } catch (Exception e) {
                stopGuest();
                throw new IllegalStateException("Could not join the Mono tunnel: " + e.getMessage(), e);
            }
        }, EXEC);
    }

    public void stop(boolean clearPresence) {
        stopHost(clearPresence);
        stopGuest();
    }

    private void stopHost(boolean clearPresence) {
        String code = hostingCode;
        hostingCode = null;
        closeQuietly(hostWebSocket);
        closeQuietly(hostSocket);
        hostWebSocket = null;
        hostSocket = null;
        if (code != null) {
            if (clearPresence) MonoMod.api.setPresence(null).exceptionally(err -> null);
            MonoMod.api.worldStop().exceptionally(err -> null);
        }
    }

    private void stopGuest() {
        joiningHost = null;
        closeQuietly(guestWebSocket);
        closeQuietly(guestSocket);
        closeQuietly(guestServer);
        guestWebSocket = null;
        guestSocket = null;
        guestServer = null;
    }

    private void acceptGuest(ServerSocket listener, WebSocket ws) {
        try {
            Socket tcp = listener.accept();
            tcp.setTcpNoDelay(true);
            guestSocket = tcp;
            startTcpReader("mono-guest-tcp", tcp, ws);
        } catch (SocketTimeoutException e) {
            MonoMod.LOGGER.info("Mono join timed out waiting for Minecraft to connect.");
            stopGuest();
        } catch (IOException e) {
            if (!listener.isClosed()) MonoMod.LOGGER.warn("Mono join listener stopped: {}", e.getMessage());
            stopGuest();
        }
    }

    private void startTcpReader(String name, Socket tcp, WebSocket ws) {
        Thread reader = new Thread(() -> {
            byte[] buffer = new byte[16 * 1024];
            try (InputStream in = tcp.getInputStream()) {
                int read;
                while ((read = in.read(buffer)) >= 0) {
                    if (read == 0) continue;
                    byte[] chunk = new byte[read];
                    System.arraycopy(buffer, 0, chunk, 0, read);
                    ws.sendBinary(ByteBuffer.wrap(chunk), true).get(15, TimeUnit.SECONDS);
                }
            } catch (Exception e) {
                if (!tcp.isClosed()) MonoMod.LOGGER.debug("Mono TCP reader ended: {}", e.getMessage());
            } finally {
                closeQuietly(ws);
                closeQuietly(tcp);
            }
        }, name);
        reader.setDaemon(true);
        reader.start();
    }

    private WebSocket connect(String url, WebSocket.Listener listener) throws Exception {
        return WS_HTTP.newWebSocketBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .buildAsync(URI.create(url), listener)
            .get(20, TimeUnit.SECONDS);
    }

    private final class BridgeListener implements WebSocket.Listener {
        private final String role;
        private final ByteArrayOutputStream fragmented = new ByteArrayOutputStream();

        BridgeListener(String role) {
            this.role = role;
        }

        @Override
        public void onOpen(WebSocket webSocket) {
            webSocket.request(1);
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
            byte[] bytes = new byte[data.remaining()];
            data.get(bytes);
            synchronized (fragmented) {
                fragmented.write(bytes, 0, bytes.length);
                if (last) {
                    byte[] frame = fragmented.toByteArray();
                    fragmented.reset();
                    Socket target = "host".equals(role) ? hostSocket : guestSocket;
                    if (target != null && !target.isClosed()) {
                        try {
                            OutputStream out = target.getOutputStream();
                            out.write(frame);
                            out.flush();
                        } catch (IOException e) {
                            closeQuietly(webSocket);
                        }
                    }
                }
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            if ("host".equals(role)) {
                hostingCode = null;
                closeQuietly(hostSocket);
            } else {
                closeQuietly(guestSocket);
                closeQuietly(guestServer);
            }
            return WebSocket.Listener.super.onClose(webSocket, statusCode, reason);
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            MonoMod.LOGGER.info("Mono relay {} connection error: {}", role, error.getMessage());
            if ("host".equals(role)) {
                hostingCode = null;
                closeQuietly(hostSocket);
            } else {
                closeQuietly(guestSocket);
                closeQuietly(guestServer);
            }
        }
    }

    private static void ensureLicensed() {
        if (!MonoMod.licensed) {
            throw new IllegalStateException("Mono features require a signed-in Mono Account in Mono Launcher.");
        }
    }

    private static JsonObject join(CompletableFuture<JsonObject> future, String error) {
        try {
            return future.get(25, TimeUnit.SECONDS);
        } catch (Exception e) {
            throw new IllegalStateException(message(e, error), e);
        }
    }

    private static String message(Throwable e, String fallback) {
        Throwable cause = e;
        while (cause != null) {
            if (cause.getMessage() != null && !cause.getMessage().isBlank()) return cause.getMessage();
            cause = cause.getCause();
        }
        return fallback;
    }

    private static String normalizeCode(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().toUpperCase().replaceAll("[^A-Z0-9]", "");
        if (cleaned.length() == 8) return cleaned.substring(0, 4) + "-" + cleaned.substring(4);
        return raw.trim().toUpperCase();
    }

    private static void closeQuietly(AutoCloseable closeable) {
        if (closeable == null) return;
        try {
            closeable.close();
        } catch (Exception ignored) {
        }
    }

    private static void closeQuietly(WebSocket socket) {
        if (socket == null) return;
        try {
            socket.abort();
        } catch (Exception ignored) {
        }
    }
}
