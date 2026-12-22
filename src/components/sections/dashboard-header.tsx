"use client";

import { useState } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { usePlayback } from "@/hooks/use-time-slider";
import { ALL_AREAS, formatSlotRange, SLOT_COUNT } from "@/lib/dashboard-computations";
import { toDisplayDateValue, toInputDateValue } from "@/lib/formatters";
import { CONTROL_CLASS, ICON_BUTTON_CLASS } from "@/lib/styles";

export const VIEWS = [
  { id: "overview", label: "概要", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { id: "supply", label: "需給", icon: "M4 19V9M10 19V5M16 19v-7M22 19H2" },
  { id: "generation", label: "発電", icon: "M13 2L4 14h7l-1 8 9-12h-7z" },
  { id: "intertie", label: "連系線", icon: "M3 8h15l-4-4M21 16H6l4 4" },
  { id: "grid", label: "送電網", icon: "M5 5h.01M19 7h.01M12 19h.01M5 5l14 2M19 7l-7 12M12 19L5 5" },
  { id: "about", label: "データ", icon: "M12 8h.01M11 12h1v5h1M12 3a9 9 0 100 18 9 9 0 000-18z" },
] as const;

export type ViewId = (typeof VIEWS)[number]["id"];

function Icon({ path, size = 20 }: { path: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export function AppNav({ view, onChange }: { view: ViewId; onChange: (view: ViewId) => void }) {
  return (
    <nav
      aria-label="表示切替"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:sticky lg:inset-auto lg:top-0 lg:h-screen lg:w-44 lg:shrink-0 lg:flex-col lg:gap-1 lg:border-r lg:border-t-0 lg:p-3"
    >
      <p className="hidden px-3 pb-4 pt-2 text-sm font-bold leading-snug lg:block">
        OCCTO Grid
        <br />
        Observatory
      </p>
      {VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={view === item.id ? "page" : undefined}
          onClick={() => onChange(item.id)}
          className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors lg:min-h-0 lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:py-2.5 lg:text-sm ${
            view === item.id ? "font-bold text-accent lg:bg-accent-soft" : "text-ink-2 hover:text-ink lg:hover:bg-sunken"
          }`}
        >
          <Icon path={item.icon} />
          {item.label}
        </button>
      ))}
    </nav>
  );
}

type ControlBarProps = {
  shownDate: string;
  dates: string[];
  isLoading: boolean;
  onDateChange: (date: string) => void;
  area: string;
  areas: string[];
  onAreaChange: (area: string) => void;
  showTime: boolean;
  slot: number;
  peakDemandSlot: number;
  onSlotChange: (slot: number) => void;
};

export function ControlBar(props: ControlBarProps) {
  const { shownDate, dates, isLoading, onDateChange, area, areas, onAreaChange, showTime } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const index = dates.indexOf(shownDate);
  const previous = dates[index - 1];
  const next = dates[index + 1];
  const latest = dates[dates.length - 1];

  return (
    <div className="sticky top-0 z-30 -mx-3 border-b border-line bg-canvas/95 px-3 py-2.5 backdrop-blur md:-mx-6 md:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="前の日" className={ICON_BUTTON_CLASS} disabled={!previous || isLoading} onClick={() => onDateChange(previous)}>
            <Icon path="M15 5l-7 7 7 7" size={16} />
          </button>
          <input
            type="date"
            aria-label="対象日"
            className={`${CONTROL_CLASS} w-[8.75rem] tabular-nums`}
            value={draft ?? toInputDateValue(shownDate)}
            min={toInputDateValue(dates[0])}
            max={toInputDateValue(latest)}
            onChange={(event) => {
              // 年を入力途中の不完全な日付では読み込まない
              const value = event.target.value;
              if (/^20\d{2}-/.test(value)) {
                setDraft(null);
                onDateChange(toDisplayDateValue(value));
              } else {
                setDraft(value);
              }
            }}
            onBlur={() => setDraft(null)}
          />
          <button type="button" aria-label="次の日" className={ICON_BUTTON_CLASS} disabled={!next || isLoading} onClick={() => onDateChange(next)}>
            <Icon path="M9 5l7 7-7 7" size={16} />
          </button>
        </div>
        <button type="button" className={`${CONTROL_CLASS} hidden sm:block`} disabled={shownDate === latest || isLoading} onClick={() => onDateChange(latest)}>
          最新日
        </button>
        <select aria-label="エリア" className={CONTROL_CLASS} value={area} onChange={(event) => onAreaChange(event.target.value)}>
          <option value={ALL_AREAS}>全国</option>
          {areas.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <span aria-live="polite" className="text-xs text-ink-2">{isLoading ? "読み込み中…" : ""}</span>
        <div className="ml-auto hidden sm:block"><ThemeToggle /></div>
      </div>
      {showTime ? <TimeControl {...props} /> : null}
    </div>
  );
}

function TimeControl({ slot, peakDemandSlot, onSlotChange }: ControlBarProps) {
  const { playing, setPlaying } = usePlayback(slot, SLOT_COUNT - 1, onSlotChange);
  return (
    <div className="mt-2 flex items-center gap-2 md:gap-3">
      <button
        type="button"
        className={ICON_BUTTON_CLASS}
        aria-label={playing ? "停止" : "時刻を順に再生"}
        onClick={() => setPlaying(!playing)}
      >
        <Icon path={playing ? "M8 5v14M16 5v14" : "M7 4l13 8-13 8z"} size={16} />
      </button>
      <span data-testid="selected-slot" className="w-[6.5rem] shrink-0 text-center text-[15px] font-bold tabular-nums">
        {formatSlotRange(slot)}
      </span>
      <input
        type="range"
        aria-label="表示時刻"
        aria-valuetext={formatSlotRange(slot)}
        min={0}
        max={SLOT_COUNT - 1}
        value={slot}
        onChange={(event) => {
          setPlaying(false);
          onSlotChange(Number(event.target.value));
        }}
        className="min-w-0 flex-1"
        style={{ "--fill": `${(slot / (SLOT_COUNT - 1)) * 100}%` } as React.CSSProperties}
      />
      <button type="button" className={`${CONTROL_CLASS} shrink-0`} disabled={slot === peakDemandSlot} onClick={() => onSlotChange(peakDemandSlot)}>
        <span className="hidden sm:inline">全国</span>需要ピーク
      </button>
    </div>
  );
}
