package dev.friendsmod.ui;

import dev.friendsmod.Api;
import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;
import org.lwjgl.util.tinyfd.TinyFileDialogs;

import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class MonoSkinPage implements MonoPage {
    private final MonoScreen host;
    private TextRenderer tr() { return host.font(); }
    private final MonoInput skinPathInput = new MonoInput(MonoInput.TEXT, "Paste skin .png path...", 512);
    private final MonoInput capePathInput = new MonoInput(MonoInput.TEXT, "Paste cape .png path...", 512);

    private boolean active = false;
    private int lookMode = 0;
    private boolean avatarBack = false;
    private boolean skinSaving = false;
    private boolean skinRemoving = false;
    private boolean skinDialogOpening = false;
    private byte[] skinPendingBytes;
    private String skinPendingModel = "classic";
    private String skinPendingName;
    private Identifier skinPendingTexture;
    private long skinRemoveConfirmUntil = 0;
    private String skinMessage = "";
    private boolean skinMessageError = false;
    private boolean capeSaving = false;
    private boolean capeRemoving = false;
    private boolean capeDialogOpen = false;
    private byte[] capePendingBytes;
    private String capePendingName;
    private Identifier capePendingTexture;
    private long capeRemoveConfirmUntil = 0;
    private String capeMessage = "";
    private boolean capeMessageError = false;

    MonoSkinPage(MonoScreen host) {
        this.host = host;
        skinPathInput.onSubmit = this::submitSkinPath;
        capePathInput.onSubmit = this::submitCapePath;
        skinPendingModel = SkinManager.localModel();
    }

    @Override public String title() { return "Skin"; }
    @Override public String subtitle() { return "Skin & cape studio"; }
    @Override public String searchPlaceholder() { return "Drop a PNG here..."; }

    @Override
    public List<MonoInput> inputs() {
        return List.of(lookMode == 1 ? capePathInput : skinPathInput);
    }

    @Override
    public void onActivated() {
        active = true;
        resetLookEditor();
    }

    @Override
    public void onDeactivated() {
        active = false;
        resetLookEditor();
        host.blurFields();
    }

    @Override
    public void onScreenClosed() {
        active = false;
    }

    private void setSkinMessage(String message, boolean error) {
        skinMessage = message == null ? "" : message;
        skinMessageError = error;
    }

    private void setCapeMessage(String message, boolean error) {
        capeMessage = message == null ? "" : message;
        capeMessageError = error;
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
        host.blurFields();
    }

    @Override
    public void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w) {
        int cx = x;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "Skin", lookMode == 0, () -> setLookMode(0)) + 4;
        host.chip(ctx, mouseX, mouseY, cx, y, "Cape", lookMode == 1, () -> setLookMode(1));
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
                chosen = TinyFileDialogs.tinyfd_openFileDialog("Mono - choose a 64x64 skin PNG", "", null, null, false);
            } catch (Throwable ignored) { }
            final String picked = chosen;
            MonoUtil.runOnClient(() -> {
                skinDialogOpening = false;
                if (!active || lookMode != 0) return;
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

    private void pickCapeFile() {
        if (capeSaving || capeRemoving || capeDialogOpen) return;
        capeDialogOpen = true;
        setCapeMessage("Opening file picker...", false);
        Thread t = new Thread(() -> {
            String chosen = null;
            try {
                chosen = TinyFileDialogs.tinyfd_openFileDialog("Mono - choose a 64x32 cape PNG", "", null, null, false);
            } catch (Throwable ignored) { }
            final String picked = chosen;
            MonoUtil.runOnClient(() -> {
                capeDialogOpen = false;
                if (!active || lookMode != 1) return;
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

    private void applySkinPath(Path path) {
        try {
            byte[] bytes = SkinManager.readSkinFile(path);
            Identifier preview = SkinManager.previewTexture(bytes, skinPendingModel);
            if (preview == null) throw new IllegalArgumentException("Could not open that skin image.");
            skinPendingBytes = bytes;
            skinPendingName = path.getFileName() != null ? path.getFileName().toString() : path.toString();
            skinPendingTexture = preview;
            skinRemoveConfirmUntil = 0;
            setSkinMessage("Previewing " + skinPendingName + " (" + MonoUtil.humanSize(bytes.length) + "). Save look to apply.", false);
        } catch (IllegalArgumentException e) {
            String message = e.getMessage() != null ? e.getMessage() : "That file isn't a valid skin.";
            setSkinMessage(message, true);
            UiState.notice(message, true);
        }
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
            setCapeMessage("Previewing " + capePendingName + " (" + MonoUtil.humanSize(bytes.length) + "). Save cape to apply.", false);
        } catch (IllegalArgumentException e) {
            String message = e.getMessage() != null ? e.getMessage() : "That file isn't a valid cape.";
            setCapeMessage(message, true);
            UiState.notice(message, true);
        }
    }

    @Override
    public void filesDropped(List<Path> paths) {
        if (!active || paths == null || paths.isEmpty()) return;
        Path firstPng = null;
        for (Path p : paths) {
            if (p == null) continue;
            String n = p.getFileName() != null ? p.getFileName().toString().toLowerCase(Locale.ROOT) : "";
            if (n.endsWith(".png")) {
                firstPng = p;
                break;
            }
        }
        Path chosen = firstPng != null ? firstPng : paths.get(0);
        if (chosen == null) return;
        if (lookMode == 1) applyCapePath(chosen);
        else applySkinPath(chosen);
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
        SkinManager.uploadSkin(payload, model).whenComplete((result, err) -> MonoUtil.runOnClient(() -> {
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
        }));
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
        SkinManager.removeSkin().whenComplete((result, err) -> MonoUtil.runOnClient(() -> {
            skinRemoving = false;
            if (err != null) {
                String message = Api.describe(err);
                setSkinMessage(message, true);
                UiState.notice(message, true);
                return;
            }
            finishSkinRemoval("Custom skin removed. Default avatar restored.");
        }));
    }

    private void finishSkinRemoval(String notice) {
        SkinManager.clearLocalSkin();
        finishSkinEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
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
        SkinManager.uploadCape(payload).whenComplete((result, err) -> MonoUtil.runOnClient(() -> {
            capeSaving = false;
            if (err != null) {
                String message = Api.describe(err);
                setCapeMessage(message, true);
                UiState.notice(message, true);
                return;
            }
            applyCapeLocally(payload, "Cape updated! It's now on your Mono avatar.");
        }));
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
        SkinManager.removeCape().whenComplete((result, err) -> MonoUtil.runOnClient(() -> {
            capeRemoving = false;
            if (err != null) {
                String message = Api.describe(err);
                setCapeMessage(message, true);
                UiState.notice(message, true);
                return;
            }
            finishCapeRemoval("Custom cape removed.");
        }));
    }

    private void finishCapeRemoval(String notice) {
        SkinManager.clearLocalCape();
        finishCapeEdit();
        Social.refreshNow();
        UiState.notice(notice, false);
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean capeMode = lookMode == 1;
        int stageW = Math.max(110, Math.min(176, Math.round(w * 0.36f)));
        int gap = 10;
        int pw = w - stageW - gap;
        boolean compact = h < 245 || pw < 220;

        MonoDraw.panel(ctx, x, y, stageW, h, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        MonoDraw.roundRect(ctx, x + 2, y + 10, 2, h - 20, 1, UiTheme.accent());
        int sp = compact ? 7 : 10;
        String viewLabel = avatarBack ? "BACK" : "FRONT";
        int viewW = MonoFont.width(tr(), viewLabel, MonoFont.SMALL);
        String stageLabel = compact ? "PREVIEW" : (capeMode ? "CAPE PREVIEW" : "LIVE PREVIEW");
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), stageLabel, Math.max(18, stageW - sp * 2 - viewW - 4), MonoFont.SMALL), x + sp, y + sp, UiTheme.FAINT, false, MonoFont.SMALL);
        MonoFont.draw(ctx, tr(), viewLabel, x + stageW - sp - viewW, y + sp, UiTheme.MUTED, false, MonoFont.SMALL);

        int viewBtnH = compact ? 17 : 20;
        int viewBtnW = (stageW - sp * 2 - 4) / 2;
        int viewBtnY = y + h - sp - viewBtnH;
        int areaTop = y + sp + (compact ? 11 : 14);
        int areaBottom = viewBtnY - (compact ? 5 : 8);
        int areaH = Math.max(20, areaBottom - areaTop);

        SkinManager.Preview localPreview = SkinManager.localPreview();
        Identifier previewTexture;
        if (skinPendingTexture != null) previewTexture = skinPendingTexture;
        else if (localPreview != null) previewTexture = localPreview.texture();
        else previewTexture = SkinManager.defaultPreview(skinPendingModel).texture();
        Identifier capeTexture = capePendingTexture != null ? capePendingTexture : SkinManager.displayCapeTexture();

        float dollScale = Math.min((stageW - (compact ? 16 : 26)) / 16f, (areaH - (compact ? 6 : 12)) / 32f);
        dollScale = Math.max(0.85f, Math.min(dollScale, 4.2f));
        int dollW = Math.round(16 * dollScale);
        int dollH = Math.round(32 * dollScale);
        int cx = x + stageW / 2;
        int dx = cx - dollW / 2;
        int dy = areaTop + (areaH - dollH) / 2;
        int glowR = Math.min(stageW / 2 - (compact ? 4 : 10), Math.round(dollH * 0.52f));
        if (glowR > 0) MonoDraw.circle(ctx, cx, dy + dollH / 2 - 4, glowR, UiTheme.withAlpha(UiTheme.accent(), compact ? 20 : 24));
        MonoDraw.roundRect(ctx, dx - (compact ? 2 : 4), dy + dollH - 3, dollW + (compact ? 4 : 8), compact ? 5 : 6, 3, 0x66000000);
        MonoDraw.playerDoll(ctx, previewTexture, skinPendingModel, capeTexture, avatarBack, dx, dy, dollScale);
        host.hit(x + 4, areaTop, stageW - 8, areaH, () -> avatarBack = !avatarBack);

        host.button(ctx, mouseX, mouseY, x + sp, viewBtnY, viewBtnW, viewBtnH, "Front",
                !avatarBack ? MonoDraw.Style.PRIMARY : MonoDraw.Style.SECONDARY, true, () -> avatarBack = false);
        host.button(ctx, mouseX, mouseY, x + sp + viewBtnW + 4, viewBtnY, viewBtnW, viewBtnH, "Back",
                avatarBack ? MonoDraw.Style.PRIMARY : MonoDraw.Style.SECONDARY, true, () -> avatarBack = true);

        int px = x + stageW + gap;
        MonoDraw.panel(ctx, px, y, pw, h, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        int cp = compact ? 6 : 9;
        int ix = px + cp;
        int iw = pw - cp * 2;
        boolean busy = skinSaving || skinRemoving || capeSaving || capeRemoving;
        int controlH = compact ? 16 : 20;
        int labelH = compact ? 10 : 11;
        int gapAfter = compact ? 3 : 5;
        int inputH = compact ? 16 : 19;
        int segGap = 4;
        int half = (iw - segGap) / 2;
        int ry = y + cp;

        if (!capeMode) {
            MonoFont.draw(ctx, tr(), "ARM MODEL", ix, ry, UiTheme.FAINT, false, MonoFont.SMALL);
            ry += labelH;
            boolean classic = "classic".equals(skinPendingModel);
            host.button(ctx, mouseX, mouseY, ix, ry, half, controlH, "Classic",
                    classic ? MonoDraw.Style.PRIMARY : MonoDraw.Style.SECONDARY, !busy, () -> setSkinModel("classic"));
            host.button(ctx, mouseX, mouseY, ix + half + segGap, ry, iw - half - segGap, controlH, "Slim",
                    !classic ? MonoDraw.Style.PRIMARY : MonoDraw.Style.SECONDARY, !busy, () -> setSkinModel("slim"));
            ry += controlH + gapAfter;
        }

        MonoFont.draw(ctx, tr(), capeMode ? "CAPE FILE" : "SKIN FILE", ix, ry, UiTheme.FAINT, false, MonoFont.SMALL);
        ry += labelH;
        boolean confirmingRemove = System.currentTimeMillis() < (capeMode ? capeRemoveConfirmUntil : skinRemoveConfirmUntil);
        boolean canRemove = !busy && (capeMode
                ? (SkinManager.hasLocalCustomCape() || capePendingBytes != null || Social.loggedIn())
                : (SkinManager.hasLocalCustom() || skinPendingBytes != null || Social.loggedIn()));
        String removeLabel = confirmingRemove ? "Sure?" : "Remove";
        int removeW = Math.min(iw / 2, Math.max(44, MonoFont.width(tr(), removeLabel, MonoFont.SEMIBOLD) + 14));
        int chooseW = iw - removeW - 4;
        host.button(ctx, mouseX, mouseY, ix, ry, chooseW, controlH, "Choose PNG", MonoDraw.Style.SECONDARY,
                !busy && !(capeMode ? capeDialogOpen : skinDialogOpening), capeMode ? this::pickCapeFile : this::pickSkinFile);
        host.button(ctx, mouseX, mouseY, ix + chooseW + 4, ry, removeW, controlH, removeLabel,
                confirmingRemove ? MonoDraw.Style.DANGER : MonoDraw.Style.SECONDARY, canRemove,
                capeMode ? this::removeCape : this::removeSkin);
        ry += controlH + gapAfter;

        int useW = 38;
        MonoInput pathInput = capeMode ? capePathInput : skinPathInput;
        host.drawInput(ctx, pathInput, ix, ry, Math.max(24, iw - useW - 4), inputH, mouseX, mouseY);
        host.button(ctx, mouseX, mouseY, ix + iw - useW, ry, useW, inputH, "Use", MonoDraw.Style.SECONDARY,
                !busy, capeMode ? this::submitCapePath : this::submitSkinPath);
        ry += inputH + gapAfter;

        int saveH = compact ? 18 : 23;
        int saveY = y + h - cp - saveH;
        int availMsg = Math.max(0, (saveY - gapAfter) - ry);
        int msgH = Math.min(availMsg, compact ? 44 : 82);
        int msgY = ry + Math.max(0, (availMsg - msgH) / 2);
        if (msgH >= 14) {
            MonoDraw.panel(ctx, ix, msgY, iw, msgH, UiTheme.INPUT_BG, UiTheme.BORDER, 7);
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
                secondary = MonoUtil.humanSize(pendingBytes.length) + " · Save to apply";
            } else if (capeMode ? SkinManager.hasLocalCustomCape() : SkinManager.hasLocalCustom()) {
                primary = capeMode ? "Custom cape active" : "Custom skin active";
                primaryColor = UiTheme.TEXT;
                secondary = capeMode ? "Drop a 64x32 PNG to replace it" : "Drop a 64x64 PNG to replace it";
            } else if (capeMode) {
                primary = "No cape equipped";
                primaryColor = UiTheme.TEXT;
                secondary = "Drop a 64x32 PNG or choose one";
            } else {
                primary = "Default skin";
                primaryColor = UiTheme.TEXT;
                secondary = "Drop a 64x64 PNG or choose one";
            }
            int textX = ix + 21;
            int textW = Math.max(20, iw - 28);
            int step = compact ? 9 : 10;
            int maxLines = Math.max(1, (msgH - (compact ? 6 : 8)) / step);
            List<String> lines = new ArrayList<>();
            List<Integer> colors = new ArrayList<>();
            if (primary != null && !primary.isEmpty()) {
                for (String line : MonoDraw.wrap(tr(), primary, textW)) {
                    if (lines.size() >= maxLines) break;
                    lines.add(line);
                    colors.add(primaryColor);
                }
            }
            if (secondary != null && !secondary.isEmpty()) {
                for (String line : MonoDraw.wrap(tr(), secondary, textW)) {
                    if (lines.size() >= maxLines) break;
                    lines.add(line);
                    colors.add(UiTheme.MUTED);
                }
            }
            int linesH = lines.isEmpty() ? 0 : lines.size() * step - 1;
            int textY = msgY + Math.max(3, (msgH - linesH) / 2);
            MonoDraw.icon(ctx, tr(), capeMode ? "cape" : "upload", ix + 7, textY, messageError ? UiTheme.DANGER : UiTheme.accentBright(), MonoFont.ICONS);
            for (int i = 0; i < lines.size(); i++) {
                MonoFont.draw(ctx, tr(), lines.get(i), textX, textY + i * step, colors.get(i), false, MonoFont.MEDIUM);
            }
        }

        int backW = compact ? 48 : 56;
        int saveW = Math.max(40, iw - backW - 5);
        String saveLabel;
        if (capeMode) saveLabel = capeSaving ? "Saving..." : (capeRemoving ? "Removing..." : "Save cape");
        else saveLabel = skinSaving ? "Saving..." : (skinRemoving ? "Removing..." : "Save look");
        boolean canSave = capeMode
                ? (!busy && capePendingBytes != null)
                : (!busy && (skinPendingBytes != null
                        || (SkinManager.hasLocalCustom() && !skinPendingModel.equals(SkinManager.localModel()))));
        host.button(ctx, mouseX, mouseY, ix, saveY, saveW, saveH, saveLabel, MonoDraw.Style.PRIMARY,
                canSave, capeMode ? this::saveCape : this::saveSkin);
        host.button(ctx, mouseX, mouseY, ix + saveW + 5, saveY, backW, saveH, "Done",
                MonoDraw.Style.SECONDARY, !busy, () -> host.navigate(0));
    }
}
