package app.mono.mixin;

import app.mono.MonoMod;
import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Lightweight first-party optimization: drop the framerate cap while the
 * window is unfocused (30 FPS) and restore the user's setting when it returns
 * to focus. Enabled only for verified Mono sessions.
 */
@Mixin(MinecraftClient.class)
public abstract class MinecraftClientMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void monoTick(CallbackInfo ci) {
        if (!MonoMod.licensed) return;
        if (Boolean.getBoolean("mono.disableOptimizations")) return;
        MinecraftClient self = (MinecraftClient) (Object) this;
        int configured;
        try {
            configured = self.options.getMaxFps().getValue();
        } catch (Throwable ignored) {
            return;
        }
        int target = self.isWindowFocused() ? configured : Math.min(configured, 30);
        try {
            if (self.getWindow().getFramerateLimit() != target) {
                self.getWindow().setFramerateLimit(target);
            }
        } catch (Throwable ignored) {
        }
    }
}
