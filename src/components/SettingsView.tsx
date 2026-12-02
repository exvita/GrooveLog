import { Database, KeyRound, Settings, Smartphone } from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsViewProps {
  vinylCount: number;
  logsCount: number;
  archivesCount: number;
  hasCustomApi: boolean;
  onOpenApiSettings: () => void;
  onOpenBackup: () => void;
}

export function SettingsView({
  vinylCount,
  logsCount,
  archivesCount,
  hasCustomApi,
  onOpenApiSettings,
  onOpenBackup,
}: SettingsViewProps) {
  return (
    <section className="max-w-3xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-5">
      <div className="pb-5 border-b border-[#E2E5EA]">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-[#2557D6]" />
          <span>设置与数据管理</span>
        </h1>
        <p className="mt-1 text-sm text-[#5B6270]">
          配置个人 Gemini API 接口、本地备份迁移以及桌面端独立 App 安装
        </p>
      </div>

      <div className="space-y-4">
        {/* 1. API Settings */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#2557D6] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                Gemini API 接口
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed">
                {hasCustomApi
                  ? "当前已配置你的个人 Gemini API Key（仅保存于本机浏览器），识图与档案查询将优先使用个人额度。"
                  : "当前使用站点默认接口。可填入你自己的 Gemini API Key 或自定义后端地址，互不影响。"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenApiSettings}
            className={`min-h-[44px] px-4 py-2 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors ${
              hasCustomApi
                ? "border-[#2557D6] bg-[#EEF4FF] text-[#2557D6] hover:bg-[#DCE8FF]"
                : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#111318]"
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{hasCustomApi ? "API 接口 · 已配置" : "配置 API 接口"}</span>
          </button>
        </div>

        {/* 2. Local Backup & Restore */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F6F7F8] text-[#111318] border border-[#E2E5EA] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                本地备份与迁移
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed tabular-nums">
                当前本地库已保存 {vinylCount} 张唱片、{logsCount} 条聆听记录、{archivesCount} 份艺人/系列档案。支持导出完整 JSON 备份或跨设备导入恢复。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenBackup}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
          >
            <Database className="w-4 h-4 text-[#5B6270]" />
            <span>备份与恢复</span>
          </button>
        </div>

        {/* 3. Install PWA to Home Screen */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F6F7F8] text-[#2557D6] border border-[#E2E5EA] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                添加到桌面 App
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed">
                将 GrooveLog 安装至手机主屏幕或桌面，支持独立全屏启动及离线浏览已缓存的藏品架与 Checklist。
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </div>
    </section>
  );
}
