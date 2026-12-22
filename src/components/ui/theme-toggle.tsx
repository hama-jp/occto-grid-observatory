"use client";

import { useTheme, type ThemeMode } from "@/hooks/use-theme";
import { CONTROL_CLASS } from "@/lib/styles";

export function ThemeToggle() {
  const { mode, setMode } = useTheme();
  return (
    <select
      aria-label="配色"
      className={CONTROL_CLASS}
      value={mode}
      onChange={(event) => setMode(event.target.value as ThemeMode)}
    >
      <option value="system">自動</option>
      <option value="light">ライト</option>
      <option value="dark">ダーク</option>
    </select>
  );
}
