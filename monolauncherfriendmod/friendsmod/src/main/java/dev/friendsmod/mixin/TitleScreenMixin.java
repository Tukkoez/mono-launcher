package dev.friendsmod.mixin;

import dev.friendsmod.ui.MonoBaseScreen;
import dev.friendsmod.ui.UiConfig;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Replaces the vanilla rotating cube-map on the title screen with Mono's Midnight Mirror panorama. */
@Mixin(TitleScreen.class)
public abstract class TitleScreenMixin {
    @Inject(method = "renderPanoramaBackground", at = @At("HEAD"), cancellable = true)
    private void friendsmod$customPanorama(DrawContext ctx, float delta, CallbackInfo ci) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) return;
        int w = client.getWindow().getScaledWidth();
        int h = client.getWindow().getScaledHeight();
        MonoBaseScreen.drawMonoPanorama(ctx, w, h);
        float dim = Math.max(18f, Math.min(36f, UiConfig.dim() * 0.42f));
        int topAlpha = Math.round(dim / 100f * 255f);
        int bottomAlpha = Math.min(255, Math.round(topAlpha * 1.18f));
        ctx.fillGradient(0, 0, w, h, (topAlpha << 24) | 0x0B0E14, (bottomAlpha << 24) | 0x05070A);
        ci.cancel();
    }
}
