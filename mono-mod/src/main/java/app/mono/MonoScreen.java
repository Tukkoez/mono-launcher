package app.mono;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

/**
 * In-game Mono friend list and text chat. All data comes from the hosted Mono
 * Account service using the launcher-injected session; opening this screen
 * requires a verified Mono session.
 */
public final class MonoScreen extends Screen {
    private final List<MonoApi.Friend> friends = new ArrayList<>();
    private final List<MonoApi.Message> messages = new ArrayList<>();
    private MonoApi.Friend selected;
    private TextFieldWidget input;
    private String draft = "";
    private long lastPoll;
    private long newestMessageAt;
    private boolean polling;
    private String status = "";
    private volatile boolean dirty;

    public MonoScreen() {
        super(Text.literal("Mono"));
    }

    @Override
    protected void init() {
        String keepDraft = input != null ? input.getText() : draft;
        if (!MonoMod.licensed) return;

        int leftX = 16;
        int leftW = Math.min(150, width / 4);
        int top = 42;
        int rightX = leftX + leftW + 12;
        int rightW = Math.max(120, width - rightX - 16);

        int y = top + 38;
        for (int i = 0; i < friends.size() && i < 8; i++) {
            MonoApi.Friend friend = friends.get(i);
            String label = (friend.online() ? "● " : "○ ") + trim(friend.username(), 13);
            ButtonWidget button = ButtonWidget.builder(Text.literal(label), b -> select(friend))
                .dimensions(leftX, y, leftW, 20).build();
            addDrawableChild(button);
            y += 23;
        }

        addDrawableChild(ButtonWidget.builder(Text.literal("Refresh"), b -> poll(true))
            .dimensions(leftX, height - 42, 70, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Host"), b -> hostWorld())
            .dimensions(leftX + 74, height - 42, 60, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Stop"), b -> stopWorld())
            .dimensions(leftX, height - 20, 70, 18).build());

        input = new TextFieldWidget(textRenderer, rightX, height - 42, rightW - 74, 20, Text.literal("Message"));
        input.setMaxLength(1000);
        input.setText(keepDraft);
        input.setChangedListener(value -> draft = value);
        addDrawableChild(input);
        addDrawableChild(ButtonWidget.builder(Text.literal("Send"), b -> send())
            .dimensions(rightX + rightW - 70, height - 42, 70, 20).build());
        if (selected != null) input.setFocused(true);
        dirty = false;
    }

    @Override
    public void tick() {
        if (!MonoMod.licensed) return;
        long now = System.currentTimeMillis();
        if (now - lastPoll >= 3000 && !polling) {
            poll(false);
        }
    }

    private void poll(boolean manual) {
        if (polling) return;
        polling = true;
        if (manual) status = "Refreshing…";
        MonoMod.api.friends().thenAccept(list -> {
            MonoApi.Friend match = null;
            if (selected != null) {
                for (MonoApi.Friend f : list) {
                    if (f.id().equals(selected.id())) match = f;
                }
            }
            if (match == null && !list.isEmpty()) match = list.get(0);
            MonoApi.Friend nextSelected = match;
            client.execute(() -> {
                boolean changed = friends.size() != list.size();
                if (!changed) {
                    for (int i = 0; i < list.size(); i++) {
                        if (!friends.get(i).id().equals(list.get(i).id()) || friends.get(i).online() != list.get(i).online()) {
                            changed = true;
                            break;
                        }
                    }
                }
                friends.clear();
                friends.addAll(list);
                MonoSkins.setFriends(list);
                selected = nextSelected;
                status = "";
                if (changed) clearAndInit();
                if (selected != null) {
                    pollMessages();
                } else {
                    polling = false;
                }
            });
        }).exceptionally(error -> {
            client.execute(() -> {
                status = MonoMod.rootMessage(error);
                polling = false;
            });
            return null;
        });
        lastPoll = System.currentTimeMillis();
    }

    private void pollMessages() {
        MonoApi.Friend target = selected;
        if (target == null) {
            polling = false;
            return;
        }
        MonoMod.api.messages(target.id(), newestMessageAt).thenAccept(list -> {
            client.execute(() -> {
                if (!list.isEmpty()) {
                    messages.addAll(list);
                    while (messages.size() > 200) messages.remove(0);
                    newestMessageAt = Math.max(newestMessageAt, list.get(list.size() - 1).createdAt());
                    MonoMod.api.markRead(target.id()).exceptionally(e -> null);
                }
                status = target.hosting() && target.world() != null ? "Hosting: " + target.world() : "";
                polling = false;
            });
        }).exceptionally(error -> {
            client.execute(() -> {
                status = MonoMod.rootMessage(error);
                polling = false;
            });
            return null;
        });
    }

    private void select(MonoApi.Friend friend) {
        if (selected != null && selected.id().equals(friend.id())) return;
        selected = friend;
        messages.clear();
        newestMessageAt = 0;
        poll(true);
        pollMessages();
    }

    private void send() {
        if (!MonoMod.licensed || input == null) return;
        MonoApi.Friend target = selected;
        String text = input.getText().trim();
        if (target == null) {
            status = "Select a friend first.";
            return;
        }
        if (text.isEmpty()) return;
        input.setText("");
        draft = "";
        MonoMod.api.sendText(target.id(), text).thenAccept(message -> {
            client.execute(() -> {
                messages.add(message);
                newestMessageAt = Math.max(newestMessageAt, message.createdAt());
            });
        }).exceptionally(error -> {
            client.execute(() -> status = MonoMod.rootMessage(error));
            return null;
        });
    }

    private void hostWorld() {
        status = "Opening world to LAN…";
        MonoMod.world.host().thenAccept(code -> client.execute(() -> status = "Hosting world " + code))
            .exceptionally(error -> {
                client.execute(() -> status = MonoMod.rootMessage(error));
                return null;
            });
    }

    private void stopWorld() {
        MonoMod.world.stop(true);
        status = "Stopped hosting.";
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        renderBackground(context, mouseX, mouseY, delta);
        context.drawCenteredTextWithShadow(textRenderer, Text.literal("MONO · Friends"), width / 2, 14, 0xFFFFFF);
        if (!MonoMod.licensed) {
            context.drawCenteredTextWithShadow(textRenderer, Text.literal(MonoMod.licenseError), width / 2, height / 2 - 10, 0xFF7A7A);
            context.drawCenteredTextWithShadow(textRenderer, Text.literal("Launch Minecraft through Mono Launcher and sign in to your Mono Account."), width / 2, height / 2 + 8, 0xAAAAAA);
            super.render(context, mouseX, mouseY, delta);
            return;
        }

        int leftX = 16;
        int leftW = Math.min(150, width / 4);
        int rightX = leftX + leftW + 12;
        int rightW = Math.max(120, width - rightX - 16);
        int top = 42;
        context.fill(leftX - 4, top - 4, leftX + leftW + 4, height - 46, 0x99000000);
        context.fill(rightX - 4, top - 4, rightX + rightW + 4, height - 46, 0x99000000);

        context.drawTextWithShadow(textRenderer, Text.literal("Friends (" + friends.size() + ")"), leftX, top, 0xFFFFFF);
        if (friends.isEmpty()) {
            context.drawTextWithShadow(textRenderer, Text.literal("No friends yet."), leftX, top + 42, 0xAAAAAA);
            context.drawTextWithShadow(textRenderer, Text.literal("Add them in Mono Launcher."), leftX, top + 54, 0x888888);
        }

        if (selected != null) {
            context.drawTextWithShadow(textRenderer, Text.literal("Chat with " + selected.username()), rightX, top, 0xFFFFFF);
            int lineY = top + 20;
            int maxLines = 12;
            int start = Math.max(0, messages.size() - maxLines);
            for (int i = start; i < messages.size(); i++) {
                MonoApi.Message m = messages.get(i);
                boolean mine = !m.from().equals(selected.id());
                String prefix = mine ? "You: " : selected.username() + ": ";
                String body = "voice".equals(m.kind()) ? "[voice message]" : m.body().replace('\n', ' ');
                String line = prefix + body;
                line = trim(line, Math.max(18, (rightW - 8) / 6));
                context.drawTextWithShadow(textRenderer, Text.literal(line), rightX, lineY, mine ? 0xA8FFA8 : 0xFFFFFF);
                lineY += 12;
            }
            if (messages.isEmpty()) {
                context.drawTextWithShadow(textRenderer, Text.literal("No messages yet — say hi!"), rightX, top + 24, 0x888888);
            }
        } else {
            context.drawTextWithShadow(textRenderer, Text.literal("Select a friend to chat."), rightX, top, 0xAAAAAA);
        }

        if (status != null && !status.isBlank()) {
            context.drawTextWithShadow(textRenderer, Text.literal(trim(status, Math.max(20, (width - 40) / 6))), leftX, height - 62, 0xFFFF88);
        }
        if (MonoMod.world.isHosting() && MonoMod.world.hostingCode() != null) {
            String code = "World code: " + MonoMod.world.hostingCode();
            context.drawTextWithShadow(textRenderer, Text.literal(code), rightX, top + 150, 0x88FF88);
        }
        context.drawTextWithShadow(textRenderer, Text.literal("/mono host · /mono join CODE · Esc to close"), 16, 26, 0x777777);

        super.render(context, mouseX, mouseY, delta);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
            close();
            return true;
        }
        if ((keyCode == GLFW.GLFW_KEY_ENTER || keyCode == GLFW.GLFW_KEY_KP_ENTER) && input != null && input.isFocused()) {
            send();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    private static String trim(String value, int max) {
        if (value == null) return "";
        return value.length() <= max ? value : value.substring(0, Math.max(0, max - 1)) + "…";
    }
}
