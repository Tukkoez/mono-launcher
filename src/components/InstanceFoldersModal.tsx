import { useState } from "react";
import { api, type Instance } from "../lib/api";
import { errorText } from "../lib/format";
import { Modal } from "./Modal";
import { AnyIcon, type ExtraIconName } from "./icons-extra";
import { useToast } from "./Toasts";
import { Icon, type IconName } from "./ui";

export interface FolderOption {
  id: string;
  label: string;
  hint: string;
  icon: IconName | ExtraIconName;
}

export const INSTANCE_FOLDERS: FolderOption[] = [
  { id: "resourcepacks", label: "Resource packs", hint: "Drop resource packs here to use them in-game.", icon: "layers" },
  { id: "mods", label: "Mods", hint: "Fabric mods for this instance.", icon: "puzzle" },
  { id: "saves", label: "Worlds / saves", hint: "Singleplayer worlds for this instance.", icon: "globe" },
  { id: "shaderpacks", label: "Shader packs", hint: "Iris/OptiFine shader packs.", icon: "sparkles" },
  { id: "config", label: "Config", hint: "Mod and game configuration files.", icon: "sliders" },
  { id: "screenshots", label: "Screenshots", hint: "In-game screenshots.", icon: "monitor" },
  { id: "logs", label: "Logs", hint: "Latest.log and crash reports.", icon: "terminal" },
  { id: "root", label: "Instance folder", hint: "The full instance folder on this PC.", icon: "folder" },
];

export function InstanceFoldersModal({ instance, open, onClose }: {
  instance: Instance | null;
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const openFolder = async (folder: string) => {
    if (!instance || busy) return;
    setBusy(folder);
    try {
      await api.openInstanceFolder(instance.id, folder);
      toast(`Opened ${folder === "root" ? "instance folder" : `${folder} folder`}`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      title="Instance folders"
      sub={instance ? `${instance.name} · opens in your file manager` : ""}
      size="md"
    >
      <div className="folder-grid">
        {INSTANCE_FOLDERS.map((folder) => (
          <button
            key={folder.id}
            type="button"
            className="folder-card"
            onClick={() => void openFolder(folder.id)}
            disabled={Boolean(busy)}
          >
            <span className="folder-icon">
              <AnyIcon name={busy === folder.id ? "reset" : folder.icon} size={18} className={busy === folder.id ? "spin" : undefined} />
            </span>
            <span className="col">
              <strong>{folder.label}</strong>
              <span className="muted tiny">{folder.hint}</span>
            </span>
            <Icon name="arrowRight" size={15} />
          </button>
        ))}
      </div>
      <p className="muted tiny">Missing folders are created automatically the first time you open them.</p>
    </Modal>
  );
}
