import { Check, Disc3, Palette } from "lucide-react";
import { useId, useState } from "react";
import {
  DEFAULT_DISC_COLOR_ID,
  DISC_COLOR_PRESETS,
  getDiscColorPreset,
} from "../lib/discColors";
import type { DiscColorPreset } from "../lib/discColors";
import { CoverImage } from "./CoverImage";

interface VinylDiscGraphicProps {
  preset: DiscColorPreset;
  size?: number;
  className?: string;
}

/**
 * High-craft SVG vinyl disc rendering with grooves, translucent radial sheen, and center label ring.
 */
export function VinylDiscGraphic({
  preset,
  size = 132,
  className = "",
}: VinylDiscGraphicProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const isTranslucent = preset.translucent;
  const fillOpacity = isTranslucent
    ? preset.id === "clear"
      ? 0.42
      : preset.id === "white-translucent"
        ? 0.68
        : 0.78
    : 1;

  const isLightTranslucent =
    preset.id === "clear" || preset.id === "white-translucent";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id={`disc-grad-${uid}`} cx="38%" cy="32%" r="68%">
          <stop
            offset="0%"
            stopColor={preset.highlightHex}
            stopOpacity={isTranslucent ? (isLightTranslucent ? 0.55 : 0.36) : 0.25}
          />
          <stop offset="45%" stopColor={preset.baseHex} stopOpacity={fillOpacity} />
          <stop offset="100%" stopColor={preset.rimHex} stopOpacity={Math.min(1, fillOpacity + 0.14)} />
        </radialGradient>
        <linearGradient id={`sheen-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isTranslucent ? (isLightTranslucent ? 0.45 : 0.24) : 0.16} />
          <stop offset="35%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="65%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity={isTranslucent ? (isLightTranslucent ? 0.35 : 0.18) : 0.12} />
        </linearGradient>
      </defs>

      {/* Soft translucent backing so colored translucent discs keep deep saturation */}
      {isTranslucent && (
        <circle
          cx="60"
          cy="60"
          r="57"
          fill="#FFFFFF"
          fillOpacity={isLightTranslucent ? 0.45 : 0.14}
        />
      )}

      {/* Main disc body */}
      <circle
        cx="60"
        cy="60"
        r="57"
        fill={`url(#disc-grad-${uid})`}
        stroke={preset.rimHex}
        strokeWidth="1.5"
        strokeOpacity={isTranslucent ? 0.65 : 0.9}
      />

      {/* Specular diagonal sheen */}
      <circle cx="60" cy="60" r="56" fill={`url(#sheen-${uid})`} />

      {/* Asymmetric vinyl light-reflection wedges so turntable rotation is clearly visible */}
      <path
        d="M60 60 L108 32 A55 55 0 0 1 112 52 Z"
        fill="#FFFFFF"
        fillOpacity={isTranslucent ? 0.26 : 0.22}
      />
      <path
        d="M60 60 L12 88 A55 55 0 0 1 8 68 Z"
        fill="#FFFFFF"
        fillOpacity={isTranslucent ? 0.24 : 0.19}
      />

      {/* Concentric vinyl grooves */}
      {[52, 47, 42, 37, 32, 27].map((r) => (
        <circle
          key={r}
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={preset.grooveHex}
          strokeWidth="0.7"
          strokeOpacity={isTranslucent ? 0.42 : 0.55}
        />
      ))}

      {/* Inner run-out groove ring */}
      <circle
        cx="60"
        cy="60"
        r="22.5"
        fill="none"
        stroke={preset.rimHex}
        strokeWidth="0.9"
        strokeOpacity="0.45"
      />

      {/* Center label */}
      <circle
        cx="60"
        cy="60"
        r="19"
        fill={preset.labelRingHex}
        stroke={preset.rimHex}
        strokeWidth="0.8"
        strokeOpacity="0.35"
      />
      <circle
        cx="60"
        cy="60"
        r="14"
        fill="none"
        stroke={preset.rimHex}
        strokeWidth="0.6"
        strokeOpacity="0.25"
      />
      {/* Asymmetric label printed arc + dot */}
      <path
        d="M 51 51 A 12.5 12.5 0 0 1 69 51"
        fill="none"
        stroke={preset.rimHex}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeOpacity="0.48"
      />
      <circle
        cx="60"
        cy="71"
        r="1.6"
        fill={preset.rimHex}
        fillOpacity="0.48"
      />

      {/* Center spindle hole */}
      <circle
        cx="60"
        cy="60"
        r="4"
        fill={preset.centerDotHex}
        stroke={preset.rimHex}
        strokeWidth="0.8"
        strokeOpacity="0.4"
      />
    </svg>
  );
}

interface CoverWithHalfVinylProps {
  coverImage: string;
  alt: string;
  title: string;
  discColor?: string;
  onChangeColor?: (nextColorId: string) => void;
  sizeClassName?: string;
  editable?: boolean;
  spinning?: boolean;
}

/**
 * Renders the square album cover with a peeking half-exposed vinyl disc on its right edge.
 * Clicking the half-exposed disc opens an inline color palette to switch disc color.
 */
export function CoverWithHalfVinyl({
  coverImage,
  alt,
  title,
  discColor,
  onChangeColor,
  sizeClassName = "w-32 h-32 sm:w-36 sm:h-36",
  editable = true,
  spinning = false,
}: CoverWithHalfVinylProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const activePreset = getDiscColorPreset(discColor || DEFAULT_DISC_COLOR_ID);

  return (
    <div className="shrink-0">
      <div className="inline-flex items-center">
        {/* Square album sleeve */}
        <div
          className={`${sizeClassName} shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0] relative z-10 shadow-xs gl-sleeve-frame transition-transform duration-300 ${
            spinning ? "-translate-x-1.5" : ""
          }`}
        >
          <CoverImage
            src={coverImage}
            alt={alt}
            title={title}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Peeking half-exposed vinyl disc on the right */}
        <button
          type="button"
          disabled={!editable || !onChangeColor}
          onClick={() => {
            if (editable && onChangeColor) {
              setPickerOpen((v) => !v);
            }
          }}
          title={
            editable && onChangeColor
              ? `当前盘色：${activePreset.label}，点击重新选择盘面颜色`
              : `盘面颜色：${activePreset.label}`
          }
          aria-label={`盘面颜色：${activePreset.label}${editable && onChangeColor ? "，点击更改盘面颜色" : ""}`}
          className={`group relative -ml-14 sm:-ml-16 w-28 h-28 sm:w-32 sm:h-32 shrink-0 flex items-center justify-end transition-transform duration-300 ${
            spinning ? "translate-x-2" : ""
          } ${
            editable && onChangeColor
              ? "cursor-pointer hover:translate-x-1.5 active:scale-[0.98]"
              : "cursor-default"
          }`}
        >
          <div className={`w-full h-full ${spinning ? "animate-vinyl-spin" : ""}`}>
            <VinylDiscGraphic
              preset={activePreset}
              size={128}
              className="w-full h-full drop-shadow-sm"
            />
          </div>
        </button>
      </div>

      {/* Color indicator pill-free clean text link under cover+disc */}
      <div className="mt-2 flex items-center gap-1.5">
        <span
          className="w-2.5 h-2.5 rounded-full border border-[#CBD5E1] shrink-0"
          style={{
            backgroundColor: activePreset.baseHex,
            opacity: activePreset.translucent ? 0.72 : 1,
          }}
        />
        <span className="text-[11px] font-medium text-[#5B6270]">
          盘色：{activePreset.shortLabel}
        </span>
        {editable && onChangeColor && (
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="text-[11px] font-medium text-[#2557D6] hover:underline inline-flex items-center gap-0.5 cursor-pointer ml-1"
          >
            <Palette className="w-3 h-3" />
            <span>{pickerOpen ? "收起选色" : "更换盘色"}</span>
          </button>
        )}
      </div>

      {/* Inline color palette drawer/panel */}
      {pickerOpen && editable && onChangeColor && (
        <div className="mt-2.5 p-3 rounded-xl border border-[#E2E5EA] bg-[#F9FAFB] w-[min(92vw,320px)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
              <Disc3 className="w-3.5 h-3.5 text-[#2557D6]" />
              <span>选择黑胶盘面颜色</span>
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="text-[11px] text-[#5B6270] hover:text-[#111318] cursor-pointer"
            >
              完成
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {DISC_COLOR_PRESETS.map((preset) => {
              const selected = preset.id === activePreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChangeColor(preset.id);
                    setPickerOpen(false);
                  }}
                  className={`min-h-[36px] px-2 py-1.5 rounded-lg border text-left flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? "bg-[#EEF4FF] border-[#2557D6] text-[#1D46B3]"
                      : "bg-white border-[#E2E5EA] text-[#111318] hover:bg-[#F6F7F8]"
                  }`}
                >
                  <VinylDiscGraphic preset={preset} size={18} className="shrink-0" />
                  <span className="truncate flex-1">{preset.shortLabel}</span>
                  {selected && <Check className="w-3 h-3 shrink-0 text-[#2557D6]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface DiscColorSelectorGridProps {
  value?: string;
  onChange: (colorId: string) => void;
}

/**
 * Compact selector strip for CaptureDrawer review / edit forms.
 */
export function DiscColorSelectorGrid({
  value,
  onChange,
}: DiscColorSelectorGridProps) {
  const activePreset = getDiscColorPreset(value || DEFAULT_DISC_COLOR_ID);

  return (
    <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-medium text-[#111318] flex items-center gap-1.5">
          <Disc3 className="w-3.5 h-3.5 text-[#2557D6]" />
          <span>黑胶盘面颜色（默认经典黑）</span>
        </span>
        <span className="text-xs font-medium text-[#2557D6]">
          当前：{activePreset.label}
        </span>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
        {DISC_COLOR_PRESETS.map((preset) => {
          const selected = preset.id === activePreset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.id)}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg border flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                selected
                  ? "bg-[#EEF4FF] border-[#2557D6] text-[#1D46B3]"
                  : "bg-white border-[#E2E5EA] text-[#111318] hover:bg-[#EBEDF0]"
              }`}
            >
              <VinylDiscGraphic preset={preset} size={20} className="shrink-0" />
              <span className="truncate">{preset.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
