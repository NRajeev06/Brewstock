import { useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "./UI";
import styles from "./Modal.module.css";

export { Field, Input, Select } from "./UI";

export default function Modal({ title, onClose, children, width = 480, variant = "modal" }) {
  const dialog = useRef(null);
  const heading = useId();
  const backdropPressed = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className={`${styles.dialog} ${variant === "sheet" ? styles.sheet : ""}`}
      style={{ "--dialog-width": typeof width === "number" ? `${width}px` : width }}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { backdropPressed.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (backdropPressed.current && event.target === event.currentTarget) onClose();
        backdropPressed.current = false;
      }}
    >
      <div className={styles.content}>
        <header className={styles.heading}>
          <h2 id={heading}>{title}</h2>
          <IconButton label="Close dialog" onClick={onClose}><X aria-hidden="true" /></IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function ModalButtons({ onCancel, onSave, saveLabel = "Save", loading }) {
  return (
    <footer className={styles.actions}>
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="primary" onClick={onSave} disabled={loading}>{loading ? "Saving…" : saveLabel}</Button>
    </footer>
  );
}
