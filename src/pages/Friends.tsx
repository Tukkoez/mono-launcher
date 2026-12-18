import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, type ChatMessage, type Friend, type WorldStatus } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import { supportsBundledMods, USERNAME_RE } from "../lib/mono";
import { ConfirmModal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader } from "../components/ui";

const MAX_VOICE_MS = 120_000;
const MAX_VOICE_BYTES = 1_200_000;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function formatTime(ms: number) {
  if (!ms) return "";
  const date = new Date(ms);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return sameDay ? time : `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function decodeBase64(text: string) {
  const binary = atob(text.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sniffAudioType(bytes: Uint8Array) {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "audio/webm";
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return "audio/ogg";
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return "audio/wav";
  }
  if (bytes.length >= 8
    && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return "audio/mp4";
  return "audio/webm";
}

function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the voice recording."));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const comma = value.indexOf(",");
      if (comma < 0) reject(new Error("Could not encode the voice recording."));
      else resolve(value.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function VoicePlayer({ body }: { body: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    try {
      const bytes = decodeBase64(body);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const blob = new Blob([buffer], { type: sniffAudioType(bytes) });
      objectUrl = URL.createObjectURL(blob);
      if (active) {
        setUrl(objectUrl);
        setFailed(false);
      }
    } catch {
      if (active) setFailed(true);
    }
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [body]);

  if (failed) return <span className="muted tiny">Voice note could not be played.</span>;
  if (!url) return <span className="muted tiny">Loading voice note…</span>;
  return <audio className="voice-audio" controls preload="metadata" src={url} />;
}

function FriendAvatar({ friend }: { friend: Friend }) {
  return (
    <span className="friend-avatar">
      <PlayerAvatar />
      <span className={friend.online ? "presence-dot on" : "presence-dot"} aria-hidden="true" />
    </span>
  );
}

function ChatPanel({
  friend,
  playerName,
  onRead,
  onCopy,
  onJoin,
  joining,
  toast,
}: {
  friend: Friend;
  playerName: string;
  onRead: () => void;
  onCopy: (text: string, label: string) => void;
  onJoin: (friendName: string) => void;
  joining: boolean;
  toast: (message: string, kind?: "success" | "error" | "info") => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const newestRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  const discardRef = useRef(false);
  const aliveRef = useRef(true);

  const appendMessages = useCallback((incoming: ChatMessage[]) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev];
      for (const m of incoming) if (!seen.has(m.id)) next.push(m);
      next.sort((a, b) => a.createdAt - b.createdAt);
      return next;
    });
    newestRef.current = Math.max(newestRef.current, ...incoming.map((m) => m.createdAt));
  }, []);

  const clearRecordTimer = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      discardRef.current = true;
      clearRecordTimer();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      stopStream();
    };
  }, [clearRecordTimer, stopStream]);

  useEffect(() => {
    let cancelled = false;
    newestRef.current = 0;
    setMessages([]);
    setLoading(true);
    setErr("");
    const load = async (initial: boolean) => {
      try {
        const res = await api.listMessages(friend.name, initial ? 0 : newestRef.current);
        if (cancelled) return;
        if (initial) {
          setMessages(res.messages);
          newestRef.current = res.messages.reduce((max, m) => Math.max(max, m.createdAt), 0);
        } else {
          appendMessages(res.messages);
        }
        setErr("");
        setLoading(false);
        if (res.messages.length) {
          api.markMessagesRead(friend.name).then(onRead).catch(() => {});
        }
      } catch (e) {
        if (cancelled) return;
        if (initial) setErr(errorText(e));
        setLoading(false);
      }
    };
    void load(true);
    const timer = window.setInterval(() => { void load(false); }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [friend.name, appendMessages, onRead]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const sendText = async (e?: FormEvent) => {
    e?.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      const message = await api.sendMessage(friend.name, "text", value, 0);
      appendMessages([message]);
      setText("");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    if (recording || voiceBusy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Voice recording isn't available in this webview.", "error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!aliveRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/ogg",
        "audio/mp4",
      ].find((candidate) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      recordStartRef.current = Date.now();
      discardRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        clearRecordTimer();
        const duration = Math.min(MAX_VOICE_MS, Date.now() - recordStartRef.current);
        const chunks = chunksRef.current;
        chunksRef.current = [];
        stopStream();
        recorderRef.current = null;
        setRecording(false);
        setRecordSeconds(0);
        if (discardRef.current || !aliveRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" });
        if (duration < 350 || blob.size < 128) {
          toast("That voice note was too short.", "info");
          return;
        }
        if (duration > MAX_VOICE_MS + 500) {
          toast("Voice notes can be up to 2 minutes long.", "error");
          return;
        }
        if (blob.size > MAX_VOICE_BYTES) {
          toast("That voice note is over 1.2 MB. Record a shorter clip.", "error");
          return;
        }
        setVoiceBusy(true);
        void blobToBase64(blob)
          .then((body) => api.sendMessage(friend.name, "voice", body, Math.max(1, Math.round(duration))))
          .then((message) => { if (aliveRef.current) appendMessages([message]); })
          .catch((e) => toast(errorText(e), "error"))
          .finally(() => { if (aliveRef.current) setVoiceBusy(false); });
      };
      recorderRef.current = recorder;
      streamRef.current = stream;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - recordStartRef.current;
        setRecordSeconds(Math.min(MAX_VOICE_MS, elapsed));
        if (elapsed >= MAX_VOICE_MS && recorderRef.current && recorderRef.current.state !== "inactive") {
          try { recorderRef.current.stop(); } catch { /* ignore */ }
        }
      }, 250);
    } catch (e) {
      stopStream();
      toast(errorText(e), "error");
    }
  };

  const finishRecording = () => {
    discardRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
  };

  const cancelRecording = () => {
    discardRef.current = true;
    clearRecordTimer();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    stopStream();
    setRecording(false);
    setRecordSeconds(0);
  };

  const hosting = friend.hosting && friend.host;
  const me = playerName.toLowerCase();

  return (
    <div className="panel chat-panel">
      <div className="chat-head">
        <FriendAvatar friend={friend} />
        <div className="col friend-copy">
          <strong>{friend.name}</strong>
          <span className="muted tiny">
            {friend.online ? "Online on Mono" : "Offline"}
            {hosting ? ` · hosting at ${friend.host}` : ""}
          </span>
        </div>
        {hosting && (
          <div className="friend-actions">
            <button type="button" className="ghost small with-icon" onClick={() => onCopy(friend.host!, `Copied ${friend.name}'s host address`)}>
              <Icon name="copy" size={13} />Copy address
            </button>
            <button type="button" className="solid small with-icon" disabled={joining} onClick={() => onJoin(friend.name)}>
              <AnyIcon name="globe" size={13} />Join world
            </button>
          </div>
        )}
      </div>

      <div className="chat-messages" ref={listRef}>
        {loading ? (
          <p className="muted small-text chat-empty">Loading messages…</p>
        ) : err ? (
          <p className="error">{err}</p>
        ) : messages.length === 0 ? (
          <p className="muted small-text chat-empty">No messages with {friend.name} yet. Say hi or record a voice note below.</p>
        ) : (
          messages.map((message) => {
            const mine = message.from.toLowerCase() === me;
            return (
              <div key={message.id} className={mine ? "chat-bubble mine" : "chat-bubble"}>
                {message.kind === "voice" ? (
                  <div className="chat-voice">
                    <span className="tiny muted">Voice note · {formatDuration(message.durationMs)}</span>
                    <VoicePlayer body={message.body} />
                  </div>
                ) : (
                  <p className="chat-text">{message.body}</p>
                )}
                <span className="chat-meta">
                  {mine ? "You" : friend.name} · {formatTime(message.createdAt)}
                </span>
              </div>
            );
          })
        )}
      </div>

      <form className="chat-composer" onSubmit={sendText}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={recording ? "Recording voice note…" : `Message ${friend.name}…`}
          maxLength={4000}
          aria-label={`Message ${friend.name}`}
          disabled={recording}
        />
        {recording ? (
          <>
            <span className="chat-recording" role="status"><span className="status-dot" />{formatDuration(recordSeconds)} / 2:00</span>
            <button type="button" className="solid small" onClick={finishRecording}>Send</button>
            <button type="button" className="ghost small" onClick={cancelRecording}>Cancel</button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="soft icon-only"
              onClick={() => void startRecording()}
              disabled={voiceBusy || sending}
              aria-label="Record voice note"
              title="Record a voice note (up to 2 minutes)"
            >
              <AnyIcon name={voiceBusy ? "reset" : "mic"} size={16} className={voiceBusy ? "spin" : undefined} />
            </button>
            <button type="submit" className="solid with-icon" disabled={sending || !text.trim() || voiceBusy}>
              <Icon name="arrowRight" size={15} />{sending ? "Sending…" : "Send"}
            </button>
          </>
        )}
      </form>
      {recording && (
        <p className="muted tiny chat-record-hint">
          Recording a voice note — press Send when finished or Cancel to discard it. Notes are limited to 2 minutes and 1.2 MB.
        </p>
      )}
    </div>
  );
}

function FriendRow({
  friend,
  selected,
  unread,
  joining,
  onSelect,
  onCopy,
  onJoin,
  onRemove,
}: {
  friend: Friend;
  selected: boolean;
  unread: number;
  joining: boolean;
  onSelect: () => void;
  onCopy: (text: string, label: string) => void;
  onJoin: (friendName: string) => void;
  onRemove: (friend: Friend) => void;
}) {
  const hosting = friend.hosting && friend.host;
  return (
    <li className={`friend-row${friend.online ? " online" : ""}${selected ? " selected" : ""}`}>
      <div
        className="friend-row-main"
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
      >
        <FriendAvatar friend={friend} />
        <span className="col friend-copy">
          <span className="friend-name-line">
            <strong>{friend.name}</strong>
            {friend.online ? (
              <span className="tag lock-tag signed-tag"><AnyIcon name="check" size={11} />Online</span>
            ) : (
              <span className="tag lock-tag">Offline</span>
            )}
            {hosting && (
              <span className="tag host-tag"><AnyIcon name="globe" size={11} />Hosting</span>
            )}
            {unread > 0 && (
              <span className="unread-badge" aria-label={`${unread} unread ${unread === 1 ? "message" : "messages"}`}>{unread > 99 ? "99+" : unread}</span>
            )}
          </span>
          {hosting ? (
            <span className="friend-world">
              <code title={friend.host!}>{friend.host}</code>
              <button
                type="button"
                className="icon-btn"
                onClick={(e) => { e.stopPropagation(); onCopy(friend.host!, `Copied ${friend.name}'s host address`); }}
                aria-label={`Copy ${friend.name}'s host address`}
                title="Copy host address"
              >
                <Icon name="copy" size={14} />
              </button>
            </span>
          ) : (
            <span className="muted tiny">
              {friend.online
                ? "Online on Mono · not hosting a world right now"
                : "Offline · their host address appears here when they host"}
            </span>
          )}
        </span>
      </div>
      <div className="friend-actions">
        {hosting && (
          <button
            type="button"
            className="solid small with-icon"
            disabled={joining}
            onClick={() => onJoin(friend.name)}
          >
            <AnyIcon name="globe" size={13} />Join
          </button>
        )}
        <button
          type="button"
          className="icon-btn danger-hover"
          onClick={() => onRemove(friend)}
          aria-label={`Remove ${friend.name} from friends`}
          title="Remove friend"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
    </li>
  );
}

export function Friends({ c }: { c: Ctx }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Friend | null>(null);
  const [removing, setRemoving] = useState(false);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [hostBusy, setHostBusy] = useState(false);
  const [world, setWorld] = useState<WorldStatus | null>(null);
  const [worldErr, setWorldErr] = useState<string | null>(null);

  const player = c.accounts.accounts.find((a) => a.id === c.accounts.active);
  const signedIn = Boolean(player?.signedIn);
  const friends = c.friends;
  const active = c.active;
  const activeRunning = Boolean(active && c.game.running[active.id]);
  const modSupported = supportsBundledMods(active);
  const accepted = friends?.friends ?? [];
  const selected = accepted.find((f) => f.name === selectedName) ?? null;

  useEffect(() => {
    setWorld(null);
    setWorldErr(null);
    if (!active || !activeRunning || !signedIn || !modSupported) return;
    let alive = true;
    const check = async () => {
      try {
        const status = await api.worldStatus(active.id);
        if (alive) setWorld(status);
      } catch {
        if (alive) setWorld(null);
      }
    };
    void check();
    const timer = window.setInterval(check, 3500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [active?.id, activeRunning, signedIn, modSupported]);

  useEffect(() => {
    if (selectedName && friends && !friends.friends.some((f) => f.name === selectedName)) {
      setSelectedName(null);
    }
  }, [friends, selectedName]);

  useEffect(() => {
    if (!selectedName && accepted.length > 0) setSelectedName(accepted[0].name);
  }, [accepted, selectedName]);

  const handleRead = useCallback(() => {
    void c.refreshUnread();
  }, [c.refreshUnread]);

  const sendRequest = async () => {
    if (sending) return;
    const username = name.trim();
    if (!USERNAME_RE.test(username)) {
      toast("Enter a Mono Account username (3–16 letters, digits or underscores).", "error");
      return;
    }
    setSending(true);
    try {
      const next = await api.requestFriend(username);
      c.setFriends(next);
      setName("");
      const nowFriend = next.friends.find((f) => f.name.toLowerCase() === username.toLowerCase());
      toast(nowFriend ? `You and ${nowFriend.name} are now friends` : `Friend request sent to ${username}`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setSending(false);
    }
  };

  const act = async (friendName: string, action: "accept" | "decline" | "cancel", label: string) => {
    if (busyName) return;
    setBusyName(friendName);
    try {
      const next = action === "accept"
        ? await api.acceptFriend(friendName)
        : await api.removeFriend(friendName);
      c.setFriends(next);
      toast(label, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusyName(null);
    }
  };

  const removeFriend = async () => {
    if (!removeTarget || removing) return;
    const target = removeTarget;
    setRemoving(true);
    try {
      c.setFriends(await api.removeFriend(target.name));
      if (selectedName === target.name) setSelectedName(null);
      toast(`Removed ${target.name} from friends`, "success");
      setRemoveTarget(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setRemoving(false);
    }
  };

  const copy = async (text: string, label: string) => {
    if (await copyText(text)) toast(label, "success");
    else toast("Couldn't access the clipboard", "error");
  };

  const hostWorld = async () => {
    if (!active || hostBusy) return;
    if (!modSupported) {
      toast("World hosting needs Minecraft 1.21.1 on Vanilla, Fabric or Quilt.", "error");
      return;
    }
    if (!activeRunning) {
      toast("Launch Minecraft and load a singleplayer world first.", "info");
      c.openLaunch(active.id);
      return;
    }
    setHostBusy(true);
    setWorldErr(null);
    try {
      const status = await api.hostWorld(active.id);
      setWorld(status);
      toast(status.address ? `Hosting your world at ${status.address}` : "Hosting your world for friends", "success");
      await c.refreshFriends().catch(() => {});
    } catch (e) {
      const message = errorText(e);
      setWorldErr(message);
      toast(message, "error");
    } finally {
      setHostBusy(false);
    }
  };

  const stopHosting = async () => {
    if (!active || hostBusy) return;
    setHostBusy(true);
    setWorldErr(null);
    try {
      const status = await api.stopWorld(active.id);
      setWorld((prev) => (prev
        ? { ...prev, hosting: false, address: null, joining: status.joining }
        : { ...status, hosting: false, address: null }));
      const fresh = await api.worldStatus(active.id).catch(() => null);
      if (fresh) setWorld(fresh);
      await c.refreshFriends().catch(() => {});
      toast("Stopped hosting your world", "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setHostBusy(false);
    }
  };

  const joinWorld = async (raw?: string) => {
    const supplied = (raw ?? joinInput).trim();
    if (!USERNAME_RE.test(supplied)) {
      toast("Enter your friend's Mono username (3–16 letters, digits or underscores).", "error");
      return;
    }
    if (!active) {
      toast("Create or select an instance first.", "error");
      return;
    }
    if (!signedIn) {
      toast("Sign in to your Mono Account first.", "error");
      return;
    }
    if (!modSupported) {
      toast("Joining a friend's world needs Minecraft 1.21.1 on Vanilla, Fabric or Quilt.", "error");
      return;
    }
    const known = accepted.find((f) => f.name.toLowerCase() === supplied.toLowerCase());
    const friendName = known?.name ?? supplied;
    if (player && friendName.toLowerCase() === player.name.toLowerCase()) {
      toast("That's your own username — enter a friend's name to join their world.", "error");
      return;
    }
    if (raw) setJoinInput(friendName);
    if (activeRunning) {
      if (joining) return;
      setJoining(true);
      setWorldErr(null);
      try {
        const status = await api.joinWorld(active.id, friendName);
        setWorld((prev) => (prev
          ? { ...prev, joining: status.joining }
          : {
              hosting: false,
              address: null,
              joining: true,
              loggedIn: true,
              username: player?.name ?? null,
              backend: null,
              error: null,
            }));
        toast(`Joining ${friendName}'s world…`, "success");
      } catch (e) {
        toast(errorText(e), "error");
      } finally {
        setJoining(false);
      }
      return;
    }
    c.setPendingJoinFriend(friendName);
    c.openLaunch(active.id);
    toast(`Launch ${active.name} to join ${friendName}'s world`, "info");
  };

  const unreadFor = (friendName: string) => {
    const direct = c.unread[friendName];
    if (direct !== undefined) return direct;
    const key = Object.keys(c.unread).find((k) => k.toLowerCase() === friendName.toLowerCase());
    return key ? c.unread[key] : 0;
  };

  if (!signedIn) {
    return (
      <section>
        <PageHeader kicker="Friends" title="Play together" sub="Sync friends, messages and hosted worlds through your Mono Account." />
        <EmptyState
          icon="user"
          title="Sign in to Mono Accounts to use Friends"
          action={
            <button className="solid with-icon" onClick={() => c.navigate("Accounts")}>
              <Icon name="user" size={15} />Open Accounts
            </button>
          }
        >
          Friend lists, online status, text and voice messaging and world hosting live on the hosted FriendsMod account service and sync across every PC you sign in on. Enter your Mono Account password in Accounts or when launching.
        </EmptyState>
      </section>
    );
  }

  const onlineCount = accepted.filter((f) => f.online).length;
  const hostingCount = accepted.filter((f) => f.hosting && f.host).length;
  const incoming = friends?.incoming ?? [];
  const outgoing = friends?.outgoing ?? [];
  const unreadTotal = Object.values(c.unread).reduce((sum, n) => sum + n, 0);
  const hostingAddress = world?.hosting ? world.address : null;

  return (
    <section>
      <PageHeader
        kicker="Friends"
        title="Play together"
        sub={`Synced as ${player?.name}. Friends, chat, voice notes and hosted worlds stay in sync across every PC signed in to your Mono Account.`}
        actions={
          <button
            className="soft with-icon"
            onClick={() => void Promise.all([c.refreshFriends(), c.refreshUnread()]).catch((e) => toast(errorText(e), "error"))}
          >
            <AnyIcon name="refresh" size={15} />Refresh
          </button>
        }
      />

      <div className="friend-stats">
        <span className="friend-stat"><strong>{accepted.length}</strong> {accepted.length === 1 ? "friend" : "friends"}</span>
        <span className="friend-stat"><span className="presence-dot on" />{onlineCount} online</span>
        <span className="friend-stat"><AnyIcon name="globe" size={13} />{hostingCount} hosting</span>
        <span className="friend-stat"><AnyIcon name="mic" size={13} />{unreadTotal} unread</span>
        <span className="friend-stat muted">Auto-syncs every 25s</span>
      </div>

      <div className="friends-layout">
        <div className="panel friend-share-panel">
          <div className="panel-head">
            <div>
              <h2>Host your world</h2>
              <p className="muted small-text">
                FriendsMod opens your loaded singleplayer world to LAN and publishes your host address through the
                FriendsMod backend. Friends join by your username from their Friends page. Hosting needs no extra
                mods or downloads.
              </p>
            </div>
            <span className="tag host-tag"><AnyIcon name="globe" size={12} />Your PC hosts</span>
          </div>

          {world?.hosting ? (
            <div className="shared-world-card">
              <div className="shared-world-head">
                <span className="setting-icon"><AnyIcon name="globe" size={17} /></span>
                <div className="col">
                  <span className="tiny muted">Shared with friends right now</span>
                  <strong className="shared-world-address">{hostingAddress ?? "Publishing address…"}</strong>
                </div>
              </div>
              <div className="shared-world-actions">
                {hostingAddress && (
                  <button type="button" className="solid with-icon" onClick={() => copy(hostingAddress, "Host address copied — friends can also see it in their Friends list")}>
                    <Icon name="copy" size={15} />Copy address
                  </button>
                )}
                <button type="button" className="soft" onClick={stopHosting} disabled={hostBusy}>
                  {hostBusy ? "Stopping…" : "Stop hosting"}
                </button>
              </div>
              <p className="muted tiny">
                Friends see this address in their Friends list while you're online and hosting. Hosted worlds connect
                directly from your friend's PC to your address — if they can't connect, forward Minecraft's TCP port on
                your router. It clears when you stop hosting or close Minecraft.
              </p>
            </div>
          ) : (
            <>
              {active ? (
                <>
                  <div className="host-target">
                    <span className="col">
                      <span className="tiny muted">Active instance</span>
                      <strong>{active.name}</strong>
                      <span className="muted tiny">Minecraft {active.mcVersion} · {active.loader}</span>
                    </span>
                    {activeRunning ? (
                      <button type="button" className="solid with-icon" onClick={hostWorld} disabled={hostBusy || !modSupported}>
                        <AnyIcon name={hostBusy ? "reset" : "globe"} size={15} className={hostBusy ? "spin" : undefined} />
                        {hostBusy ? "Opening world…" : "Host loaded world"}
                      </button>
                    ) : (
                      <button type="button" className="solid with-icon" onClick={() => c.openLaunch(active.id)}>
                        <Icon name="play" size={14} />Launch Minecraft
                      </button>
                    )}
                  </div>
                  {!modSupported && (
                    <p className="muted tiny friend-host-warning">
                      <AnyIcon name="info" size={12} /> World hosting needs Minecraft 1.21.1 on Vanilla, Fabric or Quilt. This instance launches normally without FriendsMod, but you can still use launcher chat and voice notes.
                    </p>
                  )}
                  {modSupported && !activeRunning && (
                    <p className="muted tiny">
                      Launch {active.name}, load a singleplayer world, then come back and press <strong>Host loaded world</strong> — or run <kbd>/host</kbd> in Minecraft chat.
                    </p>
                  )}
                  {modSupported && activeRunning && (
                    <p className="muted tiny">
                      Minecraft is running. Load a singleplayer world first, then press <strong>Host loaded world</strong> (or run <kbd>/host</kbd> in-game). Waiting for a world to open will show an error here.
                    </p>
                  )}
                  {modSupported && activeRunning && world && !world.loggedIn && (
                    <p className="muted tiny">
                      FriendsMod is still signing in with your Mono Account — hosting works once it's connected.
                    </p>
                  )}
                </>
              ) : (
                <p className="muted small-text">
                  Create or select an instance first. <button type="button" className="link-btn" onClick={() => c.navigate("Instances")}>Open Instances</button>
                </p>
              )}
              {worldErr && <p className="error">{worldErr}</p>}
            </>
          )}

          <div className="host-steps friend-host-steps">
            <span><b>1</b>Use Minecraft 1.21.1 (Vanilla, Fabric or Quilt)</span>
            <span><b>2</b>Load a singleplayer world</span>
            <span><b>3</b>Press Host world or run /host</span>
            <span><b>4</b>Friends join by your username</span>
          </div>

          <div className="quick-join">
            <label className="field">Join a friend's world with {active?.name ?? "your active instance"}
              <div className="quick-join-row">
                <input
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Friend's username"
                  maxLength={16}
                  spellCheck={false}
                  autoComplete="off"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void joinWorld(); } }}
                />
                <button type="button" className="soft with-icon" onClick={() => void joinWorld()} disabled={joining || !joinInput.trim()}>
                  <AnyIcon name="globe" size={15} />{joining ? "Joining…" : "Join world"}
                </button>
              </div>
            </label>
            <p className="muted tiny">
              {activeRunning
                ? "Mono asks FriendsMod inside Minecraft to connect to that friend's host address."
                : "Mono opens the launch dialog and joins automatically once Minecraft starts and FriendsMod has signed in."}
            </p>
          </div>
        </div>

        <div className="panel friend-add-panel">
          <div className="panel-head">
            <div>
              <h2>Add a friend</h2>
              <p className="muted small-text">Send a request by Mono Account username. They accept it on any PC and you both stay in sync.</p>
            </div>
          </div>
          <form className="friend-add-form" onSubmit={(e) => { e.preventDefault(); void sendRequest(); }}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mono username"
              maxLength={16}
              aria-label="Friend's Mono Account username"
              autoComplete="off"
              spellCheck={false}
            />
            <button className="solid with-icon" disabled={sending || !name.trim()}>
              <AnyIcon name="users" size={15} />{sending ? "Sending…" : "Send request"}
            </button>
          </form>
          {outgoing.length > 0 && (
            <div className="friend-pending">
              <span className="tiny muted">Sent requests</span>
              <ul className="friend-chip-list">
                {outgoing.map((reqName) => (
                  <li key={reqName}>
                    <span>{reqName}</span>
                    <button type="button" className="ghost tiny" disabled={busyName === reqName} onClick={() => act(reqName, "cancel", `Cancelled request to ${reqName}`)}>
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {incoming.length > 0 && (
        <div className="friend-requests-block">
          <div className="section-head">
            <div>
              <h2>Friend requests <span className="tag inv">{incoming.length}</span></h2>
              <p className="muted small-text">Accept to add them to your friends list, or decline to remove the request.</p>
            </div>
          </div>
          <ul className="friend-request-list">
            {incoming.map((reqName) => (
              <li key={reqName}>
                <PlayerAvatar />
                <span className="col friend-copy">
                  <strong>{reqName}</strong>
                  <span className="muted tiny">wants to be friends</span>
                </span>
                <div className="friend-actions">
                  <button type="button" className="ghost small" disabled={busyName === reqName} onClick={() => act(reqName, "decline", `Declined ${reqName}'s request`)}>
                    Decline
                  </button>
                  <button type="button" className="solid small with-icon" disabled={busyName === reqName} onClick={() => act(reqName, "accept", `You and ${reqName} are now friends`)}>
                    <Icon name="check" size={13} />Accept
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="section-head friends-head">
        <div>
          <h2>Your friends</h2>
          <p className="muted small-text">Online status updates automatically while Mono is open. Select a friend to chat or send a voice note; their host address and a Join button appear here while they host.</p>
        </div>
      </div>

      {accepted.length === 0 ? (
        <EmptyState icon="user" title="No friends yet">
          Add someone by their Mono username above. Once they accept, you can chat, send voice notes, see when they're online and join their world by username while they host.
        </EmptyState>
      ) : (
        <div className="friends-chat-layout">
          <ul className="friend-list">
            {accepted.map((f) => (
              <FriendRow
                key={f.name}
                friend={f}
                selected={selectedName === f.name}
                unread={unreadFor(f.name)}
                joining={joining}
                onSelect={() => setSelectedName(f.name)}
                onCopy={copy}
                onJoin={(friendName) => void joinWorld(friendName)}
                onRemove={setRemoveTarget}
              />
            ))}
          </ul>
          {selected ? (
            <ChatPanel
              key={selected.name}
              friend={selected}
              playerName={player!.name}
              onRead={handleRead}
              onCopy={copy}
              onJoin={(friendName) => void joinWorld(friendName)}
              joining={joining}
              toast={toast}
            />
          ) : (
            <div className="panel chat-panel chat-empty-panel">
              <span className="empty-icon"><AnyIcon name="users" size={24} /></span>
              <strong>Select a friend to chat</strong>
              <p className="muted small-text">Text messages and voice notes sync through Mono Accounts, and you can join their world from here.</p>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(removeTarget)}
        onClose={() => { if (!removing) setRemoveTarget(null); }}
        onConfirm={removeFriend}
        busy={removing}
        danger
        confirmLabel="Remove friend"
        title="Remove friend?"
      >
        Remove <strong>{removeTarget?.name}</strong> from your friends list? They stay on Mono Accounts and will no longer be able to message you, see your host address or join your world.
      </ConfirmModal>
    </section>
  );
}
