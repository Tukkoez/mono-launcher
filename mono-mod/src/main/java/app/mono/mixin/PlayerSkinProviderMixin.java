package app.mono.mixin;

import app.mono.MonoSkins;
import com.mojang.authlib.GameProfile;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.texture.PlayerSkinProvider;
import net.minecraft.client.util.SkinTextures;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Serves first-party Mono skins/capes from the staged instance textures and
 * the shared Mono skin service for verified Mono sessions. If the custom
 * texture is missing or cannot be loaded, the vanilla skin lookup result is
 * kept untouched.
 */
@Mixin(PlayerSkinProvider.class)
public abstract class PlayerSkinProviderMixin {
    @Inject(
        method = "fetchSkinTextures(Lcom/mojang/authlib/GameProfile;)Ljava/util/concurrent/CompletableFuture;",
        at = @At("RETURN"),
        cancellable = true
    )
    private void monoFetchSkinTextures(GameProfile profile, CallbackInfoReturnable<CompletableFuture<SkinTextures>> cir) {
        CompletableFuture<SkinTextures> vanilla = cir.getReturnValue();
        CompletableFuture<SkinTextures> custom = MonoSkins.fetch(profile);
        if (custom == null) return;
        CompletableFuture<SkinTextures> fallback = vanilla != null
            ? vanilla
            : CompletableFuture.completedFuture(net.minecraft.client.util.DefaultSkinHelper.getSkinTextures(profile));
        cir.setReturnValue(custom
            .thenCompose(textures -> textures != null ? CompletableFuture.completedFuture(textures) : fallback)
            .exceptionallyCompose(error -> fallback));
    }
}
