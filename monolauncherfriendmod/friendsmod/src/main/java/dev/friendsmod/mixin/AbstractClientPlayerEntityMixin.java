package dev.friendsmod.mixin;

import dev.friendsmod.SkinManager;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.util.SkinTextures;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Applies Mono Account custom skins to the local player and other players. */
@Mixin(AbstractClientPlayerEntity.class)
public abstract class AbstractClientPlayerEntityMixin {
    @Inject(method = "getSkinTextures", at = @At("HEAD"), cancellable = true)
    private void friendsmod$customSkin(CallbackInfoReturnable<SkinTextures> cir) {
        SkinTextures skin = SkinManager.skinFor((AbstractClientPlayerEntity) (Object) this);
        if (skin != null) cir.setReturnValue(skin);
    }
}
