package dev.friendsmod.ui;

import dev.friendsmod.SkinManager;
import dev.friendsmod.Social;
import dev.friendsmod.Store;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class MonoScreen extends MonoCanvasScreen {
    private static final String[] TAB_TITLES = {"Home", "Friends", "Skin", "Appearance", "Boost"};
    private static final String[] TAB_ICONS = {"home", "users", "skin", "sliders", "bolt"};

    private final MonoInput searchInput = new MonoInput(MonoInput.TEXT, "Search...", 40);
    private final List<Integer> history = new ArrayList<>();
    private int historyIndex = -1;
    private final List<MonoPage> pages = new ArrayList<>();
    private final MonoFriendsPage friendsPage;
    private int tab = 0;
    private boolean initializedOnce = false;

    public MonoScreen() {
        this(null);
    }

    public MonoScreen(net.minecraft.client.gui.screen.Screen parent) {
        super(parent, Text.literal("Mono"));
        searchInput.onSubmit = this::blurFields;
        pages.add(new MonoHomePage(this));
        friendsPage = new MonoFriendsPage(this);
        pages.add(friendsPage);
        pages.add(new MonoSkinPage(this));
        pages.add(new MonoAppearancePage(this));
        pages.add(new MonoBoostPage(this));
        history.add(0);
        historyIndex = 0;
    }

    String query() {
        return searchInput.text == null ? "" : searchInput.text.trim().toLowerCase(Locale.ROOT);
    }

    void openDm(String name) {
        if (tab != 1) navigate(1);
        friendsPage.openDm(name);
    }

    void refreshInputs() {
        syncInputs();
    }

    @Override
    protected void init() {
        if (!initializedOnce) {
            initializedOnce = true;
            pages.get(tab).onActivated();
        }
        syncInputs();
        if (Social.loggedIn()) Social.refreshNow();
    }

    private void syncInputs() {
        inputs.clear();
        inputs.add(searchInput);
        if (tab >= 0 && tab < pages.size()) inputs.addAll(pages.get(tab).inputs());
        if (activeInput != null && !inputs.contains(activeInput)) {
            activeInput.blur();
            activeInput = null;
        }
    }

    void navigate(int index) {
        if (index < 0 || index >= pages.size() || index == tab) return;
        if (historyIndex >= 0 && historyIndex < history.size()) {
            if (historyIndex < history.size() - 1) history.subList(historyIndex + 1, history.size()).clear();
            if (history.get(historyIndex) != index) {
                history.add(index);
                historyIndex = history.size() - 1;
            }
        }
        switchTab(index);
    }

    private void goHistory(int delta) {
        int next = historyIndex + delta;
        if (next < 0 || next >= history.size()) return;
        historyIndex = next;
        switchTab(history.get(next));
    }

    private void switchTab(int index) {
        if (index < 0 || index >= pages.size() || index == tab) return;
        pages.get(tab).onDeactivated();
        tab = index;
        searchInput.clear();
        blurFields();
        pages.get(tab).onActivated();
        syncInputs();
    }

    int chip(DrawContext ctx, int mouseX, int mouseY, int x, int y, String label, boolean selected, Runnable action) {
        int w = MonoDraw.chipWidth(textRenderer, label);
        boolean hov = hovered(mouseX, mouseY, x, y, w, 17);
        MonoDraw.chip(ctx, textRenderer, x, y, 17, label, selected, hov);
        registerHit(x, y, w, 17, action);
        return w;
    }

    boolean button(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h, String label,
                   MonoDraw.Style style, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mouseX, mouseY, x, y, w, h);
        MonoDraw.button(ctx, textRenderer, x, y, w, h, label, style, enabled, hov);
        if (enabled) registerHit(x, y, w, h, action);
        return hov;
    }

    void toggleRow(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h,
                   String title, String subtitle, boolean on, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mouseX, mouseY, x, y, w, h);
        MonoDraw.panel(ctx, x, y, w, h, hov ? UiTheme.CARD_HOVER : UiTheme.CARD_BG,
                hov ? UiTheme.BORDER_STRONG : UiTheme.BORDER, 6);
        int labelColor = enabled ? UiTheme.TEXT : UiTheme.FAINT;
        if (subtitle != null && !subtitle.isEmpty() && h >= 24) {
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, title, w - 40), x + 10, y + 4,
                    labelColor, false, MonoFont.MEDIUM);
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, subtitle, w - 40), x + 10, y + 15,
                    enabled ? UiTheme.MUTED : UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
        } else {
            MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, title, w - 40), x + 10,
                    y + (h - 8) / 2, labelColor, false, MonoFont.MEDIUM);
        }
        MonoDraw.toggle(ctx, x + w - 28, y + (h - 10) / 2, on, enabled);
        if (enabled) registerHit(x, y, w, h, action);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double horizontal, double vertical) {
        MonoPage page = pages.get(tab);
        if (page.mouseScrolled(mx, my, vertical)) return true;
        return super.mouseScrolled(mx, my, horizontal, vertical);
    }

    @Override
    protected boolean handleSpecialClick(double mx, double my, int button) {
        return pages.get(tab).mousePressed(mx, my);
    }

    @Override
    protected boolean handleSpecialDrag(double mx, double my, int button, double dx, double dy) {
        return pages.get(tab).mouseDragged(mx, my, dx, dy);
    }

    @Override
    protected void handleSpecialRelease() {
        pages.get(tab).mouseReleased();
    }

    @Override
    protected void handleFilesDropped(List<Path> paths) {
        pages.get(tab).filesDropped(paths);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (activeInput == null) {
            if (keyCode == GLFW.GLFW_KEY_LEFT || keyCode == GLFW.GLFW_KEY_RIGHT) {
                int delta = keyCode == GLFW.GLFW_KEY_RIGHT ? 1 : -1;
                navigate((tab + delta + pages.size()) % pages.size());
                return true;
            }
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public void removed() {
        super.removed();
        for (MonoPage page : pages) page.onScreenClosed();
        Store.save();
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        syncInputs();
        MonoPage page = pages.get(tab);
        searchInput.placeholder = page.searchPlaceholder();
        beginFrame();
        renderBackdrop(ctx, delta);

        int pw = Math.min(width - 24, Math.max(420, Math.min(680, Math.round(width * 0.76f))));
        int ph = Math.max(214, Math.min(height - 20, Math.round(pw * 0.52f)));
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;
        int r = MonoDraw.radiusFor(10);
        MonoDraw.glassWindow(ctx, px, py, pw, ph, 10);

        int sidebarW = Math.max(86, Math.min(116, Math.round(pw * 0.185f)));
        renderSidebar(ctx, mouseX, mouseY, px, py, sidebarW, ph, r);

        int mx = px + sidebarW + 14;
        int right = px + pw - 14;
        int mw = right - mx;
        int headerY = py + 12;
        renderHeader(ctx, mouseX, mouseY, page, mx, headerY, mw, right);

        int chipsY = headerY + 22;
        page.renderChips(ctx, mouseX, mouseY, mx, chipsY, mw);

        int contentY = chipsY + 17 + 9;
        int contentBottom = py + ph - 17;
        page.render(ctx, mouseX, mouseY, mx, contentY, mw, contentBottom);
        renderFooter(ctx, mx, py + ph - 12, mw);
    }

    private void renderHeader(DrawContext ctx, int mouseX, int mouseY, MonoPage page,
                              int x, int y, int w, int right) {
        boolean canBack = historyIndex > 0;
        boolean canForward = historyIndex >= 0 && historyIndex < history.size() - 1;
        iconButton(ctx, mouseX, mouseY, x, y, "chevron_left", canBack, () -> goHistory(-1));
        iconButton(ctx, mouseX, mouseY, x + 15, y, "chevron_right", canForward, () -> goHistory(1));

        int titleX = x + 34;
        MonoDraw.textTitle(ctx, textRenderer, page.title(), titleX, y - 1, UiTheme.TEXT, false);
        int titleW = MonoFont.width(textRenderer, page.title(), MonoFont.TITLE);

        int closeSize = 16;
        int closeX = right - closeSize;
        boolean closeHover = hovered(mouseX, mouseY, closeX, y - 2, closeSize, closeSize);
        if (closeHover) MonoDraw.roundRect(ctx, closeX, y - 2, closeSize, closeSize, MonoDraw.radiusFor(5), 0x16D5DBFF);
        MonoDraw.icon(ctx, textRenderer, "close", closeX + 3, y + 1, closeHover ? UiTheme.TEXT : UiTheme.MUTED, MonoFont.ICONS);
        registerHit(closeX, y - 2, closeSize, closeSize, this::close);

        int searchMax = 132;
        int available = closeX - 6 - (titleX + titleW + 10);
        int searchW = Math.max(0, Math.min(searchMax, available));
        int searchH = 17;
        int searchY = y - 3;
        if (searchW >= 56) {
            int searchX = closeX - 6 - searchW;
            drawInput(ctx, searchInput, searchX, searchY, searchW, searchH, mouseX, mouseY);
        }
    }

    private void iconButton(DrawContext ctx, int mouseX, int mouseY, int x, int y,
                            String icon, boolean enabled, Runnable action) {
        boolean hov = enabled && hovered(mouseX, mouseY, x, y, 13, 13);
        if (hov) MonoDraw.roundRect(ctx, x, y, 13, 13, MonoDraw.radiusFor(4), 0x16D5DBFF);
        MonoDraw.icon(ctx, textRenderer, icon, x + 2, y + 2,
                enabled ? (hov ? UiTheme.TEXT : UiTheme.MUTED) : UiTheme.FAINT, MonoFont.ICONS);
        if (enabled) registerHit(x, y, 13, 13, action);
    }

    private void renderSidebar(DrawContext ctx, int mouseX, int mouseY, int wx, int wy, int sw, int wh, int windowRadius) {
        int r = Math.max(0, windowRadius - 1);
        MonoDraw.roundRectLeft(ctx, wx + 1, wy + 1, sw, wh - 2, r, UiTheme.SIDEBAR_TOP);
        if (UiConfig.theme() == UiConfig.Theme.MONOGLASS) {
            MonoDraw.roundRectLeft(ctx, wx + 1, wy + 1, sw, wh - 2, r, UiTheme.withAlpha(0x141B21, 0xCC));
        }
        ctx.fill(wx + sw, wy + 1, wx + sw + 1, wy + wh - 1, 0x26D5DBFF);

        int left = wx + 14;
        MonoFont.draw(ctx, textRenderer, "MONO", left, wy + 16, UiTheme.accent(), false, MonoFont.LOGO);
        int monoW = MonoFont.width(textRenderer, "MONO", MonoFont.LOGO);
        MonoFont.draw(ctx, textRenderer, "CLIENT", left + monoW + 4, wy + 19, UiTheme.MUTED, false, MonoFont.SMALL);

        int itemH = 21;
        int gap = 2;
        int sx = wx + 8;
        int iw = sw - 16;
        int navY = wy + 42;

        MonoFont.draw(ctx, textRenderer, "PLAY", left, navY, UiTheme.FAINT, false, MonoFont.SMALL);
        navY += 12;
        navItem(ctx, mouseX, mouseY, sx, navY, iw, itemH, 0);
        navY += itemH + gap;
        navItem(ctx, mouseX, mouseY, sx, navY, iw, itemH, 1);
        navY += itemH + gap + 9;

        MonoFont.draw(ctx, textRenderer, "CUSTOMISE", left, navY, UiTheme.FAINT, false, MonoFont.SMALL);
        navY += 12;
        for (int i = 2; i < TAB_TITLES.length; i++) {
            navItem(ctx, mouseX, mouseY, sx, navY, iw, itemH, i);
            navY += itemH + gap;
        }

        renderProfileCard(ctx, mouseX, mouseY, wx + 8, wy + wh - 38, sw - 16, 30);
    }

    private void navItem(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int itemH, int index) {
        boolean active = tab == index;
        boolean hov = hovered(mouseX, mouseY, x, y, w, itemH);
        int r = MonoDraw.radiusFor(5);
        if (active) {
            MonoDraw.roundRect(ctx, x, y, w, itemH, r, UiTheme.accent());
            MonoDraw.icon(ctx, textRenderer, TAB_ICONS[index], x + 8, y + 6, UiTheme.onAccent(), MonoFont.ICONS);
            MonoFont.draw(ctx, textRenderer, TAB_TITLES[index], x + 23, y + (itemH - 8) / 2, UiTheme.onAccent(), false,
                    MonoFont.SEMIBOLD);
        } else {
            if (hov) MonoDraw.roundRect(ctx, x, y, w, itemH, r, 0x16D5DBFF);
            int fg = hov ? UiTheme.TEXT : UiTheme.MUTED;
            MonoDraw.icon(ctx, textRenderer, TAB_ICONS[index], x + 8, y + 6, fg, MonoFont.ICONS);
            MonoFont.draw(ctx, textRenderer, TAB_TITLES[index], x + 23, y + (itemH - 8) / 2, fg, false, MonoFont.MEDIUM);
        }
        int target = index;
        registerHit(x, y, w, itemH, () -> navigate(target));
    }

    private void renderProfileCard(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int h) {
        boolean hov = hovered(mouseX, mouseY, x, y, w, h);
        if (hov) MonoDraw.roundRect(ctx, x, y, w, h, MonoDraw.radiusFor(6), 0x16D5DBFF);
        boolean signedIn = Social.loggedIn();
        String name = signedIn ? Social.username() : null;
        if (name == null || name.isBlank()) name = signedIn ? "Mono player" : "Not signed in";
        int avatar = 18;
        int avX = x + 4;
        int avY = y + (h - avatar) / 2;
        if (signedIn) {
            SkinManager.Preview preview = SkinManager.displayPreview();
            MonoDraw.playerFace(ctx, textRenderer, preview.texture(), avX, avY, avatar,
                    MonoUtil.initialOf(name), UiTheme.accentSoft(), UiTheme.accentBorder(), UiTheme.accentBright());
        } else {
            MonoDraw.panel(ctx, avX, avY, avatar, avatar, UiTheme.INPUT_BG, UiTheme.BORDER, 4);
            MonoDraw.icon(ctx, textRenderer, "user", avX + (avatar - 9) / 2, avY + (avatar - 9) / 2, UiTheme.FAINT, MonoFont.ICONS);
        }
        int tx = avX + avatar + 7;
        int tw = x + w - tx - 2;
        MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, name, Math.max(10, tw)), tx, y + 5,
                signedIn ? UiTheme.TEXT : UiTheme.MUTED, false, MonoFont.SEMIBOLD);
        String mc = Store.data.minecraftName != null && !Store.data.minecraftName.isBlank()
                ? Store.data.minecraftName : (signedIn ? name : null);
        String sub = signedIn ? (mc != null ? "Minecraft · " + mc : "Signed in") : "Google sign-in";
        MonoFont.draw(ctx, textRenderer, MonoDraw.truncate(textRenderer, sub, Math.max(10, tw)), tx, y + 16,
                signedIn ? UiTheme.FAINT : UiTheme.WARN, false, MonoFont.SMALL_REGULAR);
        MonoDraw.circle(ctx, avX + avatar - 2, avY + avatar - 2, 3, UiTheme.SIDEBAR_TOP);
        MonoDraw.circle(ctx, avX + avatar - 2, avY + avatar - 2, 2, signedIn ? UiTheme.SUCCESS : UiTheme.WARN);
        registerHit(x, y, w, h, () -> navigate(4));
    }

    private void renderFooter(DrawContext ctx, int x, int y, int w) {
        long now = System.currentTimeMillis();
        String hint = MonoUi.keyName() + " toggles Mono";
        boolean hasNotice = !UiState.noticeText().isEmpty() && now - UiState.noticeAt() < 7000;
        int hintW = MonoFont.width(textRenderer, hint, MonoFont.SMALL_REGULAR);
        if (hasNotice) {
            String msg = MonoDraw.truncate(textRenderer, UiState.noticeText(), Math.max(10, w - hintW - 25), MonoFont.SMALL);
            MonoFont.draw(ctx, textRenderer, msg, x, y, UiState.noticeError() ? UiTheme.DANGER : UiTheme.SUCCESS, false,
                    MonoFont.SMALL_REGULAR);
        } else {
            String left = "Left / Right switches pages";
            String shown = MonoDraw.truncate(textRenderer, left, Math.max(10, w - hintW - 25), MonoFont.SMALL_REGULAR);
            MonoFont.draw(ctx, textRenderer, shown, x, y, UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
        }
        MonoFont.draw(ctx, textRenderer, hint, x + w - hintW, y, UiTheme.FAINT, false, MonoFont.SMALL_REGULAR);
    }
}
