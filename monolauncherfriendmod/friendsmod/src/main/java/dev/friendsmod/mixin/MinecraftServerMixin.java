package dev.friendsmod.mixin;

import dev.friendsmod.Hosting;
import net.minecraft.server.MinecraftServer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Lets a host run their opened integrated world in offline mode so non-Mojang-session players can join. */
@Mixin(MinecraftServer.class)
public abstract class MinecraftServerMixin {
    @Inject(method = "isOnlineMode", at = @At("HEAD"), cancellable = true)
    private void friendsmod$offlineMode(CallbackInfoReturnable<Boolean> cir) {
        if (Hosting.offlineMode) cir.setReturnValue(false);
    }
}
