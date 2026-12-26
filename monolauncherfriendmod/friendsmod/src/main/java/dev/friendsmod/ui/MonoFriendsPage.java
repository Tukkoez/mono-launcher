package dev.friendsmod.ui;

import dev.friendsmod.Api;
import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class MonoFriendsPage implements MonoPage {
    private final MonoScreen host;
    private TextRenderer tr() { return host.font(); }
    private final MonoInput addInput = new MonoInput(MonoInput.NAME, "Add friend by Mono username", 24);
    private final MonoInput dmInput = new MonoInput(MonoInput.TEXT, "Write a message...", 240);

    private int filter = 0;
    private int scroll = 0;
    private int maxScroll = 0;
    private String selectedFriend;
    private String confirmName;
    private long confirmUntil = 0;

    MonoFriendsPage(MonoScreen host) {
        this.host = host;
        addInput.onSubmit = this::submitAdd;
        dmInput.onSubmit = this::submitDm;
    }

    @Override public String title() { return "Friends"; }
    @Override public String subtitle() { return "Friends & direct messages"; }
    @Override public String searchPlaceholder() { return "Search friends..."; }

    @Override
    public List<MonoInput> inputs() {
        List<MonoInput> list = new ArrayList<>();
        list.add(addInput);
        if (selectedFriend != null) list.add(dmInput);
        return list;
    }

    void openDm(String name) {
        selectedFriend = name;
        dmInput.clear();
        scroll = 0;
        host.refreshInputs();
    }

    @Override
    public void onActivated() {
        scroll = 0;
        confirmName = null;
        confirmUntil = 0;
    }

    @Override
    public void onDeactivated() {
        confirmName = null;
        confirmUntil = 0;
        host.blurFields();
    }

    @Override
    public void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w) {
        List<Social.Friend> friends = MonoUtil.sortedFriends();
        int online = (int) friends.stream().filter(Social.Friend::online).count();
        int offline = friends.size() - online;
        int requests = Social.friends().incoming().size() + Social.friends().outgoing().size();
        int cx = x;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, "All", filter == 0, () -> setFilter(0)) + 4;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, online > 0 ? "Online · " + online : "Online", filter == 1, () -> setFilter(1)) + 4;
        cx += host.chip(ctx, mouseX, mouseY, cx, y, offline > 0 ? "Offline · " + offline : "Offline", filter == 2, () -> setFilter(2)) + 4;
        host.chip(ctx, mouseX, mouseY, cx, y, requests > 0 ? "Requests · " + requests : "Requests", filter == 3, () -> setFilter(3));
    }

    private void setFilter(int next) {
        filter = next;
        scroll = 0;
        confirmName = null;
        confirmUntil = 0;
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom) {
        boolean compact = bottom - y < 230;
        int ih = compact ? 18 : 20;
        int addW = 44;
        host.drawInput(ctx, addInput, x, y, Math.max(40, w - addW - 4), ih, mouseX, mouseY);
        host.button(ctx, mouseX, mouseY, x + w - addW, y, addW, ih, "Add",
                MonoDraw.Style.PRIMARY, true, this::submitAdd);

        int listTop = y + ih + 6;
        int listBottom = bottom;
        int dmW = selectedFriend != null ? Math.max(146, Math.min(200, Math.round(w * 0.42f))) : 0;
        int gap = selectedFriend != null ? 8 : 0;
        int listW = w - (selectedFriend != null ? dmW + gap : 0);

        renderList(ctx, mouseX, mouseY, x, listTop, listW, listBottom, compact);
        if (selectedFriend != null) {
            renderDm(ctx, mouseX, mouseY, x + listW + gap, listTop, dmW, listBottom - listTop, compact);
        }
    }

    private void renderList(DrawContext ctx, int mouseX, int mouseY, int x, int listTop, int listW, int listBottom, boolean compact) {
        int viewH = Math.max(0, listBottom - listTop);
        if (viewH <= 0) {
            maxScroll = 0;
            return;
        }
        if (!Social.loggedIn()) {
            maxScroll = 0;
            renderEmpty(ctx, x, listTop, listW, Math.min(viewH, 46), "users", "Not signed in",
                    "Sign in with Google in Mono Launcher, then relaunch.");
            return;
        }

        var state = Social.friends();
        String query = host.query();
        List<Social.Friend> friends = new ArrayList<>();
        for (Social.Friend f : MonoUtil.sortedFriends()) {
            if (filter == 1 && !f.online()) continue;
            if (filter == 2 && f.online()) continue;
            if (!query.isEmpty()) {
                String name = f.name() == null ? "" : f.name().toLowerCase(Locale.ROOT);
                String mc = f.minecraftName() == null ? "" : f.minecraftName().toLowerCase(Locale.ROOT);
                if (!name.contains(query) && !mc.contains(query)) continue;
            }
            friends.add(f);
        }
        List<String> incoming = new ArrayList<>();
        List<String> outgoing = new ArrayList<>();
        if (filter == 3) {
            for (String req : state.incoming()) {
                if (query.isEmpty() || (req != null && req.toLowerCase(Locale.ROOT).contains(query))) incoming.add(req);
            }
            for (String req : state.outgoing()) {
                if (query.isEmpty() || (req != null && req.toLowerCase(Locale.ROOT).contains(query))) outgoing.add(req);
            }
        }

        int rowH = compact ? 24 : 28;
        int rowGap = 3;
        int sectionH = 13;
        int contentH;
        if (filter == 3) {
            contentH = 0;
            if (!incoming.isEmpty()) contentH += sectionH + incoming.size() * (rowH + rowGap);
            if (!outgoing.isEmpty()) contentH += sectionH + outgoing.size() * (rowH + rowGap);
            if (contentH == 0) contentH = 38;
        } else {
            contentH = friends.isEmpty() ? 38 : friends.size() * (rowH + rowGap);
        }
        maxScroll = Math.max(0, contentH - viewH);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        boolean scrollable = maxScroll > 0;
        int rowW = listW - (scrollable ? 5 : 0);

        ctx.enableScissor(x, listTop, x + listW, listBottom);
        host.clipHits(x, listTop, listW, viewH);
        int cur = listTop - scroll;
        if (filter == 3) {
            if (!incoming.isEmpty()) {
                MonoFont.draw(ctx, tr(), "INCOMING", x, cur + 2, UiTheme.accentBright(), false, MonoFont.SMALL);
                cur += sectionH;
                for (String req : incoming) {
                    int ry = cur;
                    if (ry + rowH > listTop && ry < listBottom) {
                        boolean interactive = ry >= listTop && ry + rowH <= listBottom;
                        renderRequestRow(ctx, mouseX, mouseY, x, ry, rowW, rowH, req, true, interactive);
                    }
                    cur += rowH + rowGap;
                }
            }
            if (!outgoing.isEmpty()) {
                MonoFont.draw(ctx, tr(), "OUTGOING", x, cur + 2, UiTheme.MUTED, false, MonoFont.SMALL);
                cur += sectionH;
                for (String req : outgoing) {
                    int ry = cur;
                    if (ry + rowH > listTop && ry < listBottom) {
                        boolean interactive = ry >= listTop && ry + rowH <= listBottom;
                        renderRequestRow(ctx, mouseX, mouseY, x, ry, rowW, rowH, req, false, interactive);
                    }
                    cur += rowH + rowGap;
                }
            }
            if (incoming.isEmpty() && outgoing.isEmpty()) {
                renderEmpty(ctx, x, cur, rowW, Math.min(38, listBottom - cur), "check", "No pending requests",
                        query.isEmpty() ? "You're all caught up." : "Nothing matches your search.");
            }
        } else if (friends.isEmpty()) {
            String msg = query.isEmpty() ? "Add someone above to get started." : "No friends match your search.";
            renderEmpty(ctx, x, cur, rowW, Math.min(38, listBottom - cur), "users", "No friends here", msg);
        } else {
            for (Social.Friend f : friends) {
                int ry = cur;
                if (ry + rowH > listTop && ry < listBottom) {
                    boolean interactive = ry >= listTop && ry + rowH <= listBottom;
                    renderFriendRow(ctx, mouseX, mouseY, x, ry, rowW, rowH, f, interactive);
                }
                cur += rowH + rowGap;
            }
        }
        ctx.disableScissor();
        host.clearClipHits();

        if (scrollable) {
            MonoDraw.roundRect(ctx, x + listW - 3, listTop, 3, viewH, 1, 0x26000000);
            int thumbH = Math.max(14, Math.round(viewH * (viewH / (float) contentH)));
            int thumbY = listTop + Math.round((viewH - thumbH) * (scroll / (float) maxScroll));
            MonoDraw.roundRect(ctx, x + listW - 3, thumbY, 3, thumbH, 1, UiTheme.accent());
        }
    }

    private void renderFriendRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int rowW, int rowH,
                                 Social.Friend f, boolean interactive) {
        boolean selected = f.name().equalsIgnoreCase(selectedFriend);
        boolean hov = interactive && host.hoveredAt(mouseX, mouseY, x, y, rowW, rowH);
        int border = selected ? UiTheme.accentBorder() : (hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER);
        int bg = selected ? UiTheme.accentSoft() : (hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG);
        MonoDraw.panel(ctx, x, y, rowW, rowH, bg, border, 6);
        int face = Math.max(14, Math.min(rowH - 6, 20));
        int fx = x + 5;
        int fy = y + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(MonoUtil.lookupName(f));
        MonoDraw.playerFace(ctx, tr(), preview.texture(), fx, fy, face, MonoUtil.initialOf(f.name()),
                UiTheme.INPUT_BG, selected || f.online() ? UiTheme.accentBorder() : UiTheme.BORDER, UiTheme.accentBright());
        MonoDraw.circle(ctx, fx + face - 2, fy + face - 2, 3, UiTheme.INPUT_BG);
        MonoDraw.circle(ctx, fx + face - 2, fy + face - 2, 2, f.online() ? UiTheme.SUCCESS : UiTheme.FAINT);

        boolean canJoin = MonoUtil.canJoin(f);
        boolean confirming = f.name().equals(confirmName) && System.currentTimeMillis() < confirmUntil;
        boolean showRemove = hov || selected || confirming;
        int bh = Math.min(16, rowH - 8);
        int by = y + (rowH - bh) / 2;
        int right = x + rowW - 5;
        int bx = right;
        if (showRemove) {
            int removeW = confirming ? 30 : 16;
            int rx = bx - removeW;
            String name = f.name();
            if (confirming) {
                host.button(ctx, mouseX, mouseY, rx, by, removeW, bh, "Sure", MonoDraw.Style.DANGER, true,
                        interactive ? () -> removeFriend(name) : () -> { });
            } else {
                host.button(ctx, mouseX, mouseY, rx, by, removeW, bh, "x", MonoDraw.Style.GHOST, true,
                        interactive ? () -> requestRemove(name) : () -> { });
            }
            bx = rx - 3;
        }
        if (canJoin) {
            int joinW = 32;
            int joinX = bx - joinW;
            String name = f.name();
            host.button(ctx, mouseX, mouseY, joinX, by, joinW, bh, "Join", MonoDraw.Style.PRIMARY, true,
                    interactive ? () -> MonoUtil.join(name) : () -> { });
            bx = joinX - 3;
        }
        int textX = fx + face + 6;
        int textW = Math.max(16, bx - textX - 3);
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), f.name(), textW, MonoFont.SEMIBOLD), textX, y + 4, f.online() ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.SEMIBOLD);
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), MonoUtil.friendSubtitle(f), textW, MonoFont.SMALL_REGULAR), textX, y + 14, canJoin ? UiTheme.accentBright() : UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);

        String fname = f.name();
        if (interactive) {
            host.hit(x, y, rowW, rowH, () -> {
                selectedFriend = fname;
                dmInput.clear();
                confirmName = null;
                confirmUntil = 0;
                host.refreshInputs();
            });
        }
    }

    private void renderRequestRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int rowW, int rowH,
                                  String req, boolean incoming, boolean interactive) {
        boolean hov = interactive && host.hoveredAt(mouseX, mouseY, x, y, rowW, rowH);
        MonoDraw.panel(ctx, x, y, rowW, rowH, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG,
                incoming ? UiTheme.accentBorder() : UiTheme.BORDER, 6);
        int face = Math.max(14, Math.min(rowH - 6, 20));
        int fx = x + 5;
        int fy = y + (rowH - face) / 2;
        SkinManager.Preview preview = SkinManager.previewForName(req);
        MonoDraw.playerFace(ctx, tr(), preview.texture(), fx, fy, face, MonoUtil.initialOf(req),
                UiTheme.INPUT_BG, UiTheme.BORDER, incoming ? UiTheme.accentBright() : UiTheme.MUTED);
        int bh = Math.min(16, rowH - 8);
        int by = y + (rowH - bh) / 2;
        boolean confirming = req.equals(confirmName) && System.currentTimeMillis() < confirmUntil;
        int right = x + rowW - 5;
        if (incoming) {
            int acceptW = 42;
            int declineW = confirming ? 30 : 16;
            int acceptX = right - acceptW;
            int declineX = acceptX - 4 - declineW;
            int textX = fx + face + 6;
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), req, Math.max(14, declineX - textX - 4), MonoFont.SEMIBOLD), textX, y + (rowH - 8) / 2, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            String name = req;
            host.button(ctx, mouseX, mouseY, acceptX, by, acceptW, bh, "Accept", MonoDraw.Style.PRIMARY, true,
                    interactive ? () -> acceptFriend(name) : () -> { });
            host.button(ctx, mouseX, mouseY, declineX, by, declineW, bh, confirming ? "Sure" : "x",
                    confirming ? MonoDraw.Style.DANGER : MonoDraw.Style.GHOST, true,
                    interactive ? () -> {
                        if (confirmRemove(name)) declineRequest(name);
                    } : () -> { });
        } else {
            int cancelW = confirming ? 32 : 46;
            int cancelX = right - cancelW;
            int textX = fx + face + 6;
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), req, Math.max(14, cancelX - textX - 4), MonoFont.MEDIUM), textX, y + (rowH - 8) / 2, UiTheme.MUTED, false, MonoFont.MEDIUM);
            String name = req;
            host.button(ctx, mouseX, mouseY, cancelX, by, cancelW, bh, confirming ? "Sure" : "Cancel",
                    confirming ? MonoDraw.Style.DANGER : MonoDraw.Style.SECONDARY, true,
                    interactive ? () -> {
                        if (confirmRemove(name)) cancelRequest(name);
                    } : () -> { });
        }
    }

    private void renderDm(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, boolean compact) {
        if (h <= 30) return;
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.CARD_BG, UiTheme.BORDER, 8);
        int pad = 7;
        String name = selectedFriend;
        Social.Friend found = null;
        for (Social.Friend f : Social.friends().friends()) {
            if (f.name().equalsIgnoreCase(name)) {
                found = f;
                break;
            }
        }
        int headerH = 18;
        MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), "DM · " + name, w - 36, MonoFont.SEMIBOLD), x + pad, y + 5, UiTheme.accentBright(), false, MonoFont.SEMIBOLD);
        if (found != null) {
            MonoDraw.circle(ctx, x + pad + 1, y + headerH + 3, 2, found.online() ? UiTheme.SUCCESS : UiTheme.FAINT);
        }
        int closeX = x + w - 20;
        boolean closeHov = host.hoveredAt(mouseX, mouseY, closeX, y + 2, 16, 13);
        MonoDraw.textCentered(ctx, tr(), "x", closeX + 8, y + 5, closeHov ? UiTheme.TEXT : UiTheme.FAINT, false);
        host.hit(closeX, y + 1, 18, 15, () -> {
            selectedFriend = null;
            dmInput.clear();
            host.refreshInputs();
        });
        ctx.fill(x + pad, y + headerH + 1, x + w - pad, y + headerH + 2, UiTheme.BORDER);

        int inputH = compact ? 17 : 19;
        int sendW = 34;
        int inputY = y + h - pad - inputH;
        int logTop = y + headerH + 6;
        int logBottom = inputY - 5;
        int logH = Math.max(0, logBottom - logTop);
        int lineStep = 10;
        int maxLines = Math.max(1, logH / lineStep);
        List<UiState.Dm> msgs = UiState.messagesWith(name);
        List<String> lines = new ArrayList<>();
        List<Boolean> outgoing = new ArrayList<>();
        for (UiState.Dm dm : msgs) {
            String prefix = dm.outgoing() ? "You: " : dm.friend() + ": ";
            for (String line : MonoDraw.wrap(tr(), prefix + dm.text(), Math.max(20, w - pad * 2))) {
                lines.add(line);
                outgoing.add(dm.outgoing());
            }
        }
        if (lines.isEmpty()) {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), "No messages yet. Say hi!", w - pad * 2, MonoFont.SMALL_REGULAR), x + pad, logTop + 3, UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
        } else {
            int start = Math.max(0, lines.size() - maxLines);
            ctx.enableScissor(x + pad, logTop, x + w - pad, logBottom);
            int ly = logTop;
            for (int i = start; i < lines.size(); i++) {
                MonoFont.draw(ctx, tr(), lines.get(i), x + pad, ly, outgoing.get(i) ? UiTheme.MUTED : UiTheme.TEXT, false, MonoFont.REGULAR);
                ly += lineStep;
            }
            ctx.disableScissor();
        }
        host.drawInput(ctx, dmInput, x + pad, inputY, Math.max(24, w - pad * 2 - sendW - 4), inputH, mouseX, mouseY);
        host.button(ctx, mouseX, mouseY, x + w - pad - sendW, inputY, sendW, inputH, "Send",
                MonoDraw.Style.PRIMARY, true, this::submitDm);
    }

    private void renderEmpty(DrawContext ctx, int x, int y, int w, int h, String icon, String title, String subtitle) {
        if (h < 20) return;
        MonoDraw.panel(ctx, x, y, w, h, UiTheme.CARD_BG, UiTheme.BORDER, 8);
        int iy = y + Math.max(4, (h - 9) / 2 - (h >= 34 ? 4 : 0));
        MonoDraw.icon(ctx, tr(), icon, x + 10, iy, UiTheme.MUTED, MonoFont.ICONS);
        int tx = x + 26;
        int tw = Math.max(20, w - 34);
        if (h >= 34) {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), title, tw, MonoFont.SEMIBOLD), tx, y + 6, UiTheme.TEXT, false, MonoFont.SEMIBOLD);
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), subtitle, tw, MonoFont.SMALL_REGULAR), tx, y + 18, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, tr(), MonoDraw.truncate(tr(), title + " — " + subtitle, tw, MonoFont.SMALL_REGULAR), tx, y + (h - 8) / 2, UiTheme.MUTED, false, MonoFont.SMALL_REGULAR);
        }
    }

    private boolean confirmRemove(String name) {
        long now = System.currentTimeMillis();
        if (name.equals(confirmName) && now < confirmUntil) {
            confirmName = null;
            confirmUntil = 0;
            return true;
        }
        confirmName = name;
        confirmUntil = now + 3500;
        UiState.notice("Click again to confirm.", false);
        return false;
    }

    private void requestRemove(String name) {
        if (!confirmRemove(name)) return;
        removeFriend(name);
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

    private void removeFriend(String name) {
        if (!MonoUtil.requireLogin()) return;
        UiState.notice("Removing " + name + "...", false);
        Social.removeFriend(name).whenComplete((v, err) -> {
            if (err != null) {
                UiState.notice(Api.describe(err), true);
            } else {
                MonoUtil.runOnClient(() -> {
                    if (name.equalsIgnoreCase(selectedFriend)) {
                        selectedFriend = null;
                        dmInput.clear();
                        host.refreshInputs();
                    }
                    UiState.notice("Removed " + name + ".", false);
                });
                Social.refreshNow();
            }
        });
    }

    private void submitDm() {
        if (!MonoUtil.requireLogin()) return;
        String to = selectedFriend;
        if (to == null) return;
        String text = dmInput.text.trim();
        if (text.isEmpty()) return;
        Social.sendMessage(to, text).whenComplete((v, err) -> {
            if (err != null) {
                UiState.notice(Api.describe(err), true);
            } else {
                MonoUtil.runOnClient(() -> {
                    dmInput.clear();
                    host.refreshInputs();
                    UiState.notice("Message sent to " + to + ".", false);
                });
                Social.refreshNow();
            }
        });
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double vertical) {
        if (maxScroll <= 0) return false;
        scroll = Math.max(0, Math.min(maxScroll, scroll - (int) Math.round(vertical * 16)));
        return true;
    }
}
