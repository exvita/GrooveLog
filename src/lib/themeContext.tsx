import { createContext, useContext } from "react";
import type { AmbientEffectType, ThemePresetId } from "./theme";

export interface ThemeRuntimeValue {
  preset: ThemePresetId;
  effectType: AmbientEffectType;
  effectsEnabled: boolean;
  isDark: boolean;
  zodiacLabel: string;
}

export const ThemeRuntimeContext = createContext<ThemeRuntimeValue>({
  preset: "minimal",
  effectType: "none",
  effectsEnabled: true,
  isDark: false,
  zodiacLabel: "农历丙午马年",
});

export function useThemeRuntime(): ThemeRuntimeValue {
  return useContext(ThemeRuntimeContext);
}
