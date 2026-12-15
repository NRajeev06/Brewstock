import { cloneElement, isValidElement, useId } from "react";
import styles from "./UI.module.css";

export function Button({ variant = "secondary", className = "", type = "button", ...props }) {
  return <button type={type} className={`${styles.button} ${styles[variant]} ${className}`} {...props} />;
}

export function IconButton({ label, className = "", children, ...props }) {
  return <Button variant="ghost" aria-label={label} title={label} className={`${styles.iconButton} ${className}`} {...props}>{children}</Button>;
}

export function Field({ label, children }) {
  const id = useId();
  const control = isValidElement(children) && ["input", "select", "textarea", Input, Select].includes(children.type);
  return (
    <div className={styles.field}>
      <label htmlFor={control ? children.props.id || id : undefined}>{label}</label>
      {control ? cloneElement(children, { id: children.props.id || id }) : children}
    </div>
  );
}

export function Input({ className = "", ...props }) {
  return <input className={`${styles.control} ${className}`} {...props} />;
}

export function Select({ className = "", ...props }) {
  return <select className={`${styles.control} ${className}`} {...props} />;
}

export function Panel({ className = "", as: Element = "section", ...props }) {
  return <Element className={`${styles.panel} ${className}`} {...props} />;
}

export function Badge({ tone = "neutral", className = "", ...props }) {
  return <span className={`${styles.badge} ${styles[tone]} ${className}`} {...props} />;
}

export function Table({ className = "", ...props }) {
  return <table className={`${styles.table} ${className}`} {...props} />;
}

export function EmptyState({ title, children, error = false }) {
  return <div className={styles.empty} role={error ? "alert" : undefined}><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}

export function Skeleton({ label = "Loading…", rows = 3 }) {
  return <div role="status" className={styles.skeleton}><span className="visually-hidden">{label}</span>{Array.from({ length: rows }, (_, index) => <div key={index} aria-hidden="true" />)}</div>;
}

export function Tabs({ label, items, value, onChange, className = "" }) {
  return (
    <div role="group" aria-label={label} className={`${styles.tabs} ${className}`}>
      {items.map(({ id, label: text }) => <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
    </div>
  );
}

export function PageHeader({ title, children, className = "", as: Heading = "h1" }) {
  return <header className={`${styles.pageHeader} ${className}`}><Heading>{title}</Heading>{children && <div className={styles.pageActions}>{children}</div>}</header>;
}
