import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { OptionList, type Option } from "./OptionList";
import { Popover } from "./Popover";

interface Props<T extends string> {
  value: T;
  options: Option[];
  onChange: (value: T) => void;

  label: string;
  placeholder?: string;
  id?: string;
  className?: string;
  invalid?: boolean;
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = "Choose",
  id,
  className = "",
  invalid,
}: Props<T>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        className={`picker ${invalid ? "invalid" : ""} ${className}`}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        <span className={`picker-value ${selected ? "" : "placeholder"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown size={16} className="picker-chevron" />
      </button>
      {open && (
        <Popover anchor={trigger} label={label} onClose={() => setOpen(false)}>
          <OptionList
            options={options}
            value={value}
            label={label}
            onPick={(next) => {
              onChange(next as T);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </>
  );
}
