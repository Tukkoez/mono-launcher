package dev.friendsmod.ui;

import net.minecraft.client.gui.DrawContext;

import java.nio.file.Path;
import java.util.List;

interface MonoPage {
    String title();
    String subtitle();
    String searchPlaceholder();
    List<MonoInput> inputs();
    void renderChips(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w);
    void render(DrawContext ctx, int mouseX, int mouseY, int x, int y, int w, int bottom);
    default void onActivated() { }
    default void onDeactivated() { }
    default void onScreenClosed() { }
    default boolean mousePressed(double mx, double my) { return false; }
    default boolean mouseDragged(double mx, double my, double dx, double dy) { return false; }
    default void mouseReleased() { }
    default boolean mouseScrolled(double mx, double my, double vertical) { return false; }
    default void filesDropped(List<Path> paths) { }
}
