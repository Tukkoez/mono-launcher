package dev.friendsmod.mixin;

import dev.friendsmod.ui.VanillaGlass;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Redirects vanilla {@code drawGuiTexture} sprites for widgets/HUD into the
 * Mono liquid-glass renderer. The 4-arg overload delegates here, so buttons,
 * sliders, text fields, checkboxes, tabs, scrollbars, popups and the hotbar
 * are all covered by one hook.
 */
@Mixin(DrawContext.class)
public abstract class DrawContextMixin {
    @Inject(method = "drawGuiTexture(Lnet/minecraft/util/Identifier;IIIII)V", at = @At("HEAD"), cancellable = true)
    private void friendsmod$glassGuiTexture(Identifier texture, int x, int y, int z, int width, int height, CallbackInfo ci) {
        if (texture == null || !"minecraft".equals(texture.getNamespace())) return;
        if (VanillaGlass.draw((DrawContext) (Object) this, texture.getPath(), x, y, width, height)) ci.cancel();
    }
}
