package dev.friendsmod.ui;

import dev.friendsmod.Api;
import dev.friendsmod.Hosting;
import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import dev.friendsmod.Store;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

import java.util.ArrayList;
import java.util.List;

final class MonoHomePage implements MonoPage {
    private final MonoScreen host;
    private TextRenderer tr() { return host.font(); }
    private final MonoInput addInput = new MonoInput(MonoInput.NAME, "Add friend by Mono username", 24);
    private int filter = 0;
    private int scroll = 0;
    private int maxScroll = 0;
    private boolean addOpen = false;

    MonoHomePage(MonoScreen host) {
        this.host = host;
        addInput.onSubmit = this::submitAdd;
    }

    @Override public String title() { return "Home"; }
    @Override public String subtitle() { return "Your Mono space"; }
    @Override public String searchPlaceholder() { return "Search friends..."; }

    @Override
    public List<MonoInput> inputs() {
        List<MonoInput> list = new ArrayList<>();
        if (addOpen) list.add(addInput);
        return list;
    }

    @Override
    public void onActivated() {
        scroll = 0;
    }

    @Override
    public void onDeactivated() {
        addOpen = false;
        addInput.clear();
        host.blurFields();
    }

    @Override
    public void onScreenClosed() {
        Store.save();
    }

    @Override
    public void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w) {
        int cx = x;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "All", filter == 0, () -> filter = 0) + 4;
        int online = (int) Social.friends().friends().stream().filter(Social.Friend::online).count();
        cx += host.chip(ctx, mouseX, mouseY, cx, y, online > 0 ? "Online · " + online : "Online", filter == 1, () -> filter = 1) + 4;
        int requests = Social.friends().incoming().size() + Social.friends().outgoing().size();
        host.chip(ctx, mouseX, mouseY, cx, y, requests > 0 ? "Requests · " + requests : "Requests", filter == 2, () -> filter = 2);
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        int h = bottom - y;
        boolean compact = h < 235;
        int heroH = compact ? 86 : 104;
        renderHero(ctx, mouseX, mouseY, x, y, w, heroH, compact);

        int sectionY = y + heroH + 6;
        int listTop = sectionY + 16;
        boolean signedIn = Social.loggedIn();
        List<Social.Friend> friends = MonoUtil.sortedFriends();
        List<String> incoming = Social.friends().incoming();
        List<String> outgoing = Social.friends().outgoing();
        String query = host.query();

        boolean showRequests = filter == 2;
        List<Social.Friend> shownFriends = new ArrayList<>();
        if (!showRequests) {
            for (Social.Friend f : friends) {
                if (filter == 1 && !f.online()) continue;
                if (!query.isEmpty()) {
                    String n = f.name() == null ? "" : f.name().toLowerCase();
                    String mc = f.minecraftName() == null ? "" : f.minecraftName().toLowerCase();
                    if (!n.contains(query) && !mc.contains(query)) continue;
                }
                shownFriends.add(f);
            }
        }
        List<String> shownIncoming = new ArrayList<>();
        List<String> shownOutgoing = new ArrayList<>();
        if (showRequests) {
            for (String req : incoming) {
                if (query.isEmpty() || (req != null && req.toLowerCase().contains(query))) shownIncoming.add(req);
            }
            for (String req : outgoing) {
                if (query.isEmpty() || (req != null && req.toLowerCase().contains(query))) shownOutgoing.add(req);
            }
        }

        String summary;
        if (!signedIn) summary = "";
        else if (!incoming.isEmpty()) summary = incoming.size() + (incoming.size() == 1 ? " request" : " requests") + " · " + friends.size() + " total";
        else summary = friends.size() + " friends";
        MonoFont.draw(ctx, tr(), "FRIENDS", x, sectionY + 4, UiTheme.FAINT, false, MonoFont.SMALL);
        int addW = 44;
        int addX = x + w - addW;
        if (signedIn) {
            int sumX = addX - 6 - MonoFont.width(tr(), summary, MonoFont.SMALL_REGULAR);
            if (sumX > x + 50) {
                String shown = MonoDraw.truncate(tr(), summary, addX - 6 - (x + 50));
                MonoFont.draw(ctx, tr(), shown, addX - 6 - MonoFont.width(tr(), shown, MonoFont.SMALL_REGULAR), sectionY + 4, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
            }
            boolean addHov = host.hoveredAt(mouseX, mouseY, addX, sectionY - 2, addW, 14);
            MonoDraw.button(ctx, tr(), addX, sectionY - 2, addW, 14, addOpen ? "Close" : "+ Add",
                    addOpen ? MonoDraw.Style.SECONDARY : MonoDraw.Style.GHOST, true, addHov);
            host.hit(addX, sectionY - 2, addW, 14, () -> {
                addOpen = !addOpen;
                if (addOpen) {
                    host.focusField(addInput);
                } else {
                    addInput.clear();
                }
                host.refreshInputs();
            });
        }

        if (addOpen) {
            int ih = compact ? 18 : 20;
            int rowY = listTop;
            int addBtnW = 42;
            host.drawInput(ctx, addInput, x, rowY, Math.max(40, w - addBtnW - 4), ih, mouseX, mouseY);
            host.button(ctx, mouseX, mouseY, x + w - addBtnW, rowY, addBtnW, ih, "Add",
                    MonoDraw.Style.PRIMARY, true, this::submitAdd);
            listTop = rowY + ih + 4;
        }

        int viewH = Math.max(0, bottom - listTop);
        if (viewH <= 0) {
            maxScroll = 0;
            return;
        }
        if (!signedIn) {
            maxScroll = 0;
            renderEmpty(ctx, mouseX, mouseY, x, listTop, w, Math.min(viewH, 54), "users",
                    "Not signed in", "Sign in with Google in Mono Launcher, then relaunch.", null, null);
            return;
        }
        if (Social.friends().friends().isEmpty() && incoming.isEmpty() && outgoing.isEmpty()) {
            maxScroll = 0;
            renderEmpty(ctx, mouseX, mouseY, x, listTop, w, Math.min(viewH, 54), "users",
                    "No friends yet", "Use + Add above to send a friend request.", null, null);
            return;
        }

        int rowH = compact ? 22 : 26;
        int gap = 3;
        int sectionH = 13;
        int contentH = 0;
        if (showRequests) {
            if (!shownIncoming.isEmpty()) contentH += sectionH + shownIncoming.size() * (rowH + gap);
            if (!shownOutgoing.isEmpty()) contentH += sectionH + shownOutgoing.size() * (rowH + gap);
            if (shownIncoming.isEmpty() && shownOutgoing.isEmpty()) contentH = 42;
        } else {
            contentH = shownFriends.isEmpty() ? 42 : shownFriends.size() * (rowH + gap);
        }
        maxScroll = Math.max(0, contentH - viewH);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        boolean scrollable = maxScroll > 0;
        int listW = w - (scrollable ? 5 : 0);

        ctx.enableScissor(x, listTop, x + w, bottom);
        setHitClip(x, listTop, w, viewH);
        int cur = listTop - scroll;
        if (showRequests) {
            if (!shownIncoming.isEmpty()) {
                MonoFont.draw(ctx, tr(), "INCOMING", x, cur + 2, UiTheme.accentBright(), false, MonoFont.SMALL);
                cur += sectionH;
                for (String req : shownIncoming) {
                    int ry = cur;
                    if (ry + rowH > listTop && ry < bottom) {
                        boolean interactive = ry >= listTop && ry + rowH <= bottom;
                        renderRequestRow(ctx, mouseX, mouseY, x, ry, listW, rowH, req, true, interactive);
                    }
                    cur += rowH + gap;
                }
            }
            if (!shownOutgoing.isEmpty()) {
                MonoFont.draw(ctx, tr(), "OUTGOING", x, cur + 2, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
                cur += sectionH;
                for (String req : shownOutgoing) {
                    int ry = cur;
                    if (ry + rowH > listTop && ry < bottom) {
                        boolean interactive = ry >= listTop && ry + rowH <= bottom;
                        renderRequestRow(ctx, mouseX, mouseY, x, ry, listW, rowH, req, false, interactive);
                    }
                    cur += rowH + gap;
                }
            }
            if (shownIncoming.isEmpty() && shownOutgoing.isEmpty()) {
                if (cur + 40 > listTop && cur < bottom) {
                    renderEmpty(ctx, mouseX, mouseY, x, cur, listW, Math.min(42, bottom - cur), "check",
                            "No pending requests", query.isEmpty() ? "You're all caught up." : "Nothing matches your search.", null, null);
                }
            }
        } else if (shownFriends.isEmpty()) {
            if (cur + 40 > listTop && cur < bottom) {
                String emptyMsg = query.isEmpty() ? "No friends online right now." : "No friends match your search.";
                renderEmpty(ctx, mouseX, mouseY, x, cur, listW, Math.min(42, bottom - cur), "users",
                        "Nothing here", emptyMsg, null, null);
            }
        } else {
            for (Social.Friend f : shownFriends) {
                int ry = cur;
                if (ry + rowH > listTop && ry < bottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= bottom;
                    renderFriendRow(ctx, mouseX, mouseY, x, ry, listW, rowH, f, interactive);
                }
                cur += rowH + gap;
            }
        }
        ctx.disableScissor();
        clearHitClip();

        if (scrollable) drawScrollbar(ctx, x + w - 3, listTop, viewH, contentH, scroll, maxScroll);
    }

    private void setHitClip(int x, int y, int w, int h) {
        host.clipHits(x, y, w, h);
    }

    private void clearHitClip() {
        host.clearClipHits();
    }

    private void drawScrollbar(DrawContext ctx, int x, int y, int viewH, int contentH, int scroll, int max) {
        MonoDraw.roundRect(ctx, x, y, 3, viewH, 1, 0x26000000);
        int thumbH = Math.max(14, Math.round(viewH * (viewH / (float) contentH)));
        int thumbY = y + Math.round((viewH - thumbH) * (scroll / (float) max));
        MonoDraw.roundRect(ctx, x, thumbY, 3, thumbH, 1, UiTheme.accent());
    }

    private void renderHero(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int heroH, boolean compact) {
        MonoDraw.panel(ctx, x, y, w, heroH, UiTheme.CARD_BG, UiTheme.BORDER, 10);
        MonoDraw.roundRect(ctx, x + 2, y + 10, 2, heroH - 20, 1, UiTheme.accent());

        int stageW = compact ? 54 : 70;
        int stageX = x + 9;
        int stageY = y + 8;
        int stageH = heroH - 16;
        boolean stageHov = host.hoveredAt(mouseX, mouseY, stageX, stageY, stageW, stageH);
        MonoDraw.panel(ctx, stageX, stageY, stageW, stageH,
                stageHov ? UiTheme.CARD_HOVER : UiTheme.INPUT_BG,
                stageHov ? UiTheme.accentBorder() : UiTheme.BORDER, 8);

        SkinManager.Preview preview = SkinManager.displayPreview();
        float dollScale = Math.min((stageW - (compact ? 8 : 14)) / 16f, (stageH - (compact ? 12 : 16)) / 32f);
        dollScale = Math.max(0.85f, Math.min(dollScale, 3.2f));
        int dollW = Math.round(16 * dollScale);
        int dollH = Math.round(32 * dollScale);
        int dcx = stageX + stageW / 2;
        int ddx = dcx - dollW / 2;
        int ddy = stageY + (stageH - dollH) / 2;
        MonoDraw.circle(ctx, dcx, stageY + stageH / 2, Math.min(stageW / 2 - 2, Math.round(dollH * 0.55f)),
                UiTheme.withAlpha(UiTheme.accent(), compact ? 16 : 20));
        MonoDraw.roundRect(ctx, ddx - 2, ddy + dollH - 3, dollW + 4, 5, 2, 0x55000000);
        MonoDraw.playerDoll(ctx, preview.texture(), preview.model(), SkinManager.displayCapeTexture(),
                false, ddx, ddy, dollScale);
        host.hit(stageX, stageY, stageW, stageH, () -> host.navigate(2));

        boolean signedIn = Social.loggedIn();
        String displayName = signedIn ? Social.username() : "Not signed in";
        if (displayName == null || displayName.isBlank()) displayName = signedIn ? "Mono player" : "Not signed in";
        String mcName = Store.data.minecraftName != null && !Store.data.minecraftName.isBlank()
                ? Store.data.minecraftName : displayName;
        int rx = stageX + stageW + (compact ? 9 : 12);
        int rw = x + w - 10 - rx;
        if (rw < 40) return;
        int top = y + (compact ? 7 : 9);
        MonoFont.draw(ctx, tr(), signedIn ? "YOUR PROFILE" : "MONO PLAYER", rx, top, UiTheme.FAINT, false, MonoFont.SMALL);

        String shownName = MonoDraw.truncate(tr(), displayName, rw, MonoFont.TITLE);
        int nameY = top + 10;
        MonoFont.draw(ctx, tr(), shownName, rx, nameY, signedIn ? UiTheme.TEXT : UiTheme.WARN, false, MonoFont.TITLE);

        int lineY = nameY + 14;
        String sub = signedIn ? "Minecraft · " + mcName : "Sign in with Google in Mono Launcher";
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), sub, rw, MonoFont.SMALL_REGULAR), rx, lineY, signedIn ? UiTheme.MUTED : UiTheme.WARN, false, MonoFont.SMALL_REGULAR);

        int statusY = lineY + 10;
        String status;
        int statusColor;
        if (!signedIn) {
            status = "Google account not connected";
            statusColor = UiTheme.WARN;
        } else if (Hosting.isHosting()) {
            status = "Hosting " + (Hosting.address() != null ? Hosting.address() : "world...");
            statusColor = UiTheme.accentBright();
        } else {
            boolean customSkin = SkinManager.hasLocalCustom();
            boolean customCape = SkinManager.displayCapeTexture() != null;
            String look = customSkin && customCape ? "Custom skin + cape"
                    : customSkin ? "Custom skin" : customCape ? "Custom cape" : "Default look";
            status = look + (Hosting.isJoining() ? " · joining a world" : " · ready to play");
            statusColor = UiTheme.MUTED;
        }
        int dotColor = signedIn ? (Hosting.isHosting() ? UiTheme.accentBright() : UiTheme.SUCCESS) : UiTheme.WARN;
        if (statusY + 8 <= y + heroH - (compact ? 24 : 28)) {
            MonoDraw.circle(ctx, rx + 3, statusY + 4, 2, dotColor);
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), status, Math.max(20, rw - 10), MonoFont.SMALL_REGULAR), rx + 9, statusY, statusColor, false, MonoFont.SMALL_REGULAR);
        }

        int btnH = compact ? 18 : 21;
        int btnY = y + heroH - btnH - (compact ? 6 : 8);
        int btnGap = 4;
        int baseW = Math.max(20, (rw - btnGap * 3) / 4);
        boolean hosting = Hosting.isHosting();
        String skinLabel = baseW >= 40 ? "Edit skin" : "Skin";
        host.button(ctx, mouseX, mouseY, rx, btnY, baseW, btnH, skinLabel,
                MonoDraw.Style.PRIMARY, true, () -> host.navigate(2));
        int hx = rx + baseW + btnGap;
        int rem = rw - baseW - btnGap * 3;
        int w1 = rem / 3;
        int w2 = rem / 3;
        int w3 = rem - w1 - w2;
        host.button(ctx, mouseX, mouseY, hx, btnY, w1, btnH, "Host",
                MonoDraw.Style.SECONDARY, signedIn && !hosting, () -> MonoUtil.host(false));
        hx += w1 + btnGap;
        host.button(ctx, mouseX, mouseY, hx, btnY, w2, btnH, "Offline",
                MonoDraw.Style.SECONDARY, signedIn && !hosting, () -> MonoUtil.host(true));
        hx += w2 + btnGap;
        host.button(ctx, mouseX, mouseY, hx, btnY, w3, btnH, "Unhost",
                MonoDraw.Style.SECONDARY, hosting, MonoUtil::unhost);
    }

    private void renderFriendRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int rowW, int rowH,
                                 Social.Friend f, boolean interactive) {
        boolean hov = interactive && host.hoveredAt(mouseX, mouseY, x, y, rowW, rowH);
        int border = f.online() ? (hov ? UiTheme.accentBorder() : UiTheme.BORDER) : UiTheme.BORDER;
        MonoDraw.panel(ctx, x, y, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG, border, 6);
        int face = Math.max(14, Math.min(rowH - 6, 19));
        int fx = x + 5;
        int fy = y + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(MonoUtil.lookupName(f));
        MonoDraw.playerFace(ctx, tr(), preview.texture(), fx, fy, face, MonoUtil.initialOf(f.name()),
                UiTheme.INPUT_BG, f.online() ? UiTheme.accentBorder() : UiTheme.BORDER, UiTheme.accentBright());
        MonoDraw.circle(ctx, fx + face - 2, fy + face - 2, 3, UiTheme.INPUT_BG);
        MonoDraw.circle(ctx, fx + face - 2, fy + face - 2, 2, f.online() ? UiTheme.SUCCESS : UiTheme.FAINT);

        int bh = Math.min(16, rowH - 8);
        int by = y + (rowH - bh) / 2;
        boolean canJoin = MonoUtil.canJoin(f);
        int dmW = 26;
        int joinW = 32;
        int dmX = canJoin ? x + rowW - 5 - joinW - 3 - dmW : x + rowW - 5 - dmW;
        int joinX = canJoin ? x + rowW - 5 - joinW : -1;
        int textX = fx + face + 6;
        String label = f.name();
        String subtitle = MonoUtil.friendSubtitle(f);
        int textW = Math.max(16, dmX - textX - 5);
        if (rowH >= 24) {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), label, textW, MonoFont.SEMIBOLD), textX, y + 4, f.online() ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.SEMIBOLD);
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), subtitle, textW, MonoFont.SMALL_REGULAR), textX, y + 14, canJoin ? UiTheme.accentBright() : UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), label, textW, MonoFont.SEMIBOLD), textX, y + (rowH - 8) / 2, f.online() ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.SEMIBOLD);
        }
        String fname = f.name();
        if (interactive) {
            host.hit(x, y, rowW, rowH, () -> host.openDm(fname));
        }
        host.button(ctx, mouseX, mouseY, dmX, by, dmW, bh, "DM", MonoDraw.Style.SECONDARY, true, () -> host.openDm(fname));
        if (canJoin) {
            host.button(ctx, mouseX, mouseY, joinX, by, joinW, bh, "Join", MonoDraw.Style.PRIMARY, true, () -> MonoUtil.join(fname));
        }
    }

    private void renderRequestRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int rowW, int rowH,
                                  String req, boolean incoming, boolean interactive) {
        boolean hov = interactive && host.hoveredAt(mouseX, mouseY, x, y, rowW, rowH);
        MonoDraw.panel(ctx, x, y, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG,
                incoming ? UiTheme.accentBorder() : UiTheme.BORDER, 6);
        int face = Math.max(14, Math.min(rowH - 6, 19));
        int fx = x + 5;
        int fy = y + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(req);
        MonoDraw.playerFace(ctx, tr(), preview.texture(), fx, fy, face, MonoUtil.initialOf(req),
                UiTheme.INPUT_BG, UiTheme.BORDER, incoming ? UiTheme.accentBright() : UiTheme.MUTED);
        int bh = Math.min(16, rowH - 8);
        int by = y + (rowH - bh) / 2;
        if (incoming) {
            int acceptW = 42;
            int declineW = 16;
            int acceptX = x + rowW - 5 - acceptW;
            int declineX = acceptX - 4 - declineW;
            int textX = fx + face + 6;
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), req, Math.max(14, declineX - textX - 4), MonoFont.SEMIBOLD), textX, y + (rowH - 8) / 2, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            String name = req;
            host.button(ctx, mouseX, mouseY, acceptX, by, acceptW, bh, "Accept", MonoDraw.Style.PRIMARY, true,
                    interactive ? () -> acceptFriend(name) : () -> { });
            host.button(ctx, mouseX, mouseY, declineX, by, declineW, bh, "x", MonoDraw.Style.GHOST, true,
                    interactive ? () -> declineRequest(name) : () -> { });
        } else {
            int cancelW = 46;
            int cancelX = x + rowW - 5 - cancelW;
            int textX = fx + face + 6;
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), req, Math.max(14, cancelX - textX - 4), MonoFont.MEDIUM), textX, y + (rowH - 8) / 2, UiTheme.MUTED, false, MonoFont.MEDIUM);
            String name = req;
            host.button(ctx, mouseX, mouseY, cancelX, by, cancelW, bh, "Cancel", MonoDraw.Style.SECONDARY, true,
                    interactive ? () -> cancelRequest(name) : () -> { });
        }
    }

    private void renderEmpty(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, String icon,
                             String title, String subtitle, String actionLabel, Runnable action) {
        if (h < 20) return;
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.CARD_BG, UiTheme.BORDER, 8);
        int iy = y + Math.max(4, (h - 9) / 2 - (h >= 36 ? 4 : 0));
        MonoDraw.icon(ctx, tr(), icon, x + 10, iy, UiTheme.MUTED, MonoFont.ICONS);
        int tx = x + 26;
        int tw = Math.max(20, w - 34);
        if (h >= 36) {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), title, tw, MonoFont.SEMIBOLD), tx, y + 7, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), subtitle, tw, MonoFont.SMALL_REGULAR), tx, y + 19, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), title + " — " + subtitle, tw, MonoFont.SMALL_REGULAR), tx, y + (h - 8) / 2, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        }
        if (actionLabel != null && action != null) {
            int bw = MonoFont.width(tr(), actionLabel, MonoFont.SEMIBOLD) + 12;
            host.button(ctx, mouseX, mouseY, x + w - bw - 6, y + (h - 16) / 2, bw, 16, actionLabel,
                    MonoDraw.Style.PRIMARY, true, action);
        }
    }

    private void submitAdd() {
        if (!MonoUtil.requireLogin()) return;
        String name = addInput.text.trim();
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
                MonoUtil.runOnClient(() -> {
                    addInput.clear();
                    addOpen = false;
                    host.refreshInputs();
                    UiState.notice(nowFriends ? "You're now friends with " + name + "." : "Friend request sent to " + name + ".", false);
                });
                Social.refreshNow();
            }
        });
    }

    private void acceptFriend(String name) {
        if (!MonoUtil.requireLogin()) return;
        UiState.notice("Accepting " + name + "...", false);
        Social.acceptFriend(name).whenComplete((v, err) -> {
            UiState.notice(err == null ? "You're now friends with " + name + "." : Api.describe(err), err != null);
            if (err == null) Social.refreshNow();
        });
    }

    private void declineRequest(String name) {
        if (!MonoUtil.requireLogin()) return;
        Social.removeFriend(name).whenComplete((v, err) -> {
            UiState.notice(err == null ? "Declined request from " + name + "." : Api.describe(err), err != null);
            if (err == null) Social.refreshNow();
        });
    }

    private void cancelRequest(String name) {
        if (!MonoUtil.requireLogin()) return;
        Social.removeFriend(name).whenComplete((v, err) -> {
            UiState.notice(err == null ? "Cancelled request to " + name + "." : Api.describe(err), err != null);
            if (err == null) Social.refreshNow();
        });
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double vertical) {
        if (maxScroll <= 0) return false;
        scroll = Math.max(0, Math.min(maxScroll, scroll - (int) Math.round(vertical * 16)));
        return true;
    }
}
