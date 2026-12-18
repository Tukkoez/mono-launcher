package dev.monooptimise;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.CloudRenderMode;
import net.minecraft.client.option.GameOptions;
import net.minecraft.client.option.GraphicsMode;
import net.minecraft.client.option.ParticlesMode;
import net.minecraft.client.option.SimpleOption;

import java.util.ArrayList;
import java.util.List;

/**
 * Applies the vanilla settings that cost the most FPS while keeping a high render distance,
 * remembering the previous values so they can be restored.
 * This is a settings preset, not a new renderer: for large gains also install Sodium, Lithium,
 * FerriteCore and the other recommended renderer mods (Mono's Optimized modpack does this automatically).
 */
public final class Perf {
    private static final List<Runnable> UNDO = new ArrayList<>();

    private static int intProperty(String key, int fallback, int min, int max) {
        try {
            int value = Integer.parseInt(System.getProperty(key, Integer.toString(fallback)).trim());
            return Math.max(min, Math.min(max, value));
        } catch (RuntimeException ignored) {
            return fallback;
        }
    }

    private static <T> void set(SimpleOption<T> option, T value) {
        T old = option.getValue();
        UNDO.add(() -> option.setValue(old));
        option.setValue(value);
    }

    public static void boost() {
        MinecraftClient mc = MinecraftClient.getInstance();
        GameOptions o = mc.options;
        if (UNDO.isEmpty()) { // only remember the user's original settings, not a previous boost
            int viewDistance = intProperty("monooptimise.viewDistance", 16, 4, 32);
            int simulationDistance = intProperty("monooptimise.simulationDistance", 12, 4, 32);
            set(o.getViewDistance(), viewDistance);
            set(o.getSimulationDistance(), simulationDistance);
            set(o.getEntityDistanceScaling(), 0.8);
            set(o.getParticles(), ParticlesMode.MINIMAL);
            set(o.getCloudRenderMode(), CloudRenderMode.OFF);
            set(o.getBiomeBlendRadius(), 1);
            set(o.getEntityShadows(), false);
            set(o.getEnableVsync(), false);
            set(o.getMaxFps(), 260);
            set(o.getMipmapLevels(), 0);
            set(o.getGraphicsMode(), GraphicsMode.FAST);
        }
        apply(mc);
    }

    public static boolean restore() {
        if (UNDO.isEmpty()) return false;
        for (int i = UNDO.size() - 1; i >= 0; i--) UNDO.get(i).run();
        UNDO.clear();
        apply(MinecraftClient.getInstance());
        return true;
    }

    private static void apply(MinecraftClient mc) {
        mc.options.write();
        if (mc.worldRenderer != null) mc.worldRenderer.reload();
    }

    private Perf() { }
}
