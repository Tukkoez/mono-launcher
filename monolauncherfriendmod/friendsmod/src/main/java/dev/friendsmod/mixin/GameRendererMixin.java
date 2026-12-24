package dev.friendsmod.mixin;

import dev.friendsmod.ui.UiConfig;
import net.minecraft.client.option.GameOptions;
import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Keeps a minimum frosted blur radius behind glass menus so the translucent
 * Mono Glass surfaces always have a blurred backdrop to refract, even
 * when the vanilla "Menu Background Blurriness" option is set low or off.
 */
@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    private static final int FRIENDSMOD_MIN_GLASS_BLUR = 6;

    @Redirect(method = "renderBlur", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/client/option/GameOptions;getMenuBackgroundBlurrinessValue()I"))
    private int friendsmod$glassBlurRadius(GameOptions options) {
        int value = options.getMenuBackgroundBlurrinessValue();
        return UiConfig.blur() ? Math.max(value, FRIENDSMOD_MIN_GLASS_BLUR) : value;
    }
}
