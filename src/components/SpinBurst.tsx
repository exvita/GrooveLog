import { useThemeRuntime } from "../lib/themeContext";

interface SpinBurstProps {
  burstKey: number;
}

const BURST_PARTICLES = [
  { cls: "gl-burst-p0", size: "text-[16px]" },
  { cls: "gl-burst-p1", size: "text-[15px]" },
  { cls: "gl-burst-p2", size: "text-[18px]" },
  { cls: "gl-burst-p3", size: "text-[14px]" },
  { cls: "gl-burst-p4", size: "text-[14px]" },
  { cls: "gl-burst-p5", size: "text-[16px]" },
  { cls: "gl-burst-p6", size: "text-[13px]" },
  { cls: "gl-burst-p7", size: "text-[13px]" },
  { cls: "gl-burst-p8", size: "text-[12px]" },
  { cls: "gl-burst-p9", size: "text-[12px]" },
];

/**
 * Celebratory particle fountain triggered around Listen +1 buttons under Christmas or Lunar Horse Year themes.
 */
export function SpinBurst({ burstKey }: SpinBurstProps) {
  const { preset, effectType, effectsEnabled, isDark } = useThemeRuntime();

  const isFestive =
    preset === "christmas" ||
    preset === "cny" ||
    effectType === "snow" ||
    effectType === "pegasus";

  if (burstKey <= 0 || !effectsEnabled || !isFestive) {
    return null;
  }

  const isSnow = preset === "christmas" || (preset !== "cny" && effectType === "snow");

  return (
    <span
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-30"
    >
      {BURST_PARTICLES.map(({ cls, size }, idx) => {
        const colorClass = isSnow
          ? idx % 3 === 0
            ? isDark
              ? "text-[#7DD3FC]"
              : "text-[#0284C7]"
            : idx % 3 === 1
              ? isDark
                ? "text-[#FFFFFF]"
                : "text-[#38BDF8]"
              : isDark
                ? "text-[#FDE68A]"
                : "text-[#D97706]"
          : idx % 3 === 0
            ? "text-[#F59E0B]"
            : idx % 3 === 1
              ? isDark
                ? "text-[#FEF08A]"
                : "text-[#D97706]"
              : "text-[#FBBF24]";

        const glyph = isSnow
          ? idx % 2 === 0
            ? "❄"
            : "❅"
          : idx % 3 === 0
            ? "✦"
            : idx % 3 === 1
              ? "✧"
              : "✴";

        return (
          <span
            key={cls}
            className={`absolute select-none leading-none font-bold ${size} ${cls} ${colorClass} ${
              isSnow ? "gl-burst-snow" : "gl-burst-cny"
            }`}
          >
            {glyph}
          </span>
        );
      })}
    </span>
  );
}
