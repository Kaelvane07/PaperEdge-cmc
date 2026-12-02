import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { OptionList, type Option } from "./OptionList";
import { Popover } from "./Popover";

interface Props {
  value: string;
  suggestions: Option[];
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  maxLength?: number;
}

export function SuggestInput({ value, suggestions, onChange, label, placeholder, maxLength }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <div ref={box} className="suggest">
      <input
        className="input"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {suggestions.length > 0 && (
        <button
          type="button"
          className="suggest-open"
          aria-label={`Saved: ${label}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={16} className="picker-chevron" />
        </button>
      )}
      {open && (
        <Popover anchor={box} label={label} onClose={() => setOpen(false)}>
          <OptionList
            options={suggestions}
            value={value}
            label={label}
            onPick={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </div>
  );
}
