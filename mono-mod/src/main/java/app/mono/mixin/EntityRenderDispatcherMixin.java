package app.mono.mixin;

import app.mono.MonoMod;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.entity.EntityRenderDispatcher;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Distance-culls distant entities that are well beyond normal gameplay range
 * to cut draw calls on busy servers. Configurable with -Dmono.cullDistance=N
 * (0 disables it).
 */
@Mixin(EntityRenderDispatcher.class)
public abstract class EntityRenderDispatcherMixin {
    @Inject(method = "render", at = @At("HEAD"), cancellable = true)
    private void monoCullEntity(Entity entity, double x, double y, double z, float yaw, float tickDelta,
                                MatrixStack matrices, VertexConsumerProvider vertexConsumers, int light,
                                CallbackInfo ci) {
        if (!MonoMod.licensed || Boolean.getBoolean("mono.disableOptimizations")) return;
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.player == null || entity == client.player) return;
        double limit = Double.parseDouble(System.getProperty("mono.cullDistance", "128"));
        if (limit <= 0) return;
        if (x * x + y * y + z * z > limit * limit && !entity.isGlowing()) {
            ci.cancel();
        }
    }
}
