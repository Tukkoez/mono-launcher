package dev.friendsmod.ui;

import java.lang.reflect.Method;

/** Optional bridge to the bundled MonoOptimise mod (loaded in the same client). */
public final class BoostBridge {
    private static Method boostMethod;
    private static Method restoreMethod;

    static {
        try {
            Class<?> perf = Class.forName("dev.monooptimise.Perf");
            boostMethod = perf.getMethod("boost");
            restoreMethod = perf.getMethod("restore");
        } catch (Throwable ignored) {
            boostMethod = null;
            restoreMethod = null;
        }
    }

    public static boolean available() {
        return boostMethod != null && restoreMethod != null;
    }

    /** Returns null on success, or a readable error. */
    public static String apply() {
        if (!available()) return "Mono Optimise isn't loaded in this instance.";
        try {
            boostMethod.invoke(null);
            return null;
        } catch (Throwable t) {
            return "Could not apply Mono Boost: " + root(t);
        }
    }

    /** Returns null on success, "Nothing to restore." when there's no saved state, or an error. */
    public static String restore() {
        if (!available()) return "Mono Optimise isn't loaded in this instance.";
        try {
            Object result = restoreMethod.invoke(null);
            if (Boolean.FALSE.equals(result)) return "Nothing to restore.";
            return null;
        } catch (Throwable t) {
            return "Could not restore settings: " + root(t);
        }
    }

    private static String root(Throwable t) {
        while (t.getCause() != null && t.getCause() != t) t = t.getCause();
        String msg = t.getMessage();
        return msg == null || msg.isBlank() ? t.getClass().getSimpleName() : msg;
    }

    private BoostBridge() { }
}
