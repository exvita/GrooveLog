import { AlertCircle, Check, Eye, EyeOff, KeyRound, Loader2, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  apiFetch,
  clearCustomApiConfig,
  getCustomApiConfig,
  saveCustomApiConfig,
} from "../lib/apiClient";

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigChanged: () => void;
}

export function ApiSettingsModal({
  isOpen,
  onClose,
  onConfigChanged,
}: ApiSettingsModalProps) {
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const saved = getCustomApiConfig();
    setGeminiApiKey(saved.geminiApiKey);
    setApiBaseUrl(saved.apiBaseUrl);
    setShowKey(false);
    setStatusMessage(null);
    setErrorMessage(null);
  }, [isOpen]);

  if (!isOpen) return null;

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    const trimmedBase = apiBaseUrl.trim();
    if (trimmedBase && !/^https?:\/\//i.test(trimmedBase)) {
      setErrorMessage("自定义接口地址请以 http:// 或 https:// 开头，或留空使用默认接口。");
      return;
    }

    saveCustomApiConfig({
      apiBaseUrl: trimmedBase,
      geminiApiKey: geminiApiKey.trim(),
    });
    onConfigChanged();
    setStatusMessage(
      geminiApiKey.trim() || trimmedBase
        ? "已保存你的专属 API 配置（仅存储在当前浏览器本地）。"
        : "已恢复使用站点默认 API 接口。"
    );
  }

  async function handleTestConnection() {
    setErrorMessage(null);
    setStatusMessage(null);
    const trimmedBase = apiBaseUrl.trim();
    if (trimmedBase && !/^https?:\/\//i.test(trimmedBase)) {
      setErrorMessage("自定义接口地址请以 http:// 或 https:// 开头，或留空使用默认接口。");
      return;
    }

    setIsTesting(true);
    try {
      const res = await apiFetch(
        "/api/config/test",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        {
          apiBaseUrl: trimmedBase,
          geminiApiKey: geminiApiKey.trim(),
        }
      );
      const payload = (await res.json()) as {
        ok?: boolean;
        source?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || "接口连通性检查未通过，请确认地址或 API Key。");
      }
      setStatusMessage(
        payload.message ||
          (payload.source === "custom"
            ? "连接成功：你的个人 Gemini API Key 验证可用。"
            : "连接成功：站点默认服务端接口可用。")
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "无法连接到 API 接口，请检查网络或接口地址。"
      );
    } finally {
      setIsTesting(false);
    }
  }

  function handleReset() {
    clearCustomApiConfig();
    setGeminiApiKey("");
    setApiBaseUrl("");
    onConfigChanged();
    setErrorMessage(null);
    setStatusMessage("已清除个人配置，恢复使用站点默认设置。");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="个人 API 接口设置"
        className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3" />

        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#2557D6]" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              API 接口与个人密钥设置
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 pb-safe">
          <p className="text-sm text-[#5B6270] leading-relaxed">
            将本页面分享给好友或网友使用时，每位用户可在此填入自己的 Gemini API Key 或后端接口地址。配置仅保存在各自浏览器的本地存储中，互不共享且不消耗他人额度。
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

          <div className="space-y-1.5">
            <label htmlFor="custom-gemini-key" className="block text-xs font-medium text-[#111318]">
              个人 Gemini API Key（选填）
            </label>
            <div className="relative flex items-center">
              <input
                id="custom-gemini-key"
                type={showKey ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder="例如 AIzaSy...（留空则使用当前站点默认配置）"
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl border border-[#E2E5EA] bg-white text-sm text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                className="absolute right-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-[#8D95A5] leading-relaxed">
              用于拍照识图、艺术家档案生成与猜你喜欢推荐；可在 Google AI Studio 免费创建自己的 Key。
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="custom-api-base" className="block text-xs font-medium text-[#111318]">
              自定义 API 接口地址（选填）
            </label>
            <input
              id="custom-api-base"
              type="url"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder="留空默认请求当前站点的 /api；或填 https://你的域名"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-white text-sm text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
            />
            <p className="text-[11px] text-[#8D95A5] leading-relaxed">
              如果你只打开了静态网页，可填写自己搭建了 GrooveLog 后端/PHP 代理的域名地址。
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#5B6270] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢复默认</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isTesting}
                onClick={() => void handleTestConnection()}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-60 text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isTesting && <Loader2 className="w-4 h-4 animate-spin text-[#2557D6]" />}
                <span>测试连接</span>
              </button>

              <button
                type="submit"
                className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium cursor-pointer"
              >
                保存配置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
