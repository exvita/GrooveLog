import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  RotateCcw,
  Server,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  apiFetch,
  safeReadJsonResponse,
  clearCustomApiConfig,
  DOMESTIC_API_PRESETS,
  getCustomApiConfig,
  getDefaultCustomApiConfig,
  OVERSEAS_API_PRESETS,
  saveCustomApiConfig,
} from "../lib/apiClient";
import type { ApiProviderCategory, CustomApiConfig } from "../lib/apiClient";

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
  const [config, setConfig] = useState<CustomApiConfig>(() =>
    getDefaultCustomApiConfig()
  );
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(getCustomApiConfig());
    setShowKey(false);
    setStatusMessage(null);
    setErrorMessage(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedDomesticPreset =
    DOMESTIC_API_PRESETS.find((p) => p.id === config.domesticPresetId) ||
    DOMESTIC_API_PRESETS[0];
  const selectedOverseasPreset =
    OVERSEAS_API_PRESETS.find((p) => p.id === config.overseasPresetId) ||
    OVERSEAS_API_PRESETS[0];

  function selectCategory(category: ApiProviderCategory) {
    setErrorMessage(null);
    setStatusMessage(null);
    setConfig((prev) => ({ ...prev, activeCategory: category }));
  }

  function handleSelectDomesticPreset(presetId: string) {
    const preset = DOMESTIC_API_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      activeCategory: "domestic",
      domesticPresetId: preset.id,
      domesticBaseUrl: preset.defaultBaseUrl,
      domesticModel: preset.defaultModel,
    }));
  }

  function handleSelectOverseasPreset(presetId: string) {
    const preset = OVERSEAS_API_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      activeCategory: "overseas",
      overseasPresetId: preset.id,
      overseasProtocol: preset.protocol,
      overseasBaseUrl: preset.defaultBaseUrl,
      overseasModel: preset.defaultModel,
    }));
  }

  function validateCurrentConfig(target: CustomApiConfig): string | null {
    const customProxy = target.apiBaseUrl.trim();
    if (customProxy && !/^https?:\/\//i.test(customProxy)) {
      return "自定义后端代理地址请以 http:// 或 https:// 开头，或留空使用当前站点接口。";
    }
    if (target.activeCategory === "domestic") {
      if (!target.domesticBaseUrl.trim() || !/^https?:\/\//i.test(target.domesticBaseUrl.trim())) {
        return "请填写有效的中国国内 API Base URL（以 https:// 开头）。";
      }
      if (!target.domesticModel.trim()) {
        return "请填写国内接口使用的模型名称或推理接入点 ID。";
      }
      if (!target.domesticApiKey.trim()) {
        return "已选择国内主流接口作为当前通道，请填入对应的 API Key。";
      }
    }
    if (target.activeCategory === "overseas") {
      if (!target.overseasBaseUrl.trim() || !/^https?:\/\//i.test(target.overseasBaseUrl.trim())) {
        return "请填写有效的国外 API Base URL（以 https:// 开头）。";
      }
      if (!target.overseasModel.trim()) {
        return "请填写国外接口使用的模型名称。";
      }
      if (!target.overseasApiKey.trim()) {
        return "已选择国外主流接口作为当前通道，请填入对应的 API Key。";
      }
    }
    return null;
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    const validationError = validateCurrentConfig(config);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    saveCustomApiConfig(config);
    onConfigChanged();

    if (config.activeCategory === "domestic") {
      setStatusMessage(
        `已保存并启用「${selectedDomesticPreset.name.split("（")[0]}」（仅保存在当前浏览器本地）。`
      );
    } else if (config.activeCategory === "overseas") {
      setStatusMessage(
        `已保存并启用「${selectedOverseasPreset.name.split("（")[0]}」（仅保存在当前浏览器本地）。`
      );
    } else if (config.geminiApiKey.trim() || config.apiBaseUrl.trim()) {
      setStatusMessage("已保存个人 Gemini API 配置（仅保存在当前浏览器本地）。");
    } else {
      setStatusMessage("已恢复使用站点默认 API 接口。");
    }
  }

  async function handleTestConnection() {
    setErrorMessage(null);
    setStatusMessage(null);
    const validationError = validateCurrentConfig(config);
    if (validationError) {
      setErrorMessage(validationError);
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
        config
      );
      const payload = await safeReadJsonResponse<{
        ok?: boolean;
        source?: string;
        message?: string;
        error?: string;
      }>(res, "接口连通性检查未通过，请确认地址或 API Key。");
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || "接口连通性检查未通过，请确认地址或 API Key。");
      }
      setStatusMessage(
        payload.message ||
          (payload.source === "custom" || payload.source === "custom_external"
            ? "连接成功：当前个人接口验证可用。"
            : "连接成功：站点默认服务端接口可用。")
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "无法连接到 API 接口，请检查网络、地址或密钥。"
      );
    } finally {
      setIsTesting(false);
    }
  }

  function handleReset() {
    clearCustomApiConfig();
    setConfig(getDefaultCustomApiConfig());
    onConfigChanged();
    setErrorMessage(null);
    setStatusMessage("已清除个人配置，恢复使用站点默认设置。");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="API 接口管理与密钥配置"
        className="w-full md:max-w-2xl bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3 shrink-0" />

        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#2557D6]" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              API 接口与多模型服务配置
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "隐藏所有密钥" : "显示所有密钥"}
              title={showKey ? "隐藏密钥明文" : "显示密钥明文"}
              className="min-w-[36px] min-h-[36px] px-2 flex items-center justify-center gap-1 rounded-lg text-xs text-[#5B6270] hover:text-[#111318] hover:bg-[#F6F7F8] cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span className="hidden sm:inline">{showKey ? "隐藏密钥" : "显示密钥"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4 pb-safe">
          <p className="text-xs text-[#5B6270] leading-relaxed">
            所有密钥均仅保存在当前浏览器的本地存储中，互不共享。你可以继续使用上方现有 Gemini 接口，或按需启用下方「中国国内主流 API」与「国外主流 API」通道。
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

          {/* Section 1: 现有 API 接口（默认 / Gemini） */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition-colors ${
              config.activeCategory === "gemini"
                ? "border-[#2557D6] bg-[#F8FAFF]"
                : "border-[#E2E5EA] bg-[#F6F7F8]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => selectCategory("gemini")}
                className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    config.activeCategory === "gemini"
                      ? "border-[#2557D6] bg-[#2557D6]"
                      : "border-[#CBD5E1] bg-white"
                  }`}
                >
                  {config.activeCategory === "gemini" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#2557D6]" />
                    <span>现有 API 接口（站点默认 / 个人 Gemini）</span>
                  </h3>
                  <p className="text-xs text-[#5B6270] mt-0.5">
                    支持完整黑胶识图、封面视觉防错校验与档案生成；Key 留空则直接使用站点默认后端额度。
                  </p>
                </div>
              </button>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                  config.activeCategory === "gemini"
                    ? "border-[#C7D7FE] bg-white text-[#2557D6]"
                    : "border-[#E2E5EA] bg-white text-[#5B6270]"
                }`}
              >
                {config.activeCategory === "gemini" ? "当前启用" : "点击切换"}
              </span>
            </div>

            {config.activeCategory === "gemini" && (
              <div className="pt-2 border-t border-[#E2E5EA] space-y-3">
                <div>
                  <label
                    htmlFor="custom-gemini-key"
                    className="block text-xs font-medium text-[#111318] mb-1"
                  >
                    个人 Gemini API Key（选填）
                  </label>
                  <input
                    id="custom-gemini-key"
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={config.geminiApiKey}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, geminiApiKey: e.target.value }))
                    }
                    placeholder="例如 AIzaSy...（留空使用站点默认配置）"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-api-base"
                    className="block text-xs font-medium text-[#111318] mb-1"
                  >
                    自定义 GrooveLog 后端/PHP 代理域名（选填）
                  </label>
                  <input
                    id="custom-api-base"
                    type="url"
                    value={config.apiBaseUrl}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, apiBaseUrl: e.target.value }))
                    }
                    placeholder="留空默认请求当前站点 /api；或填 https://你的域名"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 2: 中国国内主流 API 接口 */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition-colors ${
              config.activeCategory === "domestic"
                ? "border-[#2557D6] bg-[#F8FAFF]"
                : "border-[#E2E5EA] bg-[#F6F7F8]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => selectCategory("domestic")}
                className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    config.activeCategory === "domestic"
                      ? "border-[#2557D6] bg-[#2557D6]"
                      : "border-[#CBD5E1] bg-white"
                  }`}
                >
                  {config.activeCategory === "domestic" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Server className="w-4 h-4 text-[#2557D6]" />
                    <span>中国国内主流 API 接口</span>
                  </h3>
                  <p className="text-xs text-[#5B6270] mt-0.5">
                    直连豆包火山方舟、DeepSeek、通义千问、智谱 GLM、Kimi，无需代理网络。
                  </p>
                </div>
              </button>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                  config.activeCategory === "domestic"
                    ? "border-[#C7D7FE] bg-white text-[#2557D6]"
                    : "border-[#E2E5EA] bg-white text-[#5B6270]"
                }`}
              >
                {config.activeCategory === "domestic" ? "当前启用" : "点击切换"}
              </span>
            </div>

            {config.activeCategory === "domestic" && (
              <div className="pt-2 border-t border-[#E2E5EA] space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {DOMESTIC_API_PRESETS.map((preset) => {
                    const active = config.domesticPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectDomesticPreset(preset.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? "border-[#2557D6] bg-[#2557D6] text-white"
                            : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
                        }`}
                      >
                        {preset.name.split("（")[0]}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#5B6270] bg-white border border-[#E2E5EA] rounded-lg px-3 py-2 leading-relaxed">
                  {selectedDomesticPreset.note}
                  {!selectedDomesticPreset.supportsVision && (
                    <span className="text-[#B45309] font-medium">
                      {" "}（提示：纯文本模型无法进行封面拍照识图）
                    </span>
                  )}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      接口 Base URL
                    </label>
                    <input
                      type="url"
                      value={config.domesticBaseUrl}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, domesticBaseUrl: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      模型 ID / 接入点名称
                    </label>
                    <input
                      type="text"
                      value={config.domesticModel}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, domesticModel: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    {selectedDomesticPreset.name.split("（")[0]} API Key
                  </label>
                  <input
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={config.domesticApiKey}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, domesticApiKey: e.target.value }))
                    }
                    placeholder="sk-... 或平台分配的 API Key"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: 国外主流 API 接口 */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition-colors ${
              config.activeCategory === "overseas"
                ? "border-[#2557D6] bg-[#F8FAFF]"
                : "border-[#E2E5EA] bg-[#F6F7F8]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => selectCategory("overseas")}
                className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    config.activeCategory === "overseas"
                      ? "border-[#2557D6] bg-[#2557D6]"
                      : "border-[#CBD5E1] bg-white"
                  }`}
                >
                  {config.activeCategory === "overseas" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#2557D6]" />
                    <span>国外主流 API 接口</span>
                  </h3>
                  <p className="text-xs text-[#5B6270] mt-0.5">
                    支持 OpenAI (GPT-4o)、Anthropic (Claude)、OpenRouter 及自定义 OpenAI 协议中转站。
                  </p>
                </div>
              </button>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                  config.activeCategory === "overseas"
                    ? "border-[#C7D7FE] bg-white text-[#2557D6]"
                    : "border-[#E2E5EA] bg-white text-[#5B6270]"
                }`}
              >
                {config.activeCategory === "overseas" ? "当前启用" : "点击切换"}
              </span>
            </div>

            {config.activeCategory === "overseas" && (
              <div className="pt-2 border-t border-[#E2E5EA] space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {OVERSEAS_API_PRESETS.map((preset) => {
                    const active = config.overseasPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectOverseasPreset(preset.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? "border-[#2557D6] bg-[#2557D6] text-white"
                            : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
                        }`}
                      >
                        {preset.name.split("（")[0]}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#5B6270] bg-white border border-[#E2E5EA] rounded-lg px-3 py-2 leading-relaxed">
                  {selectedOverseasPreset.note}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      接口 Base URL
                    </label>
                    <input
                      type="url"
                      value={config.overseasBaseUrl}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, overseasBaseUrl: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      模型名称
                    </label>
                    <input
                      type="text"
                      value={config.overseasModel}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, overseasModel: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    {selectedOverseasPreset.name.split("（")[0]} API Key
                  </label>
                  <input
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={config.overseasApiKey}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, overseasApiKey: e.target.value }))
                    }
                    placeholder="sk-... / sk-ant-..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#E2E5EA] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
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
                保存并启用
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
