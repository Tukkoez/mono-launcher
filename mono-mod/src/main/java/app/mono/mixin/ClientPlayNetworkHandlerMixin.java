package app.mono.mixin;

import app.mono.MonoMod;
import app.mono.MonoScreen;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPlayNetworkHandler.class)
public abstract class ClientPlayNetworkHandlerMixin {
    @Inject(method = "sendChatCommand", at = @At("HEAD"), cancellable = true)
    private void monoCommand(String command, CallbackInfo ci) {
        if (command == null) return;
        String trimmed = command.trim();
        if (!trimmed.equals("mono") && !trimmed.startsWith("mono ")) return;
        ci.cancel();
        String rest = trimmed.length() > 4 ? trimmed.substring(4).trim() : "";
        MinecraftClient client = MinecraftClient.getInstance();
        client.execute(() -> {
            if (!MonoMod.licensed) {
                MonoMod.notifyPlayer(MonoMod.licenseError);
                return;
            }
            if (rest.isEmpty()) {
                client.setScreen(new MonoScreen());
            } else if (rest.equals("host")) {
                MonoMod.world.host().whenComplete((code, error) -> {
                    if (error != null) MonoMod.notifyPlayer("Could not host world: " + MonoMod.rootMessage(error));
                    else MonoMod.notifyPlayer("Hosting world " + code + ". Friends can join from Mono Launcher.");
                });
            } else if (rest.equals("stop")) {
                MonoMod.world.stop(true);
                MonoMod.notifyPlayer("Stopped hosting Mono world.");
            } else if (rest.startsWith("join ")) {
                String code = rest.substring(5).trim();
                MonoMod.world.join(code).whenComplete((joined, error) -> {
                    if (error != null) MonoMod.notifyPlayer("Could not join world: " + MonoMod.rootMessage(error));
                    else MonoMod.notifyPlayer("Joining Mono world " + joined + "…");
                });
            } else {
                MonoMod.notifyPlayer("Usage: /mono, /mono host, /mono stop, /mono join CODE");
            }
        });
    }
}
