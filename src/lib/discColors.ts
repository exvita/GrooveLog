export interface DiscColorPreset {
  id: string;
  label: string;
  shortLabel: string;
  translucent: boolean;
  baseHex: string;
  rimHex: string;
  grooveHex: string;
  highlightHex: string;
  labelRingHex: string;
  centerDotHex: string;
}

export const DEFAULT_DISC_COLOR_ID = "black";

export const DISC_COLOR_PRESETS: DiscColorPreset[] = [
  {
    id: "black",
    label: "经典黑（不透明）",
    shortLabel: "经典黑",
    translucent: false,
    baseHex: "#15171C",
    rimHex: "#090A0D",
    grooveHex: "#2A2E38",
    highlightHex: "#4B5263",
    labelRingHex: "#D4A359",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "red-translucent",
    label: "红透（半透明深红胶）",
    shortLabel: "红透",
    translucent: true,
    baseHex: "#991B1B",
    rimHex: "#5C0A0A",
    grooveHex: "#DC2626",
    highlightHex: "#EF4444",
    labelRingHex: "#FEE2E2",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "blue-translucent",
    label: "蓝透（半透明蓝胶）",
    shortLabel: "蓝透",
    translucent: true,
    baseHex: "#2563EB",
    rimHex: "#1E40AF",
    grooveHex: "#93C5FD",
    highlightHex: "#DBEAFE",
    labelRingHex: "#EFF6FF",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "white-solid",
    label: "白不透（纯白实色）",
    shortLabel: "白不透",
    translucent: false,
    baseHex: "#F8FAFC",
    rimHex: "#CBD5E1",
    grooveHex: "#CBD5E1",
    highlightHex: "#FFFFFF",
    labelRingHex: "#334155",
    centerDotHex: "#E2E8F0",
  },
  {
    id: "white-translucent",
    label: "白透（半透明乳白）",
    shortLabel: "白透",
    translucent: true,
    baseHex: "#E2E8F0",
    rimHex: "#94A3B8",
    grooveHex: "#FFFFFF",
    highlightHex: "#FFFFFF",
    labelRingHex: "#475569",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "clear",
    label: "纯透明（水晶透明胶）",
    shortLabel: "纯透明",
    translucent: true,
    baseHex: "#DCE4EE",
    rimHex: "#94A3B8",
    grooveHex: "#FFFFFF",
    highlightHex: "#FFFFFF",
    labelRingHex: "#64748B",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "green-translucent",
    label: "绿透（半透明翡翠绿）",
    shortLabel: "绿透",
    translucent: true,
    baseHex: "#16A34A",
    rimHex: "#166534",
    grooveHex: "#86EFAC",
    highlightHex: "#DCFCE7",
    labelRingHex: "#F0FDF4",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "amber-translucent",
    label: "黄透（半透明琥珀黄）",
    shortLabel: "黄透",
    translucent: true,
    baseHex: "#D97706",
    rimHex: "#92400E",
    grooveHex: "#FDE68A",
    highlightHex: "#FEF3C7",
    labelRingHex: "#FFFBEB",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "purple-translucent",
    label: "紫透（半透明紫胶）",
    shortLabel: "紫透",
    translucent: true,
    baseHex: "#7C3AED",
    rimHex: "#5B21B6",
    grooveHex: "#C4B5FD",
    highlightHex: "#EDE9FE",
    labelRingHex: "#F5F3FF",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "pink-translucent",
    label: "粉透（半透明樱花粉）",
    shortLabel: "粉透",
    translucent: true,
    baseHex: "#EC4899",
    rimHex: "#9D174D",
    grooveHex: "#F9A8D4",
    highlightHex: "#FCE7F3",
    labelRingHex: "#FDF2F8",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "red-solid",
    label: "红不透（纯红实色）",
    shortLabel: "红不透",
    translucent: false,
    baseHex: "#B91C1C",
    rimHex: "#7F1D1D",
    grooveHex: "#EF4444",
    highlightHex: "#F87171",
    labelRingHex: "#FEE2E2",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "blue-solid",
    label: "蓝不透（纯蓝实色）",
    shortLabel: "蓝不透",
    translucent: false,
    baseHex: "#1D4ED8",
    rimHex: "#1E3A8A",
    grooveHex: "#3B82F6",
    highlightHex: "#93C5FD",
    labelRingHex: "#DBEAFE",
    centerDotHex: "#F6F7F8",
  },
  {
    id: "gold-solid",
    label: "香槟金（金属实色）",
    shortLabel: "香槟金",
    translucent: false,
    baseHex: "#CA8A04",
    rimHex: "#854D0E",
    grooveHex: "#FACC15",
    highlightHex: "#FEF08A",
    labelRingHex: "#FEF9C3",
    centerDotHex: "#F6F7F8",
  },
];

export function getDiscColorPreset(discColorId?: string): DiscColorPreset {
  if (!discColorId) return DISC_COLOR_PRESETS[0];
  return (
    DISC_COLOR_PRESETS.find((item) => item.id === discColorId) ||
    DISC_COLOR_PRESETS[0]
  );
}
