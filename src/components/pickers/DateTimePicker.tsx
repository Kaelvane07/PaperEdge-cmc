import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { fromLocalValue, monthGrid, sameDay, toLocalValue } from "../../lib/datetime";
import { Popover } from "./Popover";

const WEEK = ["S", "M", "T", "W", "T", "F", "S"];
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

function Calendar({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState(() => fromLocalValue(value) ?? new Date());
  const [month, setMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
  const [hour, setHour] = useState(() => String(date.getHours()).padStart(2, "0"));
  const [minute, setMinute] = useState(() => String(date.getMinutes()).padStart(2, "0"));
  const grid = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);

  useEffect(() => {
    if (!focusDay.current) return;
    focusDay.current = false;
    grid.current?.querySelector<HTMLElement>("[aria-pressed='true']")?.focus();
  }, [date]);

  const commit = (next: Date) => {
    setDate(next);
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    onChange(toLocalValue(next));
  };
  const pickDay = (day: Date) =>
    commit(new Date(day.getFullYear(), day.getMonth(), day.getDate(), date.getHours(), date.getMinutes()));
  const setTime = (unit: "hour" | "minute", raw: string) => {
    if (!/^\d{0,2}$/.test(raw) || Number(raw) > (unit === "hour" ? 23 : 59)) return;
    (unit === "hour" ? setHour : setMinute)(raw);
    if (!raw) return;
    const next = new Date(date);
    if (unit === "hour") next.setHours(Number(raw));
    else next.setMinutes(Number(raw));
    commit(next);
  };
  const now = () => {
    onChange(toLocalValue(new Date()));
    onDone();
  };
  const onDayKey = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    focusDay.current = true;
    pickDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + step));
  };
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const today = new Date();

  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" className="btn icon ghost" aria-label="Previous month" onClick={() => turn(-1)}>
          <ChevronLeft size={16} />
        </button>
        <b>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b>
        <button type="button" className="btn icon ghost" aria-label="Next month" onClick={() => turn(1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="calendar-grid" ref={grid} onKeyDown={onDayKey}>
        {WEEK.map((d, i) => (
          <span key={i} className="calendar-week">
            {d}
          </span>
        ))}
        {monthGrid(month.getFullYear(), month.getMonth()).map((day) => {
          const selected = sameDay(day, date);
          return (
            <button
              key={day.toDateString()}
              type="button"
              className={`calendar-day ${day.getMonth() === month.getMonth() ? "" : "outside"} ${sameDay(day, today) ? "today" : ""}`}
              aria-label={day.toDateString()}
              aria-pressed={selected}
              {...(selected && { "data-autofocus": true })}
              onClick={() => pickDay(day)}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
      <div className="calendar-time">
        <span>Time (24h)</span>
        <input
          aria-label="Hour"
          inputMode="numeric"
          value={hour}
          onFocus={(e) => e.target.select()}
          onBlur={() => setHour(String(date.getHours()).padStart(2, "0"))}
          onChange={(e) => setTime("hour", e.target.value)}
        />
        <b>:</b>
        <input
          aria-label="Minute"
          inputMode="numeric"
          value={minute}
          onFocus={(e) => e.target.select()}
          onBlur={() => setMinute(String(date.getMinutes()).padStart(2, "0"))}
          onChange={(e) => setTime("minute", e.target.value)}
        />
      </div>
      <div className="popover-actions">
        <button type="button" className="btn sm ghost" onClick={now}>
          Now
        </button>
        <button type="button" className="btn sm primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

export function DateTimePicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const date = fromLocalValue(value);
  const shown = date?.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="picker"
        aria-label={`${label}: ${shown ?? "not set"}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={`picker-value ${date ? "" : "placeholder"}`}>{shown ?? "Pick a date"}</span>
        <CalendarDays size={16} />
      </button>
      {open && (
        <Popover anchor={trigger} label={label} minWidth={292} maxWidth={292} onClose={() => setOpen(false)}>
          <Calendar value={value} onChange={onChange} onDone={() => setOpen(false)} />
        </Popover>
      )}
    </>
  );
}
