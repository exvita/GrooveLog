import { AlertCircle, Check, Download, Trash2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useScrollLock } from "../hooks/useScrollLock";
import { exportDatabaseBackup, importDatabaseBackup } from "../lib/db";
import type { GrooveLogBackup } from "../types/vinyl";

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReloadAll: () => Promise<void>;
  onClearAll: () => Promise<void>;
}

export function BackupModal({
  isOpen,
  onClose,
  onReloadAll,
  onClearAll,
}: BackupModalProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useScrollLock(isOpen);

  if (!isOpen) return null;

  async function handleExport() {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const data = await exportDatabaseBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `groovelog-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      const apiEndpointCount = data.apiConfig?.endpoints?.length || 0;
      setStatusMessage(
        `已成功导出 ${data.vinyls.length} 张唱片、档案日志${
          apiEndpointCount > 0 ? `及 ${apiEndpointCount} 条 API 接口密钥配置` : "与接口设置"
        }（含密钥，请妥善保管文件）。`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "导出失败。");
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GrooveLogBackup;
      await importDatabaseBackup(parsed, importMode);
      await onReloadAll();
      const restoredApis = parsed.apiConfig?.endpoints?.length || 0;
      setStatusMessage(
        `已${importMode === "merge" ? "合并" : "覆盖"}导入 ${
          parsed.vinyls?.length || 0
        } 张黑胶记录${restoredApis > 0 ? `及 ${restoredApis} 条 API 接口配置` : ""}。`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "导入文件解析失败。");
    }
  }

  async function handleConfirmClear() {
    await onClearAll();
    setConfirmClear(false);
    setStatusMessage("已清空当前浏览器本地全部黑胶档案。");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs overscroll-contain">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="本地数据备份与恢复"
        className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3" />

        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#111318]">
            本地数据备份与迁移
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 pb-safe">
          <p className="text-sm text-[#5B6270] leading-relaxed">
            应用采用免登录纯本地存储（包含实拍压缩封面、聆听日志、艺术家与系列档案、想收清单及已配置的{" "}
            <strong className="font-medium text-[#111318]">API Key 与模型通道</strong>
            ）。导出的 JSON 含个人 API 密钥，请妥善保存、切勿公开分享。
          </p>

          {statusMessage && (
            <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleExport}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>导出完整 JSON 备份包</span>
            </button>

            <div className="p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#111318]">导入方式：</span>
                <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setImportMode("merge")}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      importMode === "merge" ? "bg-white text-[#111318]" : "text-[#5B6270]"
                    }`}
                  >
                    合并保留现有
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode("replace")}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      importMode === "replace" ? "bg-white text-[#111318]" : "text-[#5B6270]"
                    }`}
                  >
                    覆盖替换当前
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-white border border-[#E2E5EA] hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>选择备份 JSON 文件恢复</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2E5EA]">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>清空本地全部数据</span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                <span className="text-xs font-medium text-[#991B1B]">
                  清空后不可撤销，建议先导出备份！
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded-md bg-white border border-[#E2E5EA] text-xs cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClear}
                    className="px-2.5 py-1 rounded-md bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                  >
                    确认清空
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
