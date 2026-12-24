package dev.friendsmod.mixin;

import dev.friendsmod.ui.UiDraw;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.tooltip.TooltipBackgroundRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Replaces the flat vanilla tooltip box with a compact dark-glass card. */
@Mixin(TooltipBackgroundRenderer.class)
public abstract class TooltipBackgroundMixin {
    @Inject(method = "render(Lnet/minecraft/client/gui/DrawContext;IIIII)V", at = @At("HEAD"), cancellable = true)
    private static void friendsmod$glassTooltip(DrawContext ctx, int x, int y, int width, int height, int z, CallbackInfo ci) {
        UiDraw.shadow(ctx, x, y, width, height, 5);
        UiDraw.drawGlassRect(ctx, x, y, width, height, 5, 0xF21A1E26, 0xEB12151B, 0x47FFFFFF, true);
        ci.cancel();
    }
}
