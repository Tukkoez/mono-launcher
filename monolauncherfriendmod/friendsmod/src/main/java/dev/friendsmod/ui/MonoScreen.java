package dev.friendsmod.ui;

import dev.friendsmod.Api;
import dev.friendsmod.Hosting;
import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import dev.friendsmod.Store;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.util.tinyfd.TinyFileDialogs;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/** Mono in-game menu: home, friends, skin & cape, appearance and performance. */
public final class MonoScreen extends MonoBaseScreen {
    private static final String[] TAB_TITLES = {"Home", "Friends", "Skin", "Appearance", "Boost"};
    private static final String[] TAB_SUBTITLES = {"your Mono space", "friends & messages", "skin & cape", "colours & layout", "performance preset"};
    private static final String[] TAB_ICONS = {"home", "users", "skin", "sliders", "bolt"};

    private final UiInput friendInput = new UiInput(UiInput.NAME, "Add friend by Mono username", 24);
    private final UiInput dmInput = new UiInput(UiInput.TEXT, "Write a direct message...", 240);
    private final UiInput skinPathInput = new UiInput(UiInput.TEXT, "Paste skin .png path...", 512);
    private final UiInput capePathInput = new UiInput(UiInput.TEXT, "Paste cape .png path...", 512);

    private int tab = 0;
    private String selectedFriend;
    private int scroll = 0;
    private int maxScroll = 0;
    private int homeScroll = 0;
    private int homeMaxScroll = 0;
    private boolean homeAddOpen = false;
    private boolean avatarBack = false;
    private boolean skinDialogOpening = false;

    private boolean draggingDim = false;
    private int dimSliderX = 0, dimSliderY = 0, dimSliderW = 0;
    private int appearanceScroll = 0;
    private int appearanceMaxScroll = 0;
    private int appearanceViewTop = 0;
    private int appearanceViewBottom = 0;

    private String removeConfirmName;
    private long removeConfirmUntil = 0;
    private long logoutConfirmUntil = 0;

    // In-game look (skin & cape) editor state (rendered on the Skin tab).
    private int lookMode = 0; // 0 = skin, 1 = cape
    private boolean skinSaving = false;
    private boolean skinRemoving = false;
    private boolean skinDialogOpen = false;
    private byte[] skinPendingBytes;
    private String skinPendingModel = "classic";
    private String skinPendingName;
    private Identifier skinPendingTexture;
    private long skinRemoveConfirmUntil = 0;
    private String skinMessage = "";
    private boolean skinMessageError = false;

    // Cape editor state.
    private boolean capeSaving = false;
    private boolean capeRemoving = false;
    private boolean capeDialogOpen = false;
    private byte[] capePendingBytes;
    private String capePendingName;
    private Identifier capePendingTexture;
    private long capeRemoveConfirmUntil = 0;
    private String capeMessage = "";
    private boolean capeMessageError = false;

    public MonoScreen() {
        this(null);
    }

    public MonoScreen(net.minecraft.client.gui.screen.Screen parent) {
        super(parent, Text.literal("Mono"));
        friendInput.onSubmit = this::submitAddFriend;
        dmInput.onSubmit = this::submitDm;
        skinPathInput.onSubmit = this::submitSkinPath;
        capePathInput.onSubmit = this::submitCapePath;
    }

    @Override
    protected void init() {
        syncInputs();
        if (Social.loggedIn()) Social.refreshNow();
    }

    private void syncInputs() {
        inputs.clear();
        if (tab == 0) {
            if (homeAddOpen) inputs.add(friendInput);
        } else if (tab == 1) {
            inputs.add(friendInput);
            if (selectedFriend != null) inputs.add(dmInput);
        } else if (tab == 2) {
            inputs.add(lookMode == 1 ? capePathInput : skinPathInput);
        }
        if (activeInput != null && !inputs.contains(activeInput)) {
            activeInput.blur();
            activeInput = null;
        }
    }

    private void setTab(int idx) {
        boolean leavingLook = tab == 2 && idx != 2;
        tab = idx;
        if (idx == 2 || leavingLook) resetLookEditor();
        scroll = 0;
        homeScroll = 0;
        removeConfirmName = null;
        removeConfirmUntil = 0;
        activeInput = null;
        for (UiInput in : inputs) in.blur();
        syncInputs();
    }

    // ------------------------------------------------------------------ skin editor

    private void setSkinMessage(String message, boolean error) {
        skinMessage = message == null ? "" : message;
        skinMessageError = error;
    }

    private void resetLookEditor() {
        lookMode = 0;
        skinSaving = false;
        skinRemoving = false;
        skinDialogOpening = false;
        skinPendingBytes = null;
        skinPendingName = null;
        skinPendingTexture = null;
        skinPendingModel = SkinManager.localModel();
        skinRemoveConfirmUntil = 0;
        resetCapeEditor();
        avatarBack = false;
        skinPathInput.clear();
        setSkinMessage("", false);
    }

    private void openSkinEditor() {
        resetLookEditor();
        setTab(2);
    }

    private void closeSkinEditor() {
        if (tab == 2) setTab(0);
    }

    private void resetCapeEditor() {
        capeSaving = false;
        capeRemoving = false;
        capeDialogOpen = false;
        capePendingBytes = null;
        capePendingName = null;
        capePendingTexture = null;
        capeRemoveConfirmUntil = 0;
        capePathInput.clear();
        setCapeMessage("", false);
    }

    private void setLookMode(int mode) {
        int next = mode == 1 ? 1 : 0;
        if (next == lookMode) return;
        lookMode = next;
        skinRemoveConfirmUntil = 0;
        capeRemoveConfirmUntil = 0;
        avatarBack = next == 1;
        blurInputs();
        syncInputs();
    }

    private void setSkinModel(String model) {
        String next = SkinManager.normalizeModel(model);
        if (next.equals(skinPendingModel)) return;
        skinPendingModel = next;
        skinRemoveConfirmUntil = 0;
        boolean changed = !next.equals(SkinManager.localModel());
        if (skinPendingBytes != null || changed) {
            setSkinMessage("Model set to " + (next.equals("slim") ? "Slim" : "Classic") + " arms. Save look to apply.", false);
        } else {
            setSkinMessage("", false);
        }
    }

    private void submitSkinPath() {
        String raw = skinPathInput.text.trim();
        if (raw.isEmpty()) {
            setSkinMessage("Paste the path to a 64x64 PNG skin.", true);
            return;
        }
        raw = raw.replace("\"", "");
        try {
            applySkinPath(Path.of(raw));
        } catch (InvalidPathException e) {
            setSkinMessage("That path isn't valid.", true);
        }
    }

    private void pickSkinFile() {
        if (skinSaving || skinRemoving || skinDialogOpening) return;
        skinDialogOpening = true;
        setSkinMessage("Opening file picker...", false);
        Thread t = new Thread(() -> {
            String chosen = null;
            try {
                chosen = TinyFileDialogs.tinyfd_openFileDialog(
                        "Mono - choose a 64x64 skin PNG", "", null, null, false);
            } catch (Throwable ignored) { }
            final String picked = chosen;
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                skinDialogOpening = false;
                if (tab != 2) return;
                if (picked == null || picked.isBlank()) {
                    setSkinMessage("No file chosen. Drop a PNG here or use the path box.", false);
                    return;
                }
                applySkinPath(Path.of(picked));
            });
        }, "friendsmod-skin-picker");
        t.setDaemon(true);
        t.start();
    }

    private void applySkinPath(Path path) {
        try {
            byte[] bytes = SkinManager.readSkinFile(path);
            Identifier preview = SkinManager.previewTexture(bytes, skinPendingModel);
            if (preview == null) throw new IllegalArgumentException("Could not open that skin image.");
            skinPendingBytes = bytes;
            skinPendingName = path.getFileName() != null ? path.getFileName().toString() : path.toString();
            skinPendingTexture = preview;
            skinRemoveConfirmUntil = 0;
            String size = humanSize(bytes.length);
            setSkinMessage("Previewing " + skinPendingName + " (" + size + "). Save look to apply.", false);
        } catch (IllegalArgumentException e) {
            String message = e.getMessage() != null ? e.getMessage() : "That file isn't a valid skin.";
            setSkinMessage(message, true);
            UiState.notice(message, true);
        }
    }

    @Override
    protected void handleFilesDropped(List<Path> paths) {
        if (tab != 2 || paths == null || paths.isEmpty()) return;
        Path firstPng = null;
        for (Path p : paths) {
            if (p == null) continue;
            String n = p.getFileName() != null ? p.getFileName().toString().toLowerCase(Locale.ROOT) : "";
            if (n.endsWith(".png")) {
                firstPng = p;
                break;
            }
        }
        if (lookMode == 1) applyCapePath(firstPng != null ? firstPng : paths.get(0));
        else applySkinPath(firstPng != null ? firstPng : paths.get(0));
    }

    private static String humanSize(int bytes) {
        if (bytes >= 1024 * 1024) return String.format(Locale.ROOT, "%.1f MB", bytes / (1024f * 1024f));
        if (bytes >= 1024) return String.format(Locale.ROOT, "%.0f KB", bytes / 1024f);
        return bytes + " B";
    }

    private void saveSkin() {
        if (skinSaving || skinRemoving) return;
        String model = SkinManager.normalizeModel(skinPendingModel);
        byte[] bytes = skinPendingBytes;
        if (bytes == null && SkinManager.hasLocalCustom() && !model.equals(SkinManager.localModel())) {
            bytes = SkinManager.localBytes();
        }
        if (bytes == null) {
            setSkinMessage("Choose a 64x64 PNG skin first.", true);
            return;
        }
        final byte[] payload = bytes;
        if (!Social.loggedIn()) {
            applySkinLocally(payload, model, "Skin saved on this PC. Sign in with Google to sync it.");
            return;
        }
        skinSaving = true;
        skinRemoveConfirmUntil = 0;
        setSkinMessage("Saving skin to your Mono Account...", false);
        UiState.notice("Saving skin...", false);
        SkinManager.uploadSkin(payload, model).whenComplete((result, err) -> {
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                skinSaving = false;
                if (err != null) {
                    String message = Api.describe(err);
                    setSkinMessage(message, true);
                    UiState.notice(message, true);
                    return;
                }
                String canonical = model;
                if (result != null && result.has("skinModel")) {
                    try {
                        canonical = SkinManager.normalizeModel(result.get("skinModel").getAsString());
                    } catch (Throwable ignored) { }
                }
                applySkinLocally(payload, canonical, "Skin updated! It's now your Mono avatar.");
            });
        });
    }

    private void applySkinLocally(byte[] bytes, String model, String notice) {
        if (!SkinManager.applyLocalSkin(bytes, model)) {
            setSkinMessage("Could not apply that skin image.", true);
            UiState.notice("Could not apply that skin image.", true);
            return;
        }
        finishSkinEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
    }

    private void finishSkinEdit() {
        skinSaving = false;
        skinRemoving = false;
        skinDialogOpening = false;
        skinPendingBytes = null;
        skinPendingName = null;
        skinPendingTexture = null;
        skinRemoveConfirmUntil = 0;
        skinPendingModel = SkinManager.localModel();
        skinPathInput.clear();
        setSkinMessage("", false);
        syncInputs();
    }

    private void removeSkin() {
        if (skinSaving || skinRemoving) return;
        boolean hasApplied = SkinManager.hasLocalCustom();
        if (!hasApplied && skinPendingBytes != null) {
            skinPendingBytes = null;
            skinPendingName = null;
            skinPendingTexture = null;
            skinRemoveConfirmUntil = 0;
            setSkinMessage("Preview cleared.", false);
            return;
        }
        long now = System.currentTimeMillis();
        if (now >= skinRemoveConfirmUntil) {
            skinRemoveConfirmUntil = now + 3500;
            setSkinMessage("Click Remove again to return to the default skin.", false);
            return;
        }
        skinRemoveConfirmUntil = 0;
        if (!Social.loggedIn()) {
            finishSkinRemoval("Custom skin removed on this PC.");
            return;
        }
        skinRemoving = true;
        setSkinMessage("Removing custom skin...", false);
        UiState.notice("Removing skin...", false);
        SkinManager.removeSkin().whenComplete((result, err) -> {
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                skinRemoving = false;
                if (err != null) {
                    String message = Api.describe(err);
                    setSkinMessage(message, true);
                    UiState.notice(message, true);
                    return;
                }
                finishSkinRemoval("Custom skin removed. Default avatar restored.");
            });
        });
    }

    private void finishSkinRemoval(String notice) {
        SkinManager.clearLocalSkin();
        finishSkinEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
    }

    // ------------------------------------------------------------------ cape editor

    private void setCapeMessage(String message, boolean error) {
        capeMessage = message == null ? "" : message;
        capeMessageError = error;
    }

    private void submitCapePath() {
        String raw = capePathInput.text.trim();
        if (raw.isEmpty()) {
            setCapeMessage("Paste the path to a 64x32 PNG cape.", true);
            return;
        }
        raw = raw.replace("\"", "");
        try {
            applyCapePath(Path.of(raw));
        } catch (InvalidPathException e) {
            setCapeMessage("That path isn't valid.", true);
        }
    }

    private void pickCapeFile() {
        if (capeSaving || capeRemoving || capeDialogOpen) return;
        capeDialogOpen = true;
        setCapeMessage("Opening file picker...", false);
        Thread t = new Thread(() -> {
            String chosen = null;
            try {
                chosen = TinyFileDialogs.tinyfd_openFileDialog(
                        "Mono - choose a 64x32 cape PNG", "", null, null, false);
            } catch (Throwable ignored) { }
            final String picked = chosen;
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                capeDialogOpen = false;
                if (tab != 2 || lookMode != 1) return;
                if (picked == null || picked.isBlank()) {
                    setCapeMessage("No file chosen. Drop a PNG here or use the path box.", false);
                    return;
                }
                applyCapePath(Path.of(picked));
            });
        }, "friendsmod-cape-picker");
        t.setDaemon(true);
        t.start();
    }

    private void applyCapePath(Path path) {
        try {
            byte[] bytes = SkinManager.readCapeFile(path);
            Identifier preview = SkinManager.previewCapeTexture(bytes);
            if (preview == null) throw new IllegalArgumentException("Could not open that cape image.");
            capePendingBytes = bytes;
            capePendingName = path.getFileName() != null ? path.getFileName().toString() : path.toString();
            capePendingTexture = preview;
            capeRemoveConfirmUntil = 0;
            avatarBack = true;
            String size = humanSize(bytes.length);
            setCapeMessage("Previewing " + capePendingName + " (" + size + "). Save cape to apply.", false);
        } catch (IllegalArgumentException e) {
            String message = e.getMessage() != null ? e.getMessage() : "That file isn't a valid cape.";
            setCapeMessage(message, true);
            UiState.notice(message, true);
        }
    }

    private void saveCape() {
        if (capeSaving || capeRemoving) return;
        byte[] bytes = capePendingBytes;
        if (bytes == null) {
            setCapeMessage("Choose a 64x32 PNG cape first.", true);
            return;
        }
        final byte[] payload = bytes;
        if (!Social.loggedIn()) {
            applyCapeLocally(payload, "Cape saved on this PC. Sign in with Google to sync it.");
            return;
        }
        capeSaving = true;
        capeRemoveConfirmUntil = 0;
        setCapeMessage("Saving cape to your Mono Account...", false);
        UiState.notice("Saving cape...", false);
        SkinManager.uploadCape(payload).whenComplete((result, err) -> {
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                capeSaving = false;
                if (err != null) {
                    String message = Api.describe(err);
                    setCapeMessage(message, true);
                    UiState.notice(message, true);
                    return;
                }
                applyCapeLocally(payload, "Cape updated! It's now on your Mono avatar.");
            });
        });
    }

    private void applyCapeLocally(byte[] bytes, String notice) {
        if (!SkinManager.applyLocalCape(bytes)) {
            setCapeMessage("Could not apply that cape image.", true);
            UiState.notice("Could not apply that cape image.", true);
            return;
        }
        finishCapeEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
    }

    private void finishCapeEdit() {
        capeSaving = false;
        capeRemoving = false;
        capeDialogOpen = false;
        capePendingBytes = null;
        capePendingName = null;
        capePendingTexture = null;
        capeRemoveConfirmUntil = 0;
        capePathInput.clear();
        setCapeMessage("", false);
        syncInputs();
    }

    private void removeCape() {
        if (capeSaving || capeRemoving) return;
        boolean hasApplied = SkinManager.hasLocalCustomCape();
        if (!hasApplied && capePendingBytes != null) {
            capePendingBytes = null;
            capePendingName = null;
            capePendingTexture = null;
            capeRemoveConfirmUntil = 0;
            setCapeMessage("Preview cleared.", false);
            return;
        }
        long now = System.currentTimeMillis();
        if (now >= capeRemoveConfirmUntil) {
            capeRemoveConfirmUntil = now + 3500;
            setCapeMessage("Click Remove again to take off your cape.", false);
            return;
        }
        capeRemoveConfirmUntil = 0;
        if (!Social.loggedIn()) {
            finishCapeRemoval("Custom cape removed on this PC.");
            return;
        }
        capeRemoving = true;
        setCapeMessage("Removing custom cape...", false);
        UiState.notice("Removing cape...", false);
        SkinManager.removeCape().whenComplete((result, err) -> {
            MinecraftClient client = MinecraftClient.getInstance();
            if (client == null) return;
            client.execute(() -> {
                capeRemoving = false;
                if (err != null) {
                    String message = Api.describe(err);
                    setCapeMessage(message, true);
                    UiState.notice(message, true);
                    return;
                }
                finishCapeRemoval("Custom cape removed.");
            });
        });
    }

    private void finishCapeRemoval(String notice) {
        SkinManager.clearLocalCape();
        finishCapeEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
    }

    // ------------------------------------------------------------------ actions

    private boolean requireLogin() {
        if (Social.loggedIn()) return true;
        UiState.notice("Sign in with Google in Mono Launcher, then relaunch to use friends.", true);
        return false;
    }

    private void submitAddFriend() {
        if (!requireLogin()) return;
        String name = friendInput.text.trim();
        if (name.isEmpty()) {
            UiState.notice("Type a Mono username first.", true);
            return;
        }
        UiState.notice("Sending friend request...", false);
        Social.addFriend(name).whenComplete((status, err) -> {
            if (err != null) {
                UiState.notice(Api.describe(err), true);
            } else {
                boolean nowFriends = "friends".equals(status);
                MinecraftClient.getInstance().execute(() -> {
                    if (MinecraftClient.getInstance().currentScreen == this) friendInput.clear();
                    UiState.notice(nowFriends ? "You're now friends with " + name + "." : "Friend request sent to " + name + ".", false);
                });
                Social.refreshNow();
            }
        });
    }

    private void acceptFriend(String name) {
        if (!requireLogin()) return;
        UiState.notice("Accepting " + name + "...", false);
        Social.acceptFriend(name).whenComplete((v, err) -> {
            UiState.notice(err == null ? "You're now friends with " + name + "." : Api.describe(err), err != null);
            if (err == null) Social.refreshNow();
        });
    }

    private void removeFriend(String name) {
        removeFriend(name, "Removed " + name + ".");
    }

    private void removeFriend(String name, String successMessage) {
        if (!requireLogin()) return;
        UiState.notice("Removing " + name + "...", false);
        Social.removeFriend(name).whenComplete((v, err) -> {
            if (err != null) {
                UiState.notice(Api.describe(err), true);
            } else {
                MinecraftClient.getInstance().execute(() -> {
                    if (name.equals(selectedFriend)) {
                        selectedFriend = null;
                        dmInput.clear();
                        syncInputs();
                    }
                    UiState.notice(successMessage, false);
                });
                Social.refreshNow();
            }
        });
    }

    private void openDm(String name) {
        if (tab == 2) resetLookEditor();
        tab = 1;
        selectedFriend = name;
        scroll = 0;
        dmInput.clear();
        blurInputs();
        syncInputs();
    }

    private void submitDm() {
        if (!requireLogin()) return;
        String to = selectedFriend;
        if (to == null) return;
        String text = dmInput.text.trim();
        if (text.isEmpty()) return;
        Social.sendMessage(to, text).whenComplete((v, err) -> {
            if (err != null) {
                UiState.notice(Api.describe(err), true);
            } else {
                MinecraftClient.getInstance().execute(() -> {
                    if (MinecraftClient.getInstance().currentScreen == this) dmInput.clear();
                    UiState.notice("Message sent to " + to + ".", false);
                });
                Social.refreshNow();
            }
        });
    }

    private void host(boolean offline) {
        if (!requireLogin()) return;
        String err = Hosting.host(offline);
        if (err != null) UiState.notice(err, true);
        else UiState.notice("Opening your world to friends...", false);
    }

    private void unhost() {
        Hosting.unhost();
        UiState.notice("Stopped hosting your world.", false);
    }

    private void join(String name) {
        String err = Hosting.join(name);
        if (err != null) UiState.notice(err, true);
        else UiState.notice("Joining " + name + "'s world...", false);
    }

    private void applyBoost(boolean apply) {
        String err = apply ? BoostBridge.apply() : BoostBridge.restore();
        if (err == null) UiState.notice(apply ? "Mono Boost applied. Use Restore to undo." : "Settings restored.", false);
        else UiState.notice(err, !err.equals("Nothing to restore."));
    }

    private void logout() {
        long now = System.currentTimeMillis();
        if (now >= logoutConfirmUntil) {
            logoutConfirmUntil = now + 3500;
            UiState.notice("Click log out again to confirm.", false);
            return;
        }
        logoutConfirmUntil = 0;
        Social.logout().whenComplete((v, e) -> MinecraftClient.getInstance().execute(() -> {
            selectedFriend = null;
            scroll = 0;
            dmInput.clear();
            friendInput.clear();
            syncInputs();
            UiState.notice("Signed out. Sign in with Google in Mono Launcher to reconnect.", false);
        }));
    }

    private boolean confirmRemove(String name, long now) {
        if (name.equals(removeConfirmName) && now < removeConfirmUntil) {
            removeConfirmName = null;
            removeConfirmUntil = 0;
            return true;
        }
        removeConfirmName = name;
        removeConfirmUntil = now + 3500;
        UiState.notice("Click remove again to remove " + name + ".", false);
        return false;
    }

    private List<Social.Friend> sortedFriends() {
        List<Social.Friend> list = new ArrayList<>(Social.friends().friends());
        list.sort(Comparator.comparing((Social.Friend f) -> !f.online())
                .thenComparing(f -> f.name() == null ? "" : f.name().toLowerCase(Locale.ROOT)));
        return list;
    }

    // ------------------------------------------------------------------ input

    private void applyDimFromMouse(double mouseX) {
        if (dimSliderW <= 0) return;
        float p = (float) ((mouseX - dimSliderX) / (double) dimSliderW);
        p = Math.max(0f, Math.min(1f, p));
        int value = Math.round(30 + p * 60);
        UiConfig.setDimValue(value);
    }

    @Override
    protected boolean handleSpecialClick(double mx, double my, int button) {
        if (tab == 3 && dimSliderW > 0 && insideHitClip(mx, my)
                && hovered(mx, my, dimSliderX, dimSliderY, dimSliderW, 18)) {
            draggingDim = true;
            applyDimFromMouse(mx);
            return true;
        }
        return false;
    }

    @Override
    protected boolean handleSpecialDrag(double mx, double my, int button, double dx, double dy) {
        if (draggingDim) {
            if (tab == 3 && my >= appearanceViewTop && my <= appearanceViewBottom) {
                applyDimFromMouse(mx);
            }
            return true;
        }
        return false;
    }

    @Override
    protected void handleSpecialRelease() {
        if (draggingDim) {
            draggingDim = false;
            Store.save();
        }
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double horizontal, double vertical) {
        if (tab == 0) {
            if (homeMaxScroll > 0) {
                homeScroll = Math.max(0, Math.min(homeMaxScroll, homeScroll - (int) Math.round(vertical * 18)));
            }
            return true;
        }
        if (tab == 1) {
            scroll = Math.max(0, Math.min(maxScroll, scroll - (int) Math.round(vertical * 14)));
            return true;
        }
        if (tab == 2) {
            return true;
        }
        if (tab == 3) {
            appearanceScroll = Math.max(0, Math.min(appearanceMaxScroll,
                    appearanceScroll - (int) Math.round(vertical * 16)));
            return true;
        }
        return super.mouseScrolled(mx, my, horizontal, vertical);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (activeInput == null && tab == 2 && keyCode == GLFW.GLFW_KEY_ESCAPE) {
            setTab(0);
            return true;
        }
        if (activeInput == null && tab >= 0 && tab < TAB_TITLES.length) {
            if (keyCode == GLFW.GLFW_KEY_LEFT || keyCode == GLFW.GLFW_KEY_RIGHT) {
                int delta = keyCode == GLFW.GLFW_KEY_RIGHT ? 1 : -1;
                setTab((tab + delta + TAB_TITLES.length) % TAB_TITLES.length);
                return true;
            }
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public void removed() {
        super.removed();
        draggingDim = false;
        Store.save();
    }

    // ------------------------------------------------------------------ render

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        syncInputs();
        beginFrame();
        for (UiInput in : inputs) in.setBounds(0, 0, 0, 0);
        renderDim(ctx, delta, 0);

        int pw = Math.min(width - 16, 720);
        int ph = Math.min(height - 14, 470);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;
        renderWindow(ctx, px, py, pw, ph);

        int sidebarW = pw < 470 ? 98 : (pw < 600 ? 112 : 128);
        renderSidebar(ctx, mouseX, mouseY, px + 6, py + 6, sidebarW, ph - 12);

        int mx = px + 6 + sidebarW + 8;
        int right = px + pw - 10;
        int mw = right - mx;
        int my = py + 11;

        String title = TAB_TITLES[tab];
        float titleScale = 1.35f;
        UiDraw.textScaled(ctx, textRenderer, title, mx, my, titleScale, UiTheme.TEXT);
        int titleW = UiDraw.textWidth(textRenderer, title, titleScale);
        int subX = mx + titleW + 8;
        int subAvail = right - 30 - subX;
        if (subAvail > 24) {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, TAB_SUBTITLES[tab], subAvail), subX, my + 4, UiTheme.MUTED, false);
        }
        renderClosePill(ctx, mouseX, mouseY, right, my);

        int cy = my + 28;
        int footerY = py + ph - 16;
        int contentBottom = footerY - 4;
        int contentH = contentBottom - cy;
        renderFooter(ctx, mx, footerY, mw);

        switch (tab) {
            case 0 -> renderHome(ctx, mouseX, mouseY, mx, cy, mw, contentH, contentBottom);
            case 1 -> renderFriends(ctx, mouseX, mouseY, mx, cy, mw, contentH, contentBottom);
            case 2 -> renderSkinEditor(ctx, mouseX, mouseY, mx, cy, mw, contentH, contentBottom);
            case 3 -> renderAppearance(ctx, mouseX, mouseY, mx, cy, mw, contentBottom);
            default -> renderBoost(ctx, mouseX, mouseY, mx, cy, mw, contentH, contentBottom);
        }
    }

    private void renderSidebar(DrawContext ctx, int mouseX, int mouseY, int sx, int sy, int sw, int sh) {
        UiDraw.sidebar(ctx, sx, sy, sw, sh, 10);

        int bx = sx + 8;
        int by = sy + 9;
        UiDraw.panel(ctx, bx, by, 17, 17, UiTheme.accent(), 0, 5);
        UiDraw.textCentered(ctx, textRenderer, "M", bx + 9, by + 5, UiTheme.onAccent(), false);
        int textX = bx + 23;
        ctx.drawText(textRenderer, "MONO", textX, by + 0, UiTheme.TEXT, false);
        ctx.drawText(textRenderer, "IN-GAME", textX, by + 10, UiTheme.MUTED, false);

        int navY = sy + 38;
        int itemH = sh < 230 ? 22 : 26;
        for (int i = 0; i < TAB_TITLES.length; i++) {
            int ix = sx + 6;
            int iw = sw - 12;
            int iy = navY + i * (itemH + 2);
            boolean active = tab == i;
            boolean hov = hovered(mouseX, mouseY, ix, iy, iw, itemH);
            if (active) {
                UiDraw.panel(ctx, ix, iy, iw, itemH, UiTheme.accentSoft(), UiTheme.accentBorder(), 8);
                UiDraw.roundRect(ctx, ix + 4, iy + 5, 2, itemH - 10, 1, UiTheme.accent());
            } else if (hov) {
                UiDraw.roundRect(ctx, ix, iy, iw, itemH, 8, 0x1AFFFFFF);
            }
            int iconColor = active ? UiTheme.accentBright() : (hov ? UiTheme.TEXT : UiTheme.MUTED);
            UiDraw.icon(ctx, TAB_ICONS[i], ix + 8, iy + (itemH - 9) / 2, iconColor);
            int labelColor = active ? UiTheme.TEXT : (hov ? UiTheme.TEXT : UiTheme.MUTED);
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, TAB_TITLES[i], iw - 26), ix + 22, iy + (itemH - 8) / 2, labelColor, false);
            int idx = i;
            registerHit(ix, iy, iw, itemH, () -> setTab(idx));
        }

        int acH = 36;
        int acY = sy + sh - acH - 6;
        if (acY > navY + TAB_TITLES.length * (itemH + 2) + 2) {
            UiDraw.panel(ctx, sx + 6, acY, sw - 12, acH, UiTheme.INPUT_BG, UiTheme.BORDER, 6);
            boolean signedIn = Social.loggedIn();
            String name = signedIn ? Social.username() : null;
            int avatar = 18;
            int avX = sx + 11;
            int avY = acY + (acH - avatar) / 2;
            if (name != null && !name.isEmpty()) {
                SkinManager.Preview preview = SkinManager.displayPreview();
                UiDraw.playerFace(ctx, textRenderer, preview.texture(), avX, avY, avatar,
                        name.substring(0, 1).toUpperCase(Locale.ROOT),
                        UiTheme.accentSoft(), UiTheme.accentBorder(), UiTheme.accentBright());
            } else {
                UiDraw.panel(ctx, avX, avY, avatar, avatar, UiTheme.CARD_BG, UiTheme.BORDER, 6);
                UiDraw.icon(ctx, "users", avX + (avatar - 9) / 2, avY + (avatar - 9) / 2, UiTheme.FAINT);
            }
            int tx = avX + avatar + 6;
            int tw = sx + sw - 12 - tx - 4;
            if (tw > 12) {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, name != null ? name : "Signed out", tw),
                        tx, acY + 8, name != null ? UiTheme.TEXT : UiTheme.MUTED, false);
                UiDraw.circle(ctx, tx + 3, acY + 23, 2, name != null ? UiTheme.SUCCESS : UiTheme.FAINT);
                ctx.drawText(textRenderer, name != null ? "Google" : "Mono", tx + 9, acY + 19,
                        name != null ? UiTheme.SUCCESS : UiTheme.FAINT, false);
            }
        }
    }

    private void renderFooter(DrawContext ctx, int x, int y, int w) {
        long now = System.currentTimeMillis();
        String hint = MonoUi.keyName() + " opens Mono";
        boolean hasNotice = !UiState.noticeText().isEmpty() && now - UiState.noticeAt() < 7000;
        if (hasNotice) {
            int hintW = textRenderer.getWidth(hint);
            String msg = UiDraw.truncate(textRenderer, UiState.noticeText(), w - hintW - 12);
            ctx.drawText(textRenderer, msg, x, y, UiState.noticeError() ? UiTheme.DANGER : UiTheme.SUCCESS, false);
            ctx.drawText(textRenderer, hint, x + w - hintW, y, UiTheme.FAINT, false);
        } else {
            ctx.drawText(textRenderer, hint, x, y, UiTheme.FAINT, false);
        }
    }

    private static String initialOf(String name) {
        if (name == null) return "?";
        String trimmed = name.trim();
        return trimmed.isEmpty() ? "?" : trimmed.substring(0, 1).toUpperCase(Locale.ROOT);
    }

    /** Draws a button and registers its hit only while the row is fully inside the scroll viewport. */
    private boolean homeButton(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, String label,
                               UiDraw.Style style, boolean enabled, boolean interactive, Runnable action) {
        boolean hov = interactive && enabled && hovered(mouseX, mouseY, x, y, w, h);
        UiDraw.button(ctx, textRenderer, x, y, w, h, label, style, enabled, hov);
        if (interactive && enabled) registerHit(x, y, w, h, action);
        return hov;
    }

    private void homeSection(DrawContext ctx, String label, int x, int y, int w, int color) {
        ctx.drawText(textRenderer, label, x, y + 2, color, false);
        int lw = textRenderer.getWidth(label);
        if (w > lw + 14) {
            UiDraw.hGradient(ctx, x + lw + 5, x + w, y + 6, 0x24FFFFFF, 0x00FFFFFF);
        }
    }

    /** Player profile / avatar hero at the top of Home. */
    private void renderHomeHero(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int heroH, boolean compact) {
        UiDraw.panel(ctx, x, y, w, heroH, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        UiDraw.roundRect(ctx, x + 2, y + 10, 2, heroH - 20, 1, UiTheme.accent());

        int stageW = compact ? 48 : (heroH >= 112 ? 72 : 60);
        int stageX = x + (compact ? 8 : 11);
        int stageY = y + (compact ? 7 : 9);
        int stageH = heroH - (compact ? 14 : 18);
        boolean stageHov = hovered(mouseX, mouseY, stageX, stageY, stageW, stageH);
        UiDraw.panel(ctx, stageX, stageY, stageW, stageH, stageHov ? UiTheme.CARD_HOVER : UiTheme.INPUT_BG,
                stageHov ? UiTheme.accentBorder() : UiTheme.BORDER, 8);

        SkinManager.Preview preview = SkinManager.displayPreview();
        float dollScale = Math.min((stageW - (compact ? 8 : 14)) / 16f, (stageH - (compact ? 12 : 18)) / 32f);
        dollScale = Math.max(0.9f, Math.min(dollScale, 3.4f));
        int dollW = Math.round(16 * dollScale);
        int dollH = Math.round(32 * dollScale);
        int dcx = stageX + stageW / 2;
        int ddx = dcx - dollW / 2;
        int ddy = stageY + (stageH - dollH) / 2;
        UiDraw.circle(ctx, dcx, stageY + stageH / 2, Math.min(stageW / 2 - 2, Math.round(dollH * 0.55f)),
                UiTheme.withAlpha(UiTheme.accent(), compact ? 16 : 20));
        UiDraw.roundRect(ctx, ddx - 2, ddy + dollH - 3, dollW + 4, 5, 2, 0x55000000);
        UiDraw.playerDoll(ctx, preview.texture(), preview.model(), SkinManager.displayCapeTexture(), avatarBack, ddx, ddy, dollScale);

        int badge = compact ? 13 : 15;
        int bx = stageX + stageW - badge - 3;
        int by = stageY + 3;
        UiDraw.panel(ctx, bx, by, badge, badge, stageHov ? UiTheme.accentSoft() : UiTheme.INPUT_BG, UiTheme.accentBorder(), badge / 2);
        UiDraw.icon(ctx, "sliders", bx + (badge - 9) / 2, by + (badge - 9) / 2, UiTheme.accentBright());
        registerHit(stageX, stageY, stageW, stageH, this::openSkinEditor);

        boolean signedIn = Social.loggedIn();
        String displayName = signedIn ? Social.username() : "Not signed in";
        if (displayName == null || displayName.isBlank()) displayName = signedIn ? "Mono player" : "Not signed in";
        String mcName = Store.data.minecraftName != null && !Store.data.minecraftName.isBlank() ? Store.data.minecraftName : displayName;
        int rx = stageX + stageW + (compact ? 8 : 12);
        int rw = x + w - (compact ? 8 : 11) - rx;
        if (rw < 40) return;
        int top = y + (compact ? 6 : 9);
        ctx.drawText(textRenderer, signedIn ? "YOUR PLAYER" : "MONO PLAYER", rx, top, UiTheme.FAINT, false);

        float nameScale = compact ? 1.15f : (heroH >= 112 ? 1.45f : 1.32f);
        String shownName = UiDraw.truncate(textRenderer, displayName, (int) (rw / nameScale));
        int nameY = top + (compact ? 10 : 12);
        UiDraw.textScaled(ctx, textRenderer, shownName, rx, nameY, nameScale, UiTheme.TEXT);

        int lineY = nameY + Math.round(9 * nameScale) + (compact ? 2 : 4);
        String sub = signedIn ? "Minecraft · " + mcName : "Sign in with Google in Mono Launcher";
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, sub, rw), rx, lineY, signedIn ? UiTheme.MUTED : UiTheme.WARN, false);

        int statusY = lineY + (compact ? 9 : 11);
        String status;
        int statusColor;
        if (!signedIn) {
            status = "Google account not connected";
            statusColor = UiTheme.WARN;
        } else if (Hosting.isHosting()) {
            status = "Hosting " + (Hosting.address() != null ? Hosting.address() : "world...");
            statusColor = UiTheme.accentBright();
        } else if (MinecraftClient.getInstance().world != null) {
            status = "In a world · not hosting";
            statusColor = UiTheme.MUTED;
        } else {
            boolean customSkin = SkinManager.hasLocalCustom();
            boolean customCape = SkinManager.displayCapeTexture() != null;
            String look = customSkin && customCape ? "Custom skin + cape"
                    : customSkin ? "Custom skin"
                    : customCape ? "Custom cape" : "Default look";
            status = look + (Hosting.isJoining() ? " · joining a world" : " · ready to play");
            statusColor = UiTheme.MUTED;
        }
        int dotColor = signedIn ? (Hosting.isHosting() ? UiTheme.accentBright() : UiTheme.SUCCESS) : UiTheme.WARN;
        UiDraw.circle(ctx, rx + 3, statusY + 4, 2, dotColor);
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, status, Math.max(20, rw - 10)), rx + 9, statusY, statusColor, false);

        int btnH = compact ? 19 : (heroH >= 112 ? 25 : 23);
        int btnY = y + heroH - btnH - (compact ? 6 : 9);
        int btnGap = compact ? 3 : 5;
        int baseW = Math.max(20, (rw - btnGap * 3) / 4);
        String editLabel = "Skin";
        for (String candidate : new String[] {"Customize skin", "Edit look", "Edit", "Skin"}) {
            if (textRenderer.getWidth(candidate) + 8 <= baseW) {
                editLabel = candidate;
                break;
            }
        }
        boolean hosting = Hosting.isHosting();
        homeButton(ctx, mouseX, mouseY, rx, btnY, baseW, btnH, editLabel, UiDraw.Style.PRIMARY, true, true, this::openSkinEditor);
        int hx = rx + baseW + btnGap;
        int rem = rw - baseW - btnGap * 3;
        int w1 = rem / 3;
        int w2 = rem / 3;
        int w3 = rem - w1 - w2;
        homeButton(ctx, mouseX, mouseY, hx, btnY, w1, btnH, "Host", UiDraw.Style.SECONDARY, signedIn && !hosting, true, () -> host(false));
        hx += w1 + btnGap;
        homeButton(ctx, mouseX, mouseY, hx, btnY, w2, btnH, "Offline", UiDraw.Style.SECONDARY, signedIn && !hosting, true, () -> host(true));
        hx += w2 + btnGap;
        homeButton(ctx, mouseX, mouseY, hx, btnY, w3, btnH, "Unhost", UiDraw.Style.SECONDARY, hosting, true, this::unhost);
    }

    private void renderHomeRequestRow(DrawContext ctx, int mouseX, int mouseY, int x, int ry, int rowW, int rowH,
                                      String req, boolean interactive) {
        boolean hov = interactive && hovered(mouseX, mouseY, x, ry, rowW, rowH);
        UiDraw.panel(ctx, x, ry, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, UiTheme.accentBorder(), 6);
        int face = Math.max(12, Math.min(rowH - 6, 18));
        int fx = x + 4;
        int fy = ry + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(req);
        UiDraw.playerFace(ctx, textRenderer, preview.texture(), fx, fy, face, initialOf(req),
                UiTheme.INPUT_BG, UiTheme.BORDER, UiTheme.accentBright());

        int bh = Math.min(16, rowH - 6);
        int by = ry + (rowH - bh) / 2;
        int acceptW = rowW < 270 ? 40 : 46;
        boolean confirming = req.equals(removeConfirmName) && System.currentTimeMillis() < removeConfirmUntil;
        int declineW = confirming ? 28 : 16;
        int acceptX = x + rowW - 4 - acceptW;
        int declineX = acceptX - 4 - declineW;
        int textX = fx + face + 5;
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, req, Math.max(16, declineX - textX - 4)),
                textX, ry + (rowH - 8) / 2, UiTheme.TEXT, false);
        String reqName = req;
        homeButton(ctx, mouseX, mouseY, acceptX, by, acceptW, bh, "Accept", UiDraw.Style.PRIMARY, true, interactive,
                () -> acceptFriend(reqName));
        homeButton(ctx, mouseX, mouseY, declineX, by, declineW, bh, confirming ? "Sure" : "x",
                confirming ? UiDraw.Style.DANGER : UiDraw.Style.GHOST, true, interactive, () -> {
                    if (confirmRemove(reqName, System.currentTimeMillis())) {
                        removeFriend(reqName, "Declined request from " + reqName + ".");
                    }
                });
    }

    private void renderHomeOutgoingRow(DrawContext ctx, int mouseX, int mouseY, int x, int ry, int rowW, int rowH,
                                       String req, boolean interactive) {
        boolean hov = interactive && hovered(mouseX, mouseY, x, ry, rowW, rowH);
        UiDraw.panel(ctx, x, ry, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, UiTheme.BORDER, 6);
        int face = Math.max(12, Math.min(rowH - 6, 18));
        int fx = x + 4;
        int fy = ry + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(req);
        UiDraw.playerFace(ctx, textRenderer, preview.texture(), fx, fy, face, initialOf(req),
                UiTheme.INPUT_BG, UiTheme.BORDER, UiTheme.MUTED);
        int bh = Math.min(16, rowH - 6);
        int by = ry + (rowH - bh) / 2;
        int cancelW = rowW < 270 ? 42 : 48;
        int cancelX = x + rowW - 4 - cancelW;
        int textX = fx + face + 5;
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, req, Math.max(16, cancelX - textX - 4)),
                textX, ry + (rowH - 8) / 2, UiTheme.MUTED, false);
        String reqName = req;
        homeButton(ctx, mouseX, mouseY, cancelX, by, cancelW, bh, "Cancel", UiDraw.Style.SECONDARY, true, interactive,
                () -> removeFriend(reqName, "Cancelled request to " + reqName + "."));
    }

    private void renderHomeFriendRow(DrawContext ctx, int mouseX, int mouseY, int x, int ry, int rowW, int rowH,
                                     Social.Friend f, boolean interactive) {
        boolean hov = interactive && hovered(mouseX, mouseY, x, ry, rowW, rowH);
        int border = f.online() ? (hov ? UiTheme.accentBorder() : UiTheme.BORDER) : UiTheme.BORDER;
        UiDraw.panel(ctx, x, ry, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, border, 6);
        int face = Math.max(12, Math.min(rowH - 6, 20));
        int fx = x + 4;
        int fy = ry + (rowH - face) / 2;
        String lookup = f.minecraftName() != null && !f.minecraftName().isBlank() ? f.minecraftName() : f.name();
        SkinManager.Preview preview = SkinManager.previewForName(lookup);
        UiDraw.playerFace(ctx, textRenderer, preview.texture(), fx, fy, face, initialOf(f.name()),
                UiTheme.INPUT_BG, f.online() ? UiTheme.accentBorder() : UiTheme.BORDER, UiTheme.accentBright());
        UiDraw.circle(ctx, fx + face - 2, fy + face - 2, 3, UiTheme.INPUT_BG);
        UiDraw.circle(ctx, fx + face - 2, fy + face - 2, 2, f.online() ? UiTheme.SUCCESS : UiTheme.FAINT);

        int bh = Math.min(16, rowH - 6);
        int by = ry + (rowH - bh) / 2;
        boolean canJoin = f.host() != null && f.online();
        int dmW = rowW < 270 ? 24 : 28;
        int joinW = rowW < 270 ? 30 : 34;
        int dmX;
        int joinX = -1;
        if (canJoin) {
            joinX = x + rowW - 4 - joinW;
            dmX = joinX - 3 - dmW;
        } else {
            dmX = x + rowW - 4 - dmW;
        }
        int textX = fx + face + 6;
        String label = f.name();
        if (f.minecraftName() != null && !f.minecraftName().isBlank() && !f.minecraftName().equalsIgnoreCase(f.name())) {
            label += " · " + f.minecraftName();
        }
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, label, Math.max(16, dmX - textX - 4)),
                textX, ry + (rowH - 8) / 2, f.online() ? UiTheme.TEXT : UiTheme.MUTED, false);

        String fname = f.name();
        if (interactive) {
            registerHit(x, ry, rowW, rowH, () -> openDm(fname));
        }
        homeButton(ctx, mouseX, mouseY, dmX, by, dmW, bh, "DM", UiDraw.Style.SECONDARY, true, interactive, () -> openDm(fname));
        if (canJoin) {
            homeButton(ctx, mouseX, mouseY, joinX, by, joinW, bh, "Join", UiDraw.Style.PRIMARY, true, interactive, () -> join(fname));
        }
    }

    private void renderHome(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, int bottom) {
        boolean compact = h < 230;
        int heroH = compact ? 78 : (h >= 330 ? 116 : 100);
        renderHomeHero(ctx, mouseX, mouseY, x, y, w, heroH, compact);

        int gap = compact ? 5 : 8;
        int headerY = y + heroH + gap;
        int headerH = compact ? 16 : 18;
        boolean signedIn = Social.loggedIn();
        List<Social.Friend> friends = sortedFriends();
        List<Social.Friend> onlineList = new ArrayList<>();
        List<Social.Friend> offlineList = new ArrayList<>();
        for (Social.Friend f : friends) {
            if (f.online()) onlineList.add(f);
            else offlineList.add(f);
        }
        var state = Social.friends();
        List<String> incoming = state.incoming();
        List<String> outgoing = state.outgoing();

        String summary;
        if (!signedIn) summary = "";
        else if (!incoming.isEmpty()) summary = incoming.size() + (incoming.size() == 1 ? " request" : " requests") + " · " + onlineList.size() + " online";
        else summary = onlineList.size() + " online · " + friends.size() + " total";
        int addW = 42;
        int addX = x + w - addW;
        ctx.drawText(textRenderer, "FRIENDS", x, headerY + (headerH - 8) / 2, UiTheme.FAINT, false);
        if (signedIn) {
            int sumX = addX - 6 - textRenderer.getWidth(summary);
            if (sumX > x + 46) {
                String shownSummary = UiDraw.truncate(textRenderer, summary, addX - 6 - (x + 46));
                ctx.drawText(textRenderer, shownSummary, addX - 6 - textRenderer.getWidth(shownSummary),
                        headerY + (headerH - 8) / 2,
                        onlineList.size() > 0 && incoming.isEmpty() ? UiTheme.accentBright() : UiTheme.MUTED, false);
            }
            boolean addHov = hovered(mouseX, mouseY, addX, headerY, addW, headerH);
            UiDraw.button(ctx, textRenderer, addX, headerY, addW, headerH, homeAddOpen ? "Close" : "+ Add",
                    homeAddOpen ? UiDraw.Style.SECONDARY : UiDraw.Style.GHOST, true, addHov);
            registerHit(addX, headerY, addW, headerH, () -> {
                homeAddOpen = !homeAddOpen;
                syncInputs();
                if (homeAddOpen) {
                    focusInput(friendInput);
                } else {
                    friendInput.clear();
                }
            });
        }

        int listTop = headerY + headerH;
        if (homeAddOpen) {
            int ih = compact ? 19 : 21;
            int rowY = listTop + 2;
            int addBtnW = 42;
            uiInput(ctx, friendInput, x, rowY, Math.max(40, w - addBtnW - 4), ih, mouseX, mouseY);
            uiButton(ctx, mouseX, mouseY, x + w - addBtnW, rowY, addBtnW, ih, "Add",
                    UiDraw.Style.PRIMARY, true, this::submitAddFriend);
            listTop = rowY + ih + 4;
        }
        int viewH = Math.max(0, bottom - listTop);
        if (viewH <= 0) {
            homeMaxScroll = 0;
            return;
        }

        if (!signedIn) {
            homeMaxScroll = 0;
            List<String> lines = UiDraw.wrap(textRenderer,
                    "Sign in with Google in Mono Launcher and relaunch to see friends, requests and hosting here.", w);
            int ly = listTop;
            for (int i = 0; i < Math.min(3, lines.size()) && ly + 8 <= bottom; i++) {
                ctx.drawText(textRenderer, lines.get(i), x, ly, UiTheme.MUTED, false);
                ly += 10;
            }
            return;
        }

        int rowH = compact ? 21 : (h >= 330 ? 28 : 25);
        int rowGap = compact ? 3 : 4;
        int sectionH = compact ? 13 : 15;
        boolean hasAny = !incoming.isEmpty() || !outgoing.isEmpty() || !friends.isEmpty();
        int contentH = 0;
        if (!incoming.isEmpty()) contentH += sectionH + incoming.size() * (rowH + rowGap);
        if (!outgoing.isEmpty()) contentH += sectionH + outgoing.size() * (rowH + rowGap);
        if (!onlineList.isEmpty()) contentH += sectionH + onlineList.size() * (rowH + rowGap);
        if (!offlineList.isEmpty()) contentH += sectionH + offlineList.size() * (rowH + rowGap);
        if (!hasAny) contentH = 46;
        homeMaxScroll = Math.max(0, contentH - viewH);
        homeScroll = Math.max(0, Math.min(homeMaxScroll, homeScroll));
        boolean scrollable = homeMaxScroll > 0;
        int listW = w - (scrollable ? 5 : 0);

        if (!hasAny) {
            int panelH = Math.min(viewH, 44);
            boolean hov = hovered(mouseX, mouseY, x, listTop, listW, panelH);
            UiDraw.panel(ctx, x, listTop, listW, panelH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, UiTheme.BORDER, 8);
            UiDraw.icon(ctx, "users", x + 10, listTop + Math.max(4, (panelH - 9) / 2), UiTheme.MUTED);
            int tx = x + 26;
            int tw = Math.max(20, listW - 34);
            if (panelH >= 34) {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "No friends yet", tw), tx, listTop + 7, UiTheme.TEXT, false);
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "Use + Add above or open Friends to add someone.", tw),
                        tx, listTop + 20, UiTheme.MUTED, false);
            } else {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "No friends yet — use + Add above.", tw),
                        tx, listTop + Math.max(2, (panelH - 8) / 2), UiTheme.MUTED, false);
            }
            registerHit(x, listTop, listW, panelH, () -> {
                homeAddOpen = true;
                syncInputs();
                focusInput(friendInput);
            });
            return;
        }

        ctx.enableScissor(x, listTop, x + w, bottom);
        int cur = listTop - homeScroll;
        if (!incoming.isEmpty()) {
            homeSection(ctx, "REQUESTS · " + incoming.size(), x, cur, listW, UiTheme.accentBright());
            cur += sectionH;
            for (String req : incoming) {
                int ry = cur;
                if (ry + rowH > listTop && ry < bottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= bottom;
                    renderHomeRequestRow(ctx, mouseX, mouseY, x, ry, listW, rowH, req, interactive);
                }
                cur += rowH + rowGap;
            }
        }
        if (!outgoing.isEmpty()) {
            homeSection(ctx, "PENDING · " + outgoing.size(), x, cur, listW, UiTheme.MUTED);
            cur += sectionH;
            for (String req : outgoing) {
                int ry = cur;
                if (ry + rowH > listTop && ry < bottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= bottom;
                    renderHomeOutgoingRow(ctx, mouseX, mouseY, x, ry, listW, rowH, req, interactive);
                }
                cur += rowH + rowGap;
            }
        }
        if (!onlineList.isEmpty()) {
            homeSection(ctx, "ONLINE · " + onlineList.size(), x, cur, listW, UiTheme.accentBright());
            cur += sectionH;
            for (Social.Friend f : onlineList) {
                int ry = cur;
                if (ry + rowH > listTop && ry < bottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= bottom;
                    renderHomeFriendRow(ctx, mouseX, mouseY, x, ry, listW, rowH, f, interactive);
                }
                cur += rowH + rowGap;
            }
        }
        if (!offlineList.isEmpty()) {
            homeSection(ctx, "OFFLINE · " + offlineList.size(), x, cur, listW, UiTheme.FAINT);
            cur += sectionH;
            for (Social.Friend f : offlineList) {
                int ry = cur;
                if (ry + rowH > listTop && ry < bottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= bottom;
                    renderHomeFriendRow(ctx, mouseX, mouseY, x, ry, listW, rowH, f, interactive);
                }
                cur += rowH + rowGap;
            }
        }
        ctx.disableScissor();

        if (scrollable) {
            int trackX = x + w - 3;
            UiDraw.roundRect(ctx, trackX, listTop, 3, viewH, 1, 0x26000000);
            int thumbH = Math.max(14, Math.round(viewH * (viewH / (float) contentH)));
            int thumbY = listTop + Math.round((viewH - thumbH) * (homeScroll / (float) homeMaxScroll));
            UiDraw.roundRect(ctx, trackX, thumbY, 3, thumbH, 1, UiTheme.accent());
        }
    }

    private void renderSkinEditor(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, int bottom) {
        boolean compact = h < 220 || w < 320;
        boolean capeMode = lookMode == 1;
        int gap = compact ? 8 : 12;
        int stageW = compact ? Math.max(84, Math.min(104, w / 3)) : Math.max(140, Math.min(190, w / 3));
        int stageH = h;

        // Live preview stage.
        UiDraw.panel(ctx, x, y, stageW, stageH, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        UiDraw.roundRect(ctx, x + 2, y + 10, 2, stageH - 20, 1, UiTheme.accent());
        int sp = compact ? 8 : 12;
        String viewLabel = avatarBack ? "BACK" : "FRONT";
        int viewW = textRenderer.getWidth(viewLabel);
        String stageLabel = compact ? "PREVIEW" : (capeMode ? "CAPE PREVIEW" : "LIVE PREVIEW");
        int stageLabelW = Math.max(18, stageW - sp * 2 - viewW - 4);
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, stageLabel, stageLabelW),
                x + sp, y + sp, UiTheme.FAINT, false);
        ctx.drawText(textRenderer, viewLabel, x + stageW - sp - viewW, y + sp, UiTheme.MUTED, false);

        int viewBtnH = compact ? 17 : 21;
        int viewBtnW = (stageW - sp * 2 - 4) / 2;
        int viewBtnY = y + stageH - sp - viewBtnH;
        int areaTop = y + sp + (compact ? 11 : 14);
        int areaBottom = viewBtnY - (compact ? 5 : 8);
        int areaH = Math.max(20, areaBottom - areaTop);

        SkinManager.Preview localPreview = SkinManager.localPreview();
        Identifier previewTexture;
        if (skinPendingTexture != null) previewTexture = skinPendingTexture;
        else if (localPreview != null) previewTexture = localPreview.texture();
        else previewTexture = SkinManager.defaultPreview(skinPendingModel).texture();
        Identifier capeTexture = capePendingTexture != null
                ? capePendingTexture : SkinManager.displayCapeTexture();

        float dollScale = Math.min((stageW - (compact ? 16 : 28)) / 16f, (areaH - (compact ? 6 : 12)) / 32f);
        dollScale = Math.max(0.9f, Math.min(dollScale, 4.4f));
        int dollW = Math.round(16 * dollScale);
        int dollH = Math.round(32 * dollScale);
        int cx = x + stageW / 2;
        int dx = cx - dollW / 2;
        int dy = areaTop + (areaH - dollH) / 2;
        int glowR = Math.min(stageW / 2 - (compact ? 4 : 10), Math.round(dollH * 0.52f));
        if (glowR > 0) UiDraw.circle(ctx, cx, dy + dollH / 2 - 4, glowR, UiTheme.withAlpha(UiTheme.accent(), compact ? 20 : 24));
        UiDraw.roundRect(ctx, dx - (compact ? 2 : 4), dy + dollH - 3, dollW + (compact ? 4 : 8), compact ? 5 : 6, 3, 0x66000000);
        UiDraw.playerDoll(ctx, previewTexture, skinPendingModel, capeTexture, avatarBack, dx, dy, dollScale);
        registerHit(x + 4, areaTop, stageW - 8, areaH, () -> avatarBack = !avatarBack);

        homeButton(ctx, mouseX, mouseY, x + sp, viewBtnY, viewBtnW, viewBtnH, "Front",
                !avatarBack ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, true, true, () -> avatarBack = false);
        homeButton(ctx, mouseX, mouseY, x + sp + viewBtnW + 4, viewBtnY, stageW - sp * 2 - viewBtnW - 4, viewBtnH, "Back",
                avatarBack ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, true, true, () -> avatarBack = true);

        // Controls column.
        int px = x + stageW + gap;
        int pw = x + w - px;
        UiDraw.panel(ctx, px, y, pw, h, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        int cp = compact ? 6 : 12;
        int ix = px + cp;
        int iw = pw - cp * 2;
        boolean busy = skinSaving || skinRemoving || capeSaving || capeRemoving;
        int controlH = compact ? 17 : 24;
        int labelH = compact ? 10 : 11;
        int gapAfter = compact ? 3 : 6;
        int fileH = compact ? 17 : 24;
        int inputH = compact ? 17 : 22;
        int segGap = 4;
        int half = (iw - segGap) / 2;
        int ry = y + cp;

        ctx.drawText(textRenderer, "LOOK", ix, ry, UiTheme.FAINT, false);
        ry += labelH;
        homeButton(ctx, mouseX, mouseY, ix, ry, half, controlH, "Skin",
                !capeMode ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, !busy, true, () -> setLookMode(0));
        homeButton(ctx, mouseX, mouseY, ix + half + segGap, ry, iw - half - segGap, controlH, "Cape",
                capeMode ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, !busy, true, () -> setLookMode(1));
        ry += controlH + gapAfter;

        if (!capeMode) {
            ctx.drawText(textRenderer, "MODEL", ix, ry, UiTheme.FAINT, false);
            ry += labelH;
            boolean classic = "classic".equals(skinPendingModel);
            homeButton(ctx, mouseX, mouseY, ix, ry, half, controlH, "Classic",
                    classic ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, !busy, true, () -> setSkinModel("classic"));
            homeButton(ctx, mouseX, mouseY, ix + half + segGap, ry, iw - half - segGap, controlH, "Slim",
                    !classic ? UiDraw.Style.PRIMARY : UiDraw.Style.SECONDARY, !busy, true, () -> setSkinModel("slim"));
            ry += controlH + gapAfter;
        }

        ctx.drawText(textRenderer, capeMode ? "CAPE FILE" : "SKIN FILE", ix, ry, UiTheme.FAINT, false);
        ry += labelH;
        boolean confirmingRemove = System.currentTimeMillis() < (capeMode ? capeRemoveConfirmUntil : skinRemoveConfirmUntil);
        boolean canRemove = !busy && (capeMode
                ? (SkinManager.hasLocalCustomCape() || capePendingBytes != null || Social.loggedIn())
                : (SkinManager.hasLocalCustom() || skinPendingBytes != null || Social.loggedIn()));
        String removeLabel = confirmingRemove ? "Sure?" : (iw >= 200 ? (capeMode ? "Remove cape" : "Remove skin") : "Remove");
        int removeW = Math.min(iw / 2, Math.max(48, textRenderer.getWidth(removeLabel) + 14));
        int chooseW = iw - removeW - 4;
        homeButton(ctx, mouseX, mouseY, ix, ry, chooseW, fileH, "Choose PNG", UiDraw.Style.SECONDARY,
                !busy && !(capeMode ? capeDialogOpen : skinDialogOpening), true,
                capeMode ? this::pickCapeFile : this::pickSkinFile);
        homeButton(ctx, mouseX, mouseY, ix + chooseW + 4, ry, removeW, fileH, removeLabel,
                confirmingRemove ? UiDraw.Style.DANGER : UiDraw.Style.SECONDARY, canRemove, true,
                capeMode ? this::removeCape : this::removeSkin);
        ry += fileH + gapAfter;

        int useW = 42;
        UiInput pathInput = capeMode ? capePathInput : skinPathInput;
        uiInput(ctx, pathInput, ix, ry, Math.max(30, iw - useW - 4), inputH, mouseX, mouseY);
        homeButton(ctx, mouseX, mouseY, ix + iw - useW, ry, useW, inputH, "Use", UiDraw.Style.SECONDARY,
                !busy, true, capeMode ? this::submitCapePath : this::submitSkinPath);
        ry += inputH + gapAfter;

        int saveH = compact ? 19 : 26;
        int saveY = y + h - cp - saveH;
        int availMsg = Math.max(12, (saveY - gapAfter) - ry);
        int msgH = Math.min(availMsg, compact ? 52 : 96);
        int msgY = ry + Math.max(0, (availMsg - msgH) / 2);
        UiDraw.panel(ctx, ix, msgY, iw, msgH, UiTheme.INPUT_BG, UiTheme.BORDER, 7);

        String message = capeMode ? capeMessage : skinMessage;
        boolean messageError = capeMode ? capeMessageError : skinMessageError;
        byte[] pendingBytes = capeMode ? capePendingBytes : skinPendingBytes;
        String pendingName = capeMode ? capePendingName : skinPendingName;
        String primary;
        String secondary;
        int primaryColor;
        if (!message.isEmpty()) {
            primary = message;
            primaryColor = messageError ? UiTheme.DANGER : UiTheme.TEXT;
            secondary = null;
        } else if (pendingBytes != null) {
            primary = "Previewing " + (pendingName == null ? (capeMode ? "new cape" : "new skin") : pendingName);
            primaryColor = UiTheme.accentBright();
            secondary = compact
                    ? humanSize(pendingBytes.length) + " · Save to apply"
                    : humanSize(pendingBytes.length) + (capeMode ? " · Save cape to apply" : " · Save look to apply");
        } else if (capeMode ? SkinManager.hasLocalCustomCape() : SkinManager.hasLocalCustom()) {
            primary = capeMode ? "Custom cape active" : "Custom skin active";
            primaryColor = UiTheme.TEXT;
            secondary = compact ? "Drop PNG to replace it"
                    : (capeMode ? "Drop a 64x32 PNG to replace it" : "Drop a 64x64 PNG to replace it, or switch model");
        } else if (capeMode) {
            primary = "No cape equipped";
            primaryColor = UiTheme.TEXT;
            secondary = compact ? "Drop 64x32 PNG or choose one" : "Drop a 64x32 PNG here or choose one · up to 128 KB";
        } else {
            primary = "Default skin";
            primaryColor = UiTheme.TEXT;
            secondary = compact ? "Drop PNG or choose one" : "Drop a 64x64 PNG here or choose one · up to 128 KB";
        }
        int textX = ix + 21;
        int textW = Math.max(20, iw - 28);
        int step = compact ? 9 : 10;
        int maxLines = 1 + Math.max(0, (msgH - (compact ? 11 : 14)) / step);
        List<String> lines = new ArrayList<>();
        List<Integer> colors = new ArrayList<>();
        if (primary != null && !primary.isEmpty()) {
            for (String line : UiDraw.wrap(textRenderer, primary, textW)) {
                if (lines.size() >= maxLines) break;
                lines.add(line);
                colors.add(primaryColor);
            }
        }
        if (secondary != null && !secondary.isEmpty()) {
            for (String line : UiDraw.wrap(textRenderer, secondary, textW)) {
                if (lines.size() >= maxLines) break;
                lines.add(line);
                colors.add(UiTheme.MUTED);
            }
        }
        int linesH = lines.isEmpty() ? 0 : lines.size() * step - 1;
        int textY = msgY + Math.max(3, (msgH - linesH) / 2);
        UiDraw.icon(ctx, capeMode ? "cape" : "upload", ix + 7, textY,
                messageError ? UiTheme.DANGER : UiTheme.accentBright());
        for (int i = 0; i < lines.size(); i++) {
            ctx.drawText(textRenderer, lines.get(i), textX, textY + i * step, colors.get(i), false);
        }

        int backW = compact ? 52 : 76;
        int saveW = Math.max(40, iw - backW - 5);
        String saveLabel;
        if (capeMode) saveLabel = capeSaving ? "Saving..." : (capeRemoving ? "Removing..." : "Save cape");
        else saveLabel = skinSaving ? "Saving..." : (skinRemoving ? "Removing..." : "Save look");
        boolean canSave = capeMode
                ? (!busy && capePendingBytes != null)
                : (!busy && (skinPendingBytes != null
                        || (SkinManager.hasLocalCustom() && !skinPendingModel.equals(SkinManager.localModel()))));
        homeButton(ctx, mouseX, mouseY, ix, saveY, saveW, saveH, saveLabel, UiDraw.Style.PRIMARY,
                canSave, true, capeMode ? this::saveCape : this::saveSkin);
        homeButton(ctx, mouseX, mouseY, ix + saveW + 5, saveY, backW, saveH, "Back", UiDraw.Style.SECONDARY,
                !busy, true, this::closeSkinEditor);
    }

    private void renderFriends(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, int bottom) {
        boolean compact = h < 210;
        int ih = compact ? 19 : 22;
        int addW = 46;
        uiInput(ctx, friendInput, x, y, Math.max(40, w - addW - 4), ih, mouseX, mouseY);
        uiButton(ctx, mouseX, mouseY, x + w - addW, y, addW, ih, "Add", UiDraw.Style.PRIMARY, true, this::submitAddFriend);

        boolean dmOpen = selectedFriend != null;
        int dmH = dmOpen ? (compact ? 52 : 66) : 0;
        int listTop = y + ih + 5;
        int listBottom = bottom - (dmOpen ? dmH + 5 : 14);
        int viewH = Math.max(0, listBottom - listTop);

        boolean signedIn = Social.loggedIn();
        var state = Social.friends();
        List<Social.Friend> friends = sortedFriends();
        List<String> incoming = state.incoming();
        List<String> outgoing = state.outgoing();
        int rowH = compact ? 20 : 23;
        int rowGap = 3;
        int sectionH = 13;

        if (!signedIn) {
            maxScroll = 0;
            List<String> lines = UiDraw.wrap(textRenderer, "Sign in with Google in Mono Launcher, then relaunch to add friends and send direct messages.", w);
            int ly = listTop;
            for (int i = 0; i < Math.min(3, lines.size()) && ly + 8 <= listBottom; i++) {
                ctx.drawText(textRenderer, lines.get(i), x, ly, UiTheme.MUTED, false);
                ly += 10;
            }
        } else {
            int contentH = 0;
            if (!incoming.isEmpty()) contentH += sectionH + incoming.size() * (rowH + rowGap);
            if (!outgoing.isEmpty()) contentH += 12;
            contentH += sectionH;
            contentH += friends.isEmpty() ? 18 : friends.size() * (rowH + rowGap);
            maxScroll = Math.max(0, contentH - viewH);
            scroll = Math.max(0, Math.min(maxScroll, scroll));

            ctx.enableScissor(x, listTop, x + w, listBottom);
            int cur = listTop - scroll;
            if (!incoming.isEmpty()) {
                ctx.drawText(textRenderer, "REQUESTS", x, cur, UiTheme.FAINT, false);
                cur += sectionH;
                for (String req : incoming) {
                    int ry = cur;
                    boolean vis = ry + rowH > listTop && ry < listBottom;
                    boolean interactive = vis && ry >= listTop && ry + rowH <= listBottom;
                    if (vis) {
                        boolean hov = interactive && hovered(mouseX, mouseY, x, ry, w, rowH);
                        UiDraw.panel(ctx, x, ry, w, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, UiTheme.accentBorder(), 6);
                        int face = Math.max(12, Math.min(rowH - 4, 16));
                        int fx = x + 4;
                        int fy = ry + (rowH - face) / 2;
                        SkinManager.Preview preview = SkinManager.previewForName(req);
                        UiDraw.playerFace(ctx, textRenderer, preview.texture(), fx, fy, face, initialOf(req),
                                UiTheme.INPUT_BG, UiTheme.BORDER, UiTheme.accentBright());
                        int textX = fx + face + 5;
                        int textW = (x + w - 46 - 4) - textX;
                        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, req, Math.max(16, textW)), textX,
                                ry + (rowH - 8) / 2, UiTheme.TEXT, false);
                        homeButton(ctx, mouseX, mouseY, x + w - 46, ry + (rowH - 15) / 2, 40, 15, "Accept",
                                UiDraw.Style.PRIMARY, true, interactive, () -> acceptFriend(req));
                    }
                    cur += rowH + rowGap;
                }
            }
            if (!outgoing.isEmpty()) {
                if (cur + 10 > listTop && cur < listBottom) {
                    String pending = "Pending · " + String.join(", ", outgoing);
                    ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, pending, w), x, cur + 1, UiTheme.FAINT, false);
                }
                cur += 12;
            }
            ctx.drawText(textRenderer, "FRIENDS · " + friends.size(), x, cur, UiTheme.FAINT, false);
            cur += sectionH;
            if (friends.isEmpty()) {
                if (cur + 9 > listTop && cur < listBottom) {
                    ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "No friends yet. Add someone above.", w), x, cur + 2, UiTheme.MUTED, false);
                }
            } else {
                long now = System.currentTimeMillis();
                for (Social.Friend f : friends) {
                    int ry = cur;
                    boolean vis = ry + rowH > listTop && ry < listBottom;
                    boolean interactive = vis && ry >= listTop && ry + rowH <= listBottom;
                    if (vis) {
                        boolean selected = f.name().equalsIgnoreCase(selectedFriend);
                        boolean hov = interactive && hovered(mouseX, mouseY, x, ry, w, rowH);
                        int border = selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
                        int bg = selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG);
                        UiDraw.panel(ctx, x, ry, w, rowH, bg, border, 6);
                        int face = Math.max(12, Math.min(rowH - 4, 18));
                        int fx = x + 4;
                        int fy = ry + (rowH - face) / 2;
                        String lookup = f.minecraftName() != null && !f.minecraftName().isBlank() ? f.minecraftName() : f.name();
                        SkinManager.Preview preview = SkinManager.previewForName(lookup);
                        UiDraw.playerFace(ctx, textRenderer, preview.texture(), fx, fy, face, initialOf(f.name()),
                                UiTheme.INPUT_BG, selected || f.online() ? UiTheme.accentBorder() : UiTheme.BORDER,
                                UiTheme.accentBright());
                        UiDraw.circle(ctx, fx + face - 2, fy + face - 2, 3, UiTheme.INPUT_BG);
                        UiDraw.circle(ctx, fx + face - 2, fy + face - 2, 2, f.online() ? UiTheme.SUCCESS : UiTheme.FAINT);

                        boolean canJoin = f.host() != null && f.online();
                        boolean confirming = f.name().equals(removeConfirmName) && now < removeConfirmUntil;
                        boolean showRemove = hov || selected || confirming;
                        int joinW = canJoin ? 34 : 0;
                        int removeW = confirming ? 30 : (showRemove ? 16 : 0);
                        int actionsW = (joinW > 0 ? joinW + 4 : 0) + (removeW > 0 ? removeW + (joinW > 0 ? 4 : 0) : 0);
                        int textX = fx + face + 6;
                        int nameW = (x + w - 6 - actionsW) - textX - 4;

                        String label = f.name();
                        if (f.minecraftName() != null && !f.minecraftName().isBlank() && !f.minecraftName().equalsIgnoreCase(f.name())) {
                            label += " · " + f.minecraftName();
                        }
                        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, label, Math.max(18, nameW)), textX,
                                ry + (rowH - 8) / 2, f.online() ? UiTheme.TEXT : UiTheme.MUTED, false);

                        String fname = f.name();
                        if (interactive) {
                            registerHit(x, ry, w, rowH, () -> {
                                selectedFriend = fname;
                                dmInput.clear();
                                syncInputs();
                            });
                        }

                        int bx = x + w - 6;
                        if (showRemove) {
                            int rx = bx - removeW;
                            if (confirming) {
                                homeButton(ctx, mouseX, mouseY, rx, ry + (rowH - 15) / 2, removeW, 15, "Sure",
                                        UiDraw.Style.DANGER, true, interactive, () -> removeFriend(fname));
                            } else {
                                homeButton(ctx, mouseX, mouseY, rx, ry + (rowH - 15) / 2, removeW, 15, "x",
                                        UiDraw.Style.GHOST, true, interactive, () -> {
                                            long t = System.currentTimeMillis();
                                            if (confirmRemove(fname, t)) removeFriend(fname);
                                        });
                            }
                            bx = rx - 4;
                        }
                        if (canJoin) {
                            homeButton(ctx, mouseX, mouseY, bx - joinW, ry + (rowH - 15) / 2, joinW, 15, "Join",
                                    UiDraw.Style.PRIMARY, true, interactive, () -> join(fname));
                        }
                    }
                    cur += rowH + rowGap;
                }
            }
            ctx.disableScissor();
        }

        if (dmOpen) {
            int dy = bottom - dmH;
            UiDraw.panel(ctx, x, dy, w, dmH, UiTheme.CARD_BG, UiTheme.BORDER, 7);
            String label = "DM · " + selectedFriend;
            int closeX = x + w - 20;
            boolean closeHov = hovered(mouseX, mouseY, closeX, dy + 2, 16, 12);
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, label, w - 40), x + 8, dy + 4, UiTheme.accentBright(), false);
            ctx.drawText(textRenderer, "x", closeX + 5, dy + 4, closeHov ? UiTheme.TEXT : UiTheme.FAINT, false);
            registerHit(closeX, dy + 1, 18, 14, () -> {
                selectedFriend = null;
                dmInput.clear();
                syncInputs();
            });

            List<UiState.Dm> msgs = UiState.messagesWith(selectedFriend);
            int logLines = compact ? 1 : 2;
            int logY = dy + 16;
            if (msgs.isEmpty()) {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "No messages yet. Say hi!", w - 16), x + 8, logY, UiTheme.FAINT, false);
            } else {
                int start = Math.max(0, msgs.size() - logLines);
                for (int i = start; i < msgs.size(); i++) {
                    UiState.Dm dm = msgs.get(i);
                    String line = (dm.outgoing() ? "You: " : dm.friend() + ": ") + dm.text();
                    ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, line, w - 16), x + 8,
                            logY + (i - start) * 10, dm.outgoing() ? UiTheme.MUTED : UiTheme.TEXT, false);
                }
            }
            int inputY = dy + dmH - ih - 5;
            int sendW = 38;
            uiInput(ctx, dmInput, x + 6, inputY, Math.max(30, w - 12 - sendW - 4), ih, mouseX, mouseY);
            uiButton(ctx, mouseX, mouseY, x + w - 6 - sendW, inputY, sendW, ih, "Send", UiDraw.Style.PRIMARY, true, this::submitDm);
        } else {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "Select a friend to send a direct message.", w),
                    x, bottom - 10, UiTheme.FAINT, false);
        }
    }

    private void renderAppearance(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 246;
        int replayH = compact ? 20 : 22;
        int replayY = bottom - replayH;
        int viewTop = y;
        int viewBottom = replayY - (compact ? 4 : 6);
        int viewH = Math.max(0, viewBottom - viewTop);
        appearanceViewTop = viewTop;
        appearanceViewBottom = viewBottom;
        dimSliderW = 0;

        int labelH = compact ? 10 : 11;
        int themeH = compact ? 22 : 30;
        int accentH = compact ? 20 : 26;
        int rowH = compact ? 18 : 24;
        int rowGap = compact ? 2 : 3;
        int blockGap = compact ? 4 : 6;
        int previewBlock = compact ? 0 : 36 + 6;
        int dimBlock = compact ? 24 + 4 : 26 + 6;
        int sectionLabelH = compact ? 12 : 14;
        UiConfig.Accent[] accentValues = UiConfig.Accent.values();
        int accentCols = Math.min(4, accentValues.length);
        int accentRows = (accentValues.length + accentCols - 1) / accentCols;
        int accentBlockH = accentRows * accentH + (accentRows - 1) * rowGap;
        int contentH = (labelH + themeH + blockGap)
                + (labelH + accentBlockH + blockGap)
                + previewBlock
                + dimBlock
                + sectionLabelH + 2 * (rowH + rowGap)
                + sectionLabelH + 6 * (rowH + rowGap);
        appearanceMaxScroll = Math.max(0, contentH - viewH);
        appearanceScroll = Math.max(0, Math.min(appearanceMaxScroll, appearanceScroll));

        ctx.enableScissor(x, viewTop, x + w, viewBottom);
        setHitClip(x, viewTop, w, viewH);
        int cur = viewTop - appearanceScroll;
        int gap = 4;

        // Theme presets.
        ctx.drawText(textRenderer, "THEME", x, cur, UiTheme.FAINT, false);
        cur += labelH;
        UiConfig.Theme currentTheme = UiConfig.theme();
        UiConfig.Theme[] themes = UiConfig.Theme.values();
        int themeW = (w - gap) / 2;
        for (int i = 0; i < themes.length; i++) {
            UiConfig.Theme t = themes[i];
            int tx = x + i * (themeW + gap);
            int tw = i == themes.length - 1 ? w - i * (themeW + gap) : themeW;
            boolean sel = t == currentTheme;
            boolean hov = hovered(mouseX, mouseY, tx, cur, tw, themeH);
            int bg = sel ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG);
            int border = sel ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
            UiDraw.panel(ctx, tx, cur, tw, themeH, bg, border, 6);
            UiDraw.circle(ctx, tx + 10, cur + (compact ? themeH / 2 : 11), 3, sel ? UiTheme.accent() : UiTheme.MUTED);
            if (compact) {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, t.label, tw - 22), tx + 17,
                        cur + (themeH - 8) / 2, sel ? UiTheme.TEXT : UiTheme.MUTED, false);
            } else {
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, t.label, tw - 22), tx + 17,
                        cur + 5, sel ? UiTheme.TEXT : UiTheme.MUTED, false);
                ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, t.detail, tw - 22), tx + 17,
                        cur + 16, UiTheme.FAINT, false);
            }
            registerHit(tx, cur, tw, themeH, () -> {
                UiConfig.setTheme(t);
                UiState.notice("Theme set to " + t.label + ".", false);
            });
        }
        cur += themeH + blockGap;

        // Accent colours.
        ctx.drawText(textRenderer, "ACCENT", x, cur, UiTheme.FAINT, false);
        cur += labelH;
        UiConfig.Accent current = UiConfig.accent();
        UiConfig.Accent[] all = accentValues;
        int tileW = (w - gap * (accentCols - 1)) / accentCols;
        for (int i = 0; i < all.length; i++) {
            UiConfig.Accent a = all[i];
            int col = i % accentCols;
            int row = i / accentCols;
            int tx = x + col * (tileW + gap);
            int ty = cur + row * (accentH + rowGap);
            boolean sel = a == current;
            boolean hov = hovered(mouseX, mouseY, tx, ty, tileW, accentH);
            int bg = sel ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG);
            int border = sel ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
            UiDraw.panel(ctx, tx, ty, tileW, accentH, bg, border, 6);
            UiDraw.circle(ctx, tx + 10, ty + accentH / 2, 3, a.color);
            String label = tileW >= 88 ? a.label : a.shortLabel;
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, label, tileW - 22), tx + 17,
                    ty + (accentH - 8) / 2, sel ? UiTheme.TEXT : UiTheme.MUTED, false);
            registerHit(tx, ty, tileW, accentH, () -> {
                UiConfig.setAccent(a);
                UiState.notice("Accent set to " + a.label + ".", false);
            });
        }
        cur += accentBlockH + blockGap;

        if (!compact) {
            int previewH = 36;
            UiDraw.panel(ctx, x, cur, w, previewH, UiTheme.INPUT_BG, UiTheme.BORDER, 8);
            UiDraw.mockPreview(ctx, x + 4, cur + 3, w - 8, previewH - 6);
            cur += previewH + 6;
        }

        // Backdrop dim slider.
        ctx.drawText(textRenderer, "Backdrop dim", x, cur, UiTheme.TEXT, false);
        String pct = UiConfig.dim() + "%";
        ctx.drawText(textRenderer, pct, x + w - textRenderer.getWidth(pct), cur, UiTheme.accentBright(), false);
        int trackX = x + 4;
        int trackW = w - 8;
        int trackY = cur + 12;
        boolean sliderVisible = cur >= viewTop && cur + 26 <= viewBottom;
        if (sliderVisible) {
            dimSliderX = trackX;
            dimSliderY = trackY - 5;
            dimSliderW = trackW;
        }
        float p = (UiConfig.dim() - 30) / 60f;
        UiDraw.slider(ctx, trackX, trackY, trackW, p,
                sliderVisible && hovered(mouseX, mouseY, trackX, trackY - 5, trackW, 18));
        cur += compact ? 24 + 4 : 26 + 6;

        ctx.drawText(textRenderer, "INTERFACE", x, cur + (compact ? 2 : 4), UiTheme.FAINT, false);
        cur += sectionLabelH;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Frosted blur",
                compact ? "" : "Blur the world behind glass menus", UiConfig.blur(), true, () -> {
                    UiConfig.setBlur(!UiConfig.blur());
                    UiState.notice(UiConfig.blur() ? "Backdrop blur on." : "Backdrop blur off.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Rounded panels",
                compact ? "" : "Soft corners on cards and buttons", UiConfig.rounded(), true, () -> {
                    UiConfig.setRounded(!UiConfig.rounded());
                    UiState.notice(UiConfig.rounded() ? "Rounded panels on." : "Square panels on.", false);
                });
        cur += rowH + rowGap;

        ctx.drawText(textRenderer, "HUD WIDGETS", x, cur + (compact ? 2 : 4), UiTheme.FAINT, false);
        cur += sectionLabelH;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "In-game HUD",
                compact ? "" : "Mono glass widgets in worlds", UiConfig.hud(), true, () -> {
                    UiConfig.setHud(!UiConfig.hud());
                    UiState.notice(UiConfig.hud() ? "In-game HUD on." : "In-game HUD off.", false);
                });
        cur += rowH + rowGap;
        boolean hudOn = UiConfig.hud();
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "HUD on the right",
                compact ? "" : "Move the widget stack to the right", UiConfig.hudRight(), hudOn, () -> {
                    UiConfig.setHudRight(!UiConfig.hudRight());
                    UiState.notice(UiConfig.hudRight() ? "HUD moved to the right." : "HUD moved to the left.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Show FPS",
                compact ? "" : "Frame-rate counter", UiConfig.hudFps(), hudOn, () -> {
                    UiConfig.setHudFps(!flagOn(Store.data.uiHudFps));
                    UiState.notice(flagOn(Store.data.uiHudFps) ? "FPS widget on." : "FPS widget off.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Show coordinates",
                compact ? "" : "Current XYZ position", UiConfig.hudCoords(), hudOn, () -> {
                    UiConfig.setHudCoords(!flagOn(Store.data.uiHudCoords));
                    UiState.notice(flagOn(Store.data.uiHudCoords) ? "Coordinates widget on." : "Coordinates widget off.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Show ping",
                compact ? "" : "Server latency in milliseconds", UiConfig.hudPing(), hudOn, () -> {
                    UiConfig.setHudPing(!flagOn(Store.data.uiHudPing));
                    UiState.notice(flagOn(Store.data.uiHudPing) ? "Ping widget on." : "Ping widget off.", false);
                });
        cur += rowH + rowGap;
        uiToggleRow(ctx, mouseX, mouseY, x, cur, w, rowH, "Keystrokes",
                compact ? "" : "WASD, jump and key display", UiConfig.hudKeys(), hudOn, () -> {
                    UiConfig.setHudKeys(!flagOn(Store.data.uiHudKeys));
                    UiState.notice(flagOn(Store.data.uiHudKeys) ? "Keystrokes widget on." : "Keystrokes widget off.", false);
                });

        ctx.disableScissor();
        clearHitClip();

        if (appearanceMaxScroll > 0) {
            int sbX = x + w - 3;
            int sbY = viewTop;
            UiDraw.roundRect(ctx, sbX, sbY, 3, viewH, 1, 0x26000000);
            int thumbH = Math.max(14, Math.round(viewH * (viewH / (float) contentH)));
            int thumbY = sbY + Math.round((viewH - thumbH) * (appearanceScroll / (float) appearanceMaxScroll));
            UiDraw.roundRect(ctx, sbX, thumbY, 3, thumbH, 1, UiTheme.accent());
        }

        uiButton(ctx, mouseX, mouseY, x, replayY, w, replayH, "Replay introduction", UiDraw.Style.SECONDARY, true, () -> {
            if (client != null) client.setScreen(new MonoIntroScreen(this));
        });
    }

    private static boolean flagOn(Boolean value) {
        return value == null || value;
    }

    private void renderBoost(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, int bottom) {
        boolean compact = h < 200;
        boolean available = BoostBridge.available();
        int cardPad = compact ? 8 : 10;
        int titleH = 11;
        List<String> desc = UiDraw.wrap(textRenderer,
                available ? "High-distance FPS preset. Applies tuned video settings and remembers your originals."
                        : "Mono Optimise isn't loaded in this instance, so the preset is unavailable.",
                w - 20);
        if (desc.size() > 2) desc = new ArrayList<>(desc.subList(0, 2));
        int btnH = compact ? 18 : 21;
        int cardH = cardPad + titleH + 3 + desc.size() * 10 + 5 + btnH + cardPad;
        UiDraw.panel(ctx, x, y, w, cardH, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        UiDraw.roundRect(ctx, x + 2, y + 10, 2, cardH - 20, 1, UiTheme.accent());
        UiDraw.icon(ctx, "bolt", x + 10, y + cardPad + 1, UiTheme.accentBright());
        ctx.drawText(textRenderer, "Mono Boost", x + 24, y + cardPad + 1, UiTheme.TEXT, false);
        String state = available ? "READY" : "OFFLINE";
        int cw = UiDraw.chipWidth(textRenderer, state);
        if (w > 190) {
            UiDraw.chip(ctx, textRenderer, x + w - cw - 8, y + cardPad - 1, state,
                    available ? UiTheme.accentBright() : UiTheme.FAINT,
                    available ? UiTheme.accentSoft() : UiTheme.INPUT_BG,
                    available ? UiTheme.accentBorder() : UiTheme.BORDER);
        }
        int cur = y + cardPad + titleH + 3;
        for (String line : desc) {
            ctx.drawText(textRenderer, line, x + 10, cur, UiTheme.MUTED, false);
            cur += 10;
        }
        cur += 2;
        int bw = (w - 25) / 2;
        uiButton(ctx, mouseX, mouseY, x + 10, cur, bw, btnH, "Apply boost", UiDraw.Style.PRIMARY, available, () -> applyBoost(true));
        uiButton(ctx, mouseX, mouseY, x + 15 + bw, cur, w - 15 - bw - 10, btnH, "Restore", UiDraw.Style.SECONDARY, available, () -> applyBoost(false));

        int statsY = y + cardH + 6;
        int statH = compact ? 28 : 32;
        if (statsY + statH <= bottom) {
            var opts = MinecraftClient.getInstance().options;
            String[][] stats = {
                    {"RENDER", String.valueOf(opts.getViewDistance().getValue())},
                    {"SIM", String.valueOf(opts.getSimulationDistance().getValue())},
                    {"MAX FPS", String.valueOf(opts.getMaxFps().getValue())}
            };
            int gap = 4;
            int tileW = (w - gap * 2) / 3;
            for (int i = 0; i < stats.length; i++) {
                int tx = x + i * (tileW + gap);
                UiDraw.panel(ctx, tx, statsY, tileW, statH, UiTheme.CARD_BG, UiTheme.BORDER, 6);
                ctx.drawText(textRenderer, stats[i][0], tx + 7, statsY + 5, UiTheme.FAINT, false);
                ctx.drawText(textRenderer, stats[i][1], tx + 7, statsY + 15, UiTheme.TEXT, false);
            }
        }

        int acY = statsY + statH + 7;
        if (acY + 24 <= bottom) renderAccountBlock(ctx, mouseX, mouseY, x, acY, w, bottom - acY);
    }

    private void renderAccountBlock(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int availH) {
        ctx.drawText(textRenderer, "ACCOUNT", x, y, UiTheme.FAINT, false);
        int ry = y + 12;
        String user = Store.data.username;
        String mc = Store.data.minecraftName != null && !Store.data.minecraftName.isBlank() ? Store.data.minecraftName : user;
        String backend = Store.data.backendUrl == null ? "" : Store.data.backendUrl.replaceFirst("^https?://", "");
        int logoutW = 52;
        int logoutH = 18;
        if (user == null || user.isBlank()) {
            List<String> lines = UiDraw.wrap(textRenderer,
                    "Sign in with Google in Mono Launcher, then relaunch to connect friends and hosting.", w);
            int ly = ry;
            for (int i = 0; i < Math.min(2, lines.size()) && ly + 8 <= y + availH; i++) {
                ctx.drawText(textRenderer, lines.get(i), x, ly, UiTheme.MUTED, false);
                ly += 10;
            }
            return;
        }
        int logoutY = ry - 4;
        boolean confirm = System.currentTimeMillis() < logoutConfirmUntil;
        ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, user, w - logoutW - 8), x, ry, UiTheme.TEXT, false);
        uiButton(ctx, mouseX, mouseY, x + w - logoutW, logoutY, logoutW, logoutH, confirm ? "Sure?" : "Log out",
                confirm ? UiDraw.Style.DANGER : UiDraw.Style.SECONDARY, true, this::logout);
        ry += 11;
        if (ry + 8 <= y + availH) {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, "Minecraft · " + mc, w), x, ry, UiTheme.MUTED, false);
            ry += 10;
        }
        if (ry + 8 <= y + availH) {
            ctx.drawText(textRenderer, UiDraw.truncate(textRenderer, backend, w), x, ry, UiTheme.FAINT, false);
        }
    }
}
