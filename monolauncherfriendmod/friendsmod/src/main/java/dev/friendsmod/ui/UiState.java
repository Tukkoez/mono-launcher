package dev.friendsmod.ui;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Session-only UI state: recent direct messages and a transient notice line. */
public final class UiState {
    public record Dm(String friend, String text, long ts, boolean outgoing) { }

    private static final List<Dm> DMS = new CopyOnWriteArrayList<>();
    private static final int MAX_DMS = 160;

    private static volatile String noticeText = "";
    private static volatile boolean noticeError = false;
    private static volatile long noticeAt = 0;

    public static void incoming(String from, String text, long ts) {
        if (from == null || from.isBlank() || text == null) return;
        add(new Dm(from, text, ts > 0 ? ts : System.currentTimeMillis(), false));
    }

    public static void outgoing(String to, String text) {
        if (to == null || to.isBlank() || text == null) return;
        add(new Dm(to, text, System.currentTimeMillis(), true));
    }

    private static void add(Dm dm) {
        DMS.add(dm);
        while (DMS.size() > MAX_DMS) DMS.remove(0);
    }

    /** Newest-last list of messages exchanged with a friend. */
    public static List<Dm> messagesWith(String friend) {
        List<Dm> out = new ArrayList<>();
        if (friend == null) return out;
        for (Dm dm : DMS) {
            if (dm.friend() != null && dm.friend().equalsIgnoreCase(friend)) out.add(dm);
        }
        if (out.size() > 40) out = new ArrayList<>(out.subList(out.size() - 40, out.size()));
        return out;
    }

    public static void notice(String text, boolean error) {
        noticeText = text == null ? "" : text;
        noticeError = error;
        noticeAt = System.currentTimeMillis();
    }

    public static void clearNotice() {
        noticeText = "";
        noticeError = false;
        noticeAt = 0;
    }

    public static String noticeText() { return noticeText; }
    public static boolean noticeError() { return noticeError; }
    public static long noticeAt() { return noticeAt; }

    private UiState() { }
}
