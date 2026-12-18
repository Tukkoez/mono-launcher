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
 * Applies the vanilla settings that cost the most FPS, remembering the previous values so they can be restored.
 * This is a settings preset, not a new renderer: for large gains also install Sodium + Lithium + FerriteCore.
 */
public final class Perf {
    private static final List<Runnable> UNDO = new ArrayList<>();

    private static <T> void set(SimpleOption<T> option, T value) {
        T old = option.getValue();
        UNDO.add(() -> option.setValue(old));
        option.setValue(value);
    }

    public static void boost() {
        MinecraftClient mc = MinecraftClient.getInstance();
        GameOptions o = mc.options;
        if (UNDO.isEmpty()) { // only remember the user's original settings, not a previous boost
            set(o.getViewDistance(), 8);
            set(o.getSimulationDistance(), 6);
            set(o.getEntityDistanceScaling(), 0.6);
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
