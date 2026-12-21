import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Power,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useScrollLock } from "../hooks/useScrollLock";
import {
  ALL_API_PRESETS,
  apiFetch,
  clearCustomApiConfig,
  createApiEndpointId,
  DOMESTIC_API_PRESETS,
  GEMINI_API_PRESETS,
  getCustomApiConfig,
  getDefaultCustomApiConfig,
  OVERSEAS_API_PRESETS,
  safeReadJsonResponse,
  sanitizeEndpointEntry,
  saveCustomApiConfig,
} from "../lib/apiClient";
import type {
  ApiEndpointEntry,
  ApiWireProtocol,
  CustomApiConfig,
  ProviderPreset,
} from "../lib/apiClient";

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigChanged: () => void;
}

interface EndpointTestResult {
  ok: boolean;
  message: string;
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (!clean) return "未填写密钥（留空走站点默认）";
  if (clean.length <= 10) return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

function createDraftFromPreset(preset: ProviderPreset): ApiEndpointEntry {
  return {
    id: createApiEndpointId(),
    name: preset.name.split("（")[0],
    presetId: preset.id,
    protocol: preset.protocol,
    baseUrl: preset.defaultBaseUrl,
    model: preset.defaultModel,
    apiKey: "",
    enabled: true,
  };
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

  // Add / Edit form state
  const [formMode, setFormMode] = useState<"add" | "edit" | null>(null);
  const [draft, setDraft] = useState<ApiEndpointEntry>(() =>
    createDraftFromPreset(DOMESTIC_API_PRESETS[0])
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Per-item & global testing / status feedback
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, EndpointTestResult>>({});
  const [globalStatus, setGlobalStatus] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const bodyRef = useRef<HTMLDivElement>(null);

  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(getCustomApiConfig());
    setShowKey(false);
    setFormMode(null);
    setFormError(null);
    setTestingId(null);
    setTestResults({});
    setGlobalStatus(null);
    setGlobalError(null);
  }, [isOpen]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [formMode]);

  if (!isOpen) return null;

  function persistConfig(next: CustomApiConfig, notice?: string) {
    saveCustomApiConfig(next);
    setConfig(getCustomApiConfig());
    onConfigChanged();
    if (notice) {
      setGlobalError(null);
      setGlobalStatus(notice);
    }
  }

  function clearDraftTestResult() {
    setTestResults((prev) => {
      if (!prev["__draft__"]) return prev;
      const copy = { ...prev };
      delete copy["__draft__"];
      return copy;
    });
  }

  function closeFormView() {
    setFormMode(null);
    setFormError(null);
    clearDraftTestResult();
  }

  function openAddForm(preset: ProviderPreset = DOMESTIC_API_PRESETS[0]) {
    setFormError(null);
    setGlobalError(null);
    setGlobalStatus(null);
    clearDraftTestResult();
    setDraft(createDraftFromPreset(preset));
    setFormMode("add");
  }

  function openEditForm(entry: ApiEndpointEntry) {
    setFormError(null);
    setGlobalError(null);
    setGlobalStatus(null);
    clearDraftTestResult();
    setDraft({ ...entry });
    setFormMode("edit");
  }

  function applyPresetToDraft(preset: ProviderPreset) {
    setFormError(null);
    setDraft((prev) => ({
      ...prev,
      name:
        formMode === "add" || !prev.name.trim()
          ? preset.name.split("（")[0]
          : prev.name,
      presetId: preset.id,
      protocol: preset.protocol,
      baseUrl: preset.defaultBaseUrl,
      model: preset.defaultModel,
    }));
  }

  function validateEndpoint(entry: ApiEndpointEntry): string | null {
    if (!entry.name.trim()) {
      return "请填写该 API 接口的显示名称。";
    }
    if (entry.protocol !== "gemini") {
      const cleanUrl = entry.baseUrl.trim();
      if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
        return "第三方接口请填写完整的 Base URL（需以 http:// 或 https:// 开头）。";
      }
      if (!entry.model.trim()) {
        return "请填写要调用的模型名称（Model ID）。";
      }
      if (!entry.apiKey.trim()) {
        return "请填写该接口对应的 API Key。";
      }
    }
    return null;
  }

  function handleSubmitDraft(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const cleaned = sanitizeEndpointEntry(draft);
    const err = validateEndpoint(cleaned);
    if (err) {
      setFormError(err);
      return;
    }

    if (formMode === "edit") {
      const nextEndpoints = config.endpoints.map((item) =>
        item.id === cleaned.id ? cleaned : item
      );
      persistConfig(
        { ...config, endpoints: nextEndpoints },
        `已更新接口「${cleaned.name}」配置。`
      );
    } else {
      const nextEndpoints = [...config.endpoints, cleaned];
      persistConfig(
        { ...config, endpoints: nextEndpoints },
        `已添加接口「${cleaned.name}」至第 ${nextEndpoints.length} 位。`
      );
    }
    closeFormView();
  }

  async function handleTestDraft() {
    setFormError(null);
    const cleaned = sanitizeEndpointEntry(draft);
    const err = validateEndpoint(cleaned);
    if (err) {
      setFormError(err);
      return;
    }
    await handleTestEndpoint(cleaned, "__draft__");
  }

  function handleMoveEndpoint(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= config.endpoints.length) return;
    const next = [...config.endpoints];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    persistConfig(
      { ...config, endpoints: next },
      `已调整「${moved.name}」为第 ${targetIdx + 1} 顺位调用。`
    );
  }

  function handleToggleEnabled(id: string) {
    const target = config.endpoints.find((e) => e.id === id);
    if (!target) return;
    const next = config.endpoints.map((e) =>
      e.id === id ? { ...e, enabled: !e.enabled } : e
    );
    persistConfig(
      { ...config, endpoints: next },
      `已${target.enabled ? "停用" : "启用"}接口「${target.name}」。`
    );
  }

  function handleDeleteEndpoint(id: string) {
    const target = config.endpoints.find((e) => e.id === id);
    const next = config.endpoints.filter((e) => e.id !== id);
    persistConfig(
      { ...config, endpoints: next },
      target ? `已删除接口「${target.name}」。` : undefined
    );
    setTestResults((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    if (formMode === "edit" && draft.id === id) {
      setFormMode(null);
    }
  }

  async function handleTestEndpoint(entry: ApiEndpointEntry, resultKey: string) {
    setTestingId(resultKey);
    setGlobalError(null);
    setGlobalStatus(null);

    try {
      const res = await apiFetch(
        "/api/config/test",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        {
          apiBaseUrl: config.apiBaseUrl,
          testEndpoint: entry,
        }
      );
      const payload = await safeReadJsonResponse<{
        ok?: boolean;
        message?: string;
        error?: string;
      }>(res, "接口连通性检查未通过");

      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || "接口验证失败，请检查地址、模型名或密钥。");
      }

      setTestResults((prev) => ({
        ...prev,
        [resultKey]: {
          ok: true,
          message: payload.message || `「${entry.name}」连通性测试通过。`,
        },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [resultKey]: {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : "无法连接该 API 接口，请检查网络、地址或密钥。",
        },
      }));
    } finally {
      setTestingId(null);
    }
  }

  async function handleTestDefaultServer() {
    const defaultEntry: ApiEndpointEntry = {
      id: "__default__",
      name: "站点默认服务端接口",
      protocol: "gemini",
      baseUrl: "",
      model: "",
      apiKey: "",
      enabled: true,
    };
    await handleTestEndpoint(defaultEntry, "__default__");
  }

  function handleSaveProxyBaseUrl() {
    const raw = config.apiBaseUrl.trim();
    if (raw && !/^https?:\/\//i.test(raw)) {
      setGlobalError("自定义后端代理域名请以 http:// 或 https:// 开头，或留空使用当前站点。");
      return;
    }
    persistConfig(config, raw ? "已保存自定义后端代理域名。" : "已恢复请求当前站点 /api 接口。");
  }

  function handleResetAll() {
    clearCustomApiConfig();
    setConfig(getDefaultCustomApiConfig());
    setFormMode(null);
    setFormError(null);
    setTestResults({});
    onConfigChanged();
    setGlobalError(null);
    setGlobalStatus("已清空所有自定义 API 列表与代理设置，恢复站点默认配置。");
  }

  const activePresetHint =
    ALL_API_PRESETS.find((p) => p.id === draft.presetId) ||
    ALL_API_PRESETS.find((p) => p.protocol === draft.protocol);

  const defaultTestRes = testResults["__default__"];

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs overscroll-contain">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="API 接口与调用顺序管理"
        className="w-full md:max-w-2xl bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between gap-2 shrink-0">
          {formMode !== null ? (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={closeFormView}
                className="min-h-[38px] px-2.5 -ml-2 rounded-lg text-xs font-medium text-[#5B6270] hover:text-[#111318] hover:bg-[#EBEDF0] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>返回列表</span>
              </button>
              <span className="text-[#CBD5E1] shrink-0">|</span>
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#111318] truncate">
                {formMode === "edit" ? "编辑 API 接口参数" : "添加新的 API 接口"}
              </h2>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-4 h-4 text-[#2557D6] shrink-0" />
              <h2 className="font-display text-lg font-semibold text-[#111318] truncate">
                API 接口列表与调用顺序
              </h2>
            </div>
          )}

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "隐藏所有密钥" : "显示所有密钥"}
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

        {/* Body */}
        <div ref={bodyRef} className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 pb-safe">
          {formMode !== null ? (
            <form onSubmit={handleSubmitDraft} className="space-y-4">
              {/* Quick Templates */}
              <div className="rounded-2xl border border-[#E2E5EA] bg-[#F8FAFF] p-3.5 space-y-2.5">
                <p className="text-[11px] font-medium text-[#5B6270]">
                  快捷模板（点击自动填入地址与推荐模型，下方参数均可修改）：
                </p>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#8D95A5] mr-1">国内:</span>
                    {DOMESTIC_API_PRESETS.map((preset) => {
                      const active = draft.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPresetToDraft(preset)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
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

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#8D95A5] mr-1">国外/聚合:</span>
                    {OVERSEAS_API_PRESETS.map((preset) => {
                      const active = draft.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPresetToDraft(preset)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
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

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#8D95A5] mr-1">官方:</span>
                    {GEMINI_API_PRESETS.map((preset) => {
                      const active = draft.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPresetToDraft(preset)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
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
                </div>

                {activePresetHint && (
                  <p className="text-[11px] text-[#5B6270] bg-white border border-[#E2E5EA] rounded-lg px-3 py-2 leading-relaxed">
                    {activePresetHint.note}
                    {!activePresetHint.supportsVision && (
                      <span className="text-[#B45309] font-medium">
                        {" "}（提示：纯文本模型用于推荐与档案，不支持封面拍照识图）
                      </span>
                    )}
                  </p>
                )}
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    显示名称
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="例如 七牛云 DeepSeek / Cerebras 主力"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    协议类型
                  </label>
                  <select
                    value={draft.protocol}
                    onChange={(e) => {
                      const nextProto = e.target.value as ApiWireProtocol;
                      setDraft((prev) => ({
                        ...prev,
                        protocol: nextProto,
                        presetId: nextProto === "gemini" ? "gemini" : prev.presetId,
                        baseUrl: nextProto === "gemini" ? "" : prev.baseUrl,
                      }));
                    }}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  >
                    <option value="openai_compatible">OpenAI 兼容（/chat/completions）</option>
                    <option value="anthropic">Anthropic Claude（/messages）</option>
                    <option value="gemini">Google Gemini 官方协议</option>
                  </select>
                </div>
              </div>

              {draft.protocol !== "gemini" && (
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    接口 Base URL
                  </label>
                  <input
                    type="url"
                    value={draft.baseUrl}
                    onChange={(e) => setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))}
                    placeholder="https://api.qnaigc.com/v1"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    模型名称（Model ID）
                  </label>
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder={
                      draft.protocol === "gemini"
                        ? "留空默认 gemini-3.5-flash-lite"
                        : "如 deepseek-v3 / gpt-oss-120b / glm-4v-plus"
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    API Key{draft.protocol === "gemini" ? "（留空走站点默认）" : ""}
                  </label>
                  <input
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={draft.apiKey}
                    onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder={draft.protocol === "gemini" ? "AIzaSy...（选填）" : "sk-... / csk-..."}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
              </div>

              {testResults["__draft__"] && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    testResults["__draft__"].ok
                      ? "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"
                      : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                  }`}
                >
                  {testResults["__draft__"].ok ? (
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="break-all">{testResults["__draft__"].message}</span>
                </div>
              )}

              <div className="pt-3 border-t border-[#E2E5EA] flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  disabled={testingId === "__draft__"}
                  onClick={() => void handleTestDraft()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-60 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {testingId === "__draft__" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-[#2557D6]" />
                  )}
                  <span>测试连通性</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeFormView}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#5B6270] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium cursor-pointer"
                  >
                    {formMode === "edit" ? "保存修改" : "添加到接口列表"}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#5B6270] leading-relaxed">
                  所有接口仅保存在本机浏览器。系统会按列表从上到下的顺序优先调用，主接口限流或报错时自动顺延下一条；列表为空则使用站点默认 Gemini。
                </p>
                <button
                  type="button"
                  onClick={() => openAddForm(DOMESTIC_API_PRESETS[0])}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>添加 API 接口</span>
                </button>
              </div>

              {globalStatus && (
                <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{globalStatus}</span>
                </div>
              )}

              {globalError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{globalError}</span>
                </div>
              )}

              {/* Ordered API Endpoints List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#111318]">
                    已添加的 API 列表（{config.endpoints.length} 个）
                  </h3>
              {config.endpoints.length > 1 && (
                <span className="text-[11px] text-[#8D95A5]">
                  使用 ↑ / ↓ 调整首选与备选调用顺序
                </span>
              )}
            </div>

            {config.endpoints.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F6F7F8] p-5 text-center space-y-3">
                <p className="text-xs text-[#5B6270]">
                  当前未添加个人 API，应用将直接使用站点默认后端 Gemini 接口。
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={testingId === "__default__"}
                    onClick={() => void handleTestDefaultServer()}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {testingId === "__default__" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-[#2557D6]" />
                    )}
                    <span>测试站点默认接口</span>
                  </button>
                  {formMode === null && (
                    <button
                      type="button"
                      onClick={() => openAddForm(DOMESTIC_API_PRESETS[0])}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>添加第一个 API</span>
                    </button>
                  )}
                </div>
                {defaultTestRes && (
                  <p
                    className={`text-xs px-3 py-2 rounded-xl border text-left ${
                      defaultTestRes.ok
                        ? "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"
                        : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                    }`}
                  >
                    {defaultTestRes.message}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {config.endpoints.map((entry, idx) => {
                  const testResult = testResults[entry.id];
                  const isTestingThis = testingId === entry.id;
                  const protoLabel =
                    entry.protocol === "gemini"
                      ? "Gemini"
                      : entry.protocol === "anthropic"
                        ? "Claude"
                        : "OpenAI 兼容";

                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                        entry.enabled
                          ? idx === 0
                            ? "border-[#2557D6] bg-[#F8FAFF]"
                            : "border-[#E2E5EA] bg-white"
                          : "border-[#E2E5EA] bg-[#F6F7F8] opacity-70"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                                entry.enabled && idx === 0
                                  ? "border-[#2557D6] bg-[#2557D6] text-white"
                                  : "border-[#E2E5EA] bg-white text-[#5B6270]"
                              }`}
                            >
                              #{idx + 1} {idx === 0 ? "首选" : "备选"}
                            </span>
                            <span className="text-sm font-semibold text-[#111318] truncate">
                              {entry.name}
                            </span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded border border-[#E2E5EA] bg-white text-[#5B6270]">
                              {protoLabel}
                            </span>
                          </div>

                          <div className="text-[11px] text-[#5B6270] font-mono break-all space-y-0.5">
                            <div>
                              模型：{entry.model || "gemini-3.5-flash-lite（默认）"}
                              {entry.baseUrl ? ` · ${entry.baseUrl}` : ""}
                            </div>
                            <div>
                              密钥：{showKey && entry.apiKey ? entry.apiKey : maskApiKey(entry.apiKey)}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(entry.id)}
                          title={entry.enabled ? "点击停用" : "点击启用"}
                          className={`min-h-[30px] px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                            entry.enabled
                              ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                              : "border-[#E2E5EA] bg-white text-[#5B6270]"
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{entry.enabled ? "已启用" : "已停用"}</span>
                        </button>
                      </div>

                      {testResult && (
                        <div
                          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                            testResult.ok
                              ? "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"
                              : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                          }`}
                        >
                          {testResult.ok ? (
                            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          )}
                          <span className="break-all">{testResult.message}</span>
                        </div>
                      )}

                      {/* Action Buttons Row: Reorder + Test + Edit + Delete */}
                      <div className="pt-2 border-t border-[#E2E5EA]/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveEndpoint(idx, -1)}
                            aria-label="上移调用顺序"
                            title="上移优先级"
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-40 text-xs text-[#111318] inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                            <span>上移</span>
                          </button>
                          <button
                            type="button"
                            disabled={idx === config.endpoints.length - 1}
                            onClick={() => handleMoveEndpoint(idx, 1)}
                            aria-label="下移调用顺序"
                            title="下移优先级"
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-40 text-xs text-[#111318] inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                            <span>下移</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isTestingThis}
                            onClick={() => void handleTestEndpoint(entry, entry.id)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-60 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isTestingThis ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-[#2557D6]" />
                            )}
                            <span>测试</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(entry)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>编辑</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEndpoint(entry.id)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-medium text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>删除</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Custom Backend Proxy Base URL */}
          <div className="rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] p-3.5 space-y-2">
            <label
              htmlFor="custom-api-base"
              className="block text-xs font-medium text-[#111318]"
            >
              自定义 GrooveLog 后端/PHP 代理域名（选填，留空默认当前站点）
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-api-base"
                type="url"
                value={config.apiBaseUrl}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, apiBaseUrl: e.target.value }))
                }
                placeholder="留空默认请求当前站点 /api；或填 https://exvita.com/vinyl"
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white text-xs text-[#111318] font-mono focus:outline-none focus:border-[#2557D6]"
              />
              <button
                type="button"
                onClick={handleSaveProxyBaseUrl}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] shrink-0 cursor-pointer"
              >
                保存域名
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-2 border-t border-[#E2E5EA] flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleResetAll}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#5B6270] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>清空并恢复默认</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const raw = config.apiBaseUrl.trim();
                if (!raw || /^https?:\/\//i.test(raw)) {
                  saveCustomApiConfig(config);
                  onConfigChanged();
                }
                onClose();
              }}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium cursor-pointer"
            >
              完成
            </button>
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
