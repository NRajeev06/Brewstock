import { Children, cloneElement, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import Modal from "./Modal";
import { Button } from "./UI";

export function ResponsiveRow({ columns, summary, numeric = [], children, ...props }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <tr {...props} className="responsive-row" data-expanded={expanded}>
      {Children.map(children, (cell, index) => cloneElement(cell, {
        "data-field": columns[index],
        "data-detail": summary.includes(index) ? undefined : "",
        "data-numeric": numeric.includes(index) ? "" : undefined,
      }))}
      <td className="row-details">
        <Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Hide details" : "Show details"}
        </Button>
      </td>
    </tr>
  );
}

export function ListFilters({ children, label = "Filters" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="desktop-filters">{children}</div>
      <div className="mobile-filters"><Button onClick={() => setOpen(true)}><SlidersHorizontal aria-hidden="true" />{label}</Button></div>
      {open && <Modal variant="sheet" title={label} onClose={() => setOpen(false)}>
        <div className="sheet-filters">{children}</div>
        <Button variant="primary" onClick={() => setOpen(false)}>Show results</Button>
      </Modal>}
    </>
  );
}
