"use client";
import { useEffect, useRef, useState } from "react";
type Row = { title: string; detail: string; value: string };
export default function AddressField({
  value,
  change,
  required,
}: {
  value: string;
  change: (v: string) => void;
  required: boolean;
}) {
  const worker = useRef<Worker | null>(null),
    seq = useRef(0);
  const [rows, setRows] = useState<Row[]>([]),
    [active, setActive] = useState(-1),
    [open, setOpen] = useState(false);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  useEffect(() => {
    const id = ++seq.current;
    setRows([]);
    setActive(-1);
    if (!open || value.trim().length < 2) return;
    const timer = setTimeout(() => {
      worker.current ??= new Worker("/addresses/worker.js");
      worker.current.onmessage = ({ data }) => {
        if (data.id === seq.current) setRows(data.rows);
      };
      worker.current.postMessage({ query: value, id });
    }, 140);
    return () => clearTimeout(timer);
  }, [value, open]);
  function pick(row: Row) {
    change(row.value);
    setOpen(false);
  }
  return (
    <div className="field">
      <label htmlFor="address">
        Address or venue{!required ? " (optional)" : ""}
      </label>
      <input
        id="address"
        value={value}
        maxLength={250}
        required={required}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          change(e.target.value);
          setOpen(true);
        }}
        placeholder="Street address, city or ZIP"
        role="combobox"
        autoComplete="off"
        aria-controls="addresses"
        aria-expanded={open && rows.length > 0}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? "addr-" + active : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (rows.length && open && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            setActive(
              (active +
                (e.key === "ArrowDown" ? 1 : rows.length - 1) +
                rows.length) %
                rows.length,
            );
          }
          if (e.key === "Enter" && active >= 0 && rows[active] && open) {
            e.preventDefault();
            pick(rows[active]);
          }
        }}
      />
      {open && rows.length > 0 && (
        <ul className="suggestions" role="listbox" id="addresses">
          {rows.map((row, i) => (
            <li
              key={row.value}
              id={"addr-" + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(row)}
            >
              <b>{row.title}</b>
              <small>{row.detail}</small>
            </li>
          ))}
        </ul>
      )}
      <small>
        California suggestions. You can also enter an address by hand.
      </small>
    </div>
  );
}
