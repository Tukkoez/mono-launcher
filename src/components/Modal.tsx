import { useEffect, useId, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { Icon } from "./ui";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}

export function Modal({ open, onClose, title, sub, children, footer, size = "md" }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
                                                                            
      const first = dialog.querySelector<HTMLElement>(
        "[data-autofocus], .modal-body input:not([disabled]), .modal-body select:not([disabled]), .modal-body textarea:not([disabled])",
      );
      if (first) first.focus({ preventScroll: true });
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal modal-${size}`}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClose={() => {
        const previous = restoreRef.current;
        restoreRef.current = null;
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        className="modal-card"
        initial={false}
        animate={open ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: "spring", stiffness: 440, damping: 34, mass: 0.8 }}
      >
        <header className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {sub && <p className="muted small-text">{sub}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </motion.div>
    </dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  danger?: boolean;
}

export function ConfirmModal({ open, onClose, onConfirm, title, children, confirmLabel = "Confirm", busy, danger }: ConfirmProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button className="ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className={danger ? "solid danger" : "solid"} onClick={onConfirm} disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-text">{children}</p>
    </Modal>
  );
}
