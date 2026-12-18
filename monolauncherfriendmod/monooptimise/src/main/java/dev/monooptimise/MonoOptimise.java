package dev.monooptimise;

import com.mojang.brigadier.CommandDispatcher;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.FabricClientCommandSource;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.text.Text;

import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.literal;

/**
 * /mono boost  -> apply the FPS preset.   /mono restore -> put your old settings back.
 * When Mono Launcher enables the instance's performance profile it passes
 * -Dmonooptimise.autoBoost=true plus optional viewDistance/simulationDistance
 * properties, which applies the same preset once the client has finished
 * loading its options (render distance defaults to 16 chunks).
 */
public class MonoOptimise implements ClientModInitializer {
    private static boolean pendingAutoBoost = false;

    @Override
    public void onInitializeClient() {
        pendingAutoBoost = Boolean.parseBoolean(System.getProperty("monooptimise.autoBoost", "false"));
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (!pendingAutoBoost) return;
            pendingAutoBoost = false;
            if (client != null && client.options != null) Perf.boost();
        });
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) -> register(dispatcher));
    }

    private static void register(CommandDispatcher<FabricClientCommandSource> d) {
        d.register(literal("mono")
            .then(literal("boost").executes(c -> {
                pendingAutoBoost = false;
                Perf.boost();
                c.getSource().sendFeedback(Text.literal("§b[Mono] §fPerformance preset applied. §7/mono restore to undo."));
                return 1;
            }))
            .then(literal("restore").executes(c -> {
                pendingAutoBoost = false;
                boolean ok = Perf.restore();
                c.getSource().sendFeedback(Text.literal(ok ? "§b[Mono] §fSettings restored." : "§b[Mono] §cNothing to restore."));
                return 1;
            })));
    }
}
