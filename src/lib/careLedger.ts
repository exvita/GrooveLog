export interface StylusConfig {
  stylusName: string;
  ratedHours: number;
  avgSpinMinutes: number;
  installedAt: number;
  baselineSpins: number;
}

export interface StylusUsageSummary {
  spinsSinceInstall: number;
  usedHours: number;
  ratedHours: number;
  remainingHours: number;
  usagePercent: number;
  statusLabel: string;
  statusTone: "healthy" | "warning" | "replace";
}

const STYLUS_STORAGE_KEY = "groovelog_stylus_config_v1";

export function getDefaultStylusConfig(): StylusConfig {
  return {
    stylusName: "黑胶唱针（默认动磁 MM）",
    ratedHours: 800,
    avgSpinMinutes: 40,
    installedAt: Date.now(),
    baselineSpins: 0,
  };
}

export function loadStylusConfig(): StylusConfig {
  const defaults = getDefaultStylusConfig();
  try {
    const raw = localStorage.getItem(STYLUS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StylusConfig>;
    return {
      stylusName:
        typeof parsed.stylusName === "string" && parsed.stylusName.trim()
          ? parsed.stylusName.trim()
          : defaults.stylusName,
      ratedHours:
        typeof parsed.ratedHours === "number" && Number.isFinite(parsed.ratedHours) && parsed.ratedHours >= 50
          ? Math.min(5000, Math.round(parsed.ratedHours))
          : defaults.ratedHours,
      avgSpinMinutes:
        typeof parsed.avgSpinMinutes === "number" &&
        Number.isFinite(parsed.avgSpinMinutes) &&
        parsed.avgSpinMinutes >= 5
          ? Math.min(180, Math.round(parsed.avgSpinMinutes))
          : defaults.avgSpinMinutes,
      installedAt:
        typeof parsed.installedAt === "number" && Number.isFinite(parsed.installedAt)
          ? parsed.installedAt
          : defaults.installedAt,
      baselineSpins:
        typeof parsed.baselineSpins === "number" &&
        Number.isFinite(parsed.baselineSpins) &&
        parsed.baselineSpins >= 0
          ? Math.floor(parsed.baselineSpins)
          : 0,
    };
  } catch {
    return defaults;
  }
}

export function saveStylusConfig(config: StylusConfig): void {
  try {
    localStorage.setItem(STYLUS_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function computeStylusUsage(
  config: StylusConfig,
  totalCollectionSpins: number
): StylusUsageSummary {
  const spinsSinceInstall = Math.max(0, totalCollectionSpins - Math.max(0, config.baselineSpins));
  const usedHours = Number(((spinsSinceInstall * config.avgSpinMinutes) / 60).toFixed(1));
  const ratedHours = Math.max(50, config.ratedHours);
  const remainingHours = Math.max(0, Number((ratedHours - usedHours).toFixed(1)));
  const usagePercent = Math.min(100, Math.round((usedHours / ratedHours) * 100));

  if (usedHours >= ratedHours) {
    return {
      spinsSinceInstall,
      usedHours,
      ratedHours,
      remainingHours: 0,
      usagePercent: 100,
      statusLabel: "建议检查或更换唱针",
      statusTone: "replace",
    };
  }
  if (usagePercent >= 80) {
    return {
      spinsSinceInstall,
      usedHours,
      ratedHours,
      remainingHours,
      usagePercent,
      statusLabel: "接近额定寿命，注意针尖磨损",
      statusTone: "warning",
    };
  }
  return {
    spinsSinceInstall,
    usedHours,
    ratedHours,
    remainingHours,
    usagePercent,
    statusLabel: "状态良好",
    statusTone: "healthy",
  };
}

export function formatCareDateLabel(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return "尚未记录";
  const diffDays = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24));
  const dateStr = new Date(timestamp).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  if (diffDays <= 0) return `今天（${dateStr}）`;
  if (diffDays === 1) return `昨天（${dateStr}）`;
  if (diffDays < 30) return `${diffDays} 天前（${dateStr}）`;
  return dateStr;
}
