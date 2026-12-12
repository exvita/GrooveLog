import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Camera,
  Loader2,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { useState } from "react";
import { apiFetch, safeReadJsonResponse } from "../lib/apiClient";
import { isAlbumTitleMatch, normalizeArtistKey } from "../lib/db";
import type { CachedRecommendationBundle } from "../lib/db";
import type {
  RecommendationBundle,
  VinylRecord,
  WishlistItem,
} from "../types/vinyl";

interface RecommendationsViewProps {
  vinyls: VinylRecord[];
  wishlist: WishlistItem[];
  recommendationBundle: CachedRecommendationBundle | null;
  onUpdateRecommendations: (bundle: RecommendationBundle) => void;
  onAddToWishlist: (item: Omit<WishlistItem, "id" | "addedAt">) => Promise<void>;
  onRemoveFromWishlist: (id: string) => Promise<void>;
  onOpenArtistProfile: (artistName: string) => void;
  onOpenCaptureForAlbum: (album: {
    title: string;
    artist: string;
    year: string;
    genre: string;
  }) => void;
}

export function RecommendationsView({
  vinyls,
  wishlist,
  recommendationBundle,
  onUpdateRecommendations,
  onAddToWishlist,
  onRemoveFromWishlist,
  onOpenArtistProfile,
  onOpenCaptureForAlbum,
}: RecommendationsViewProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleGenerateRecommendations() {
    if (vinyls.length === 0) return;
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch("/api/vinyl/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection: vinyls.map((v) => ({
            title: v.title,
            artist: v.artist,
            year: v.year,
            genre: v.genre,
            playCount: v.playCount,
            moodTags: v.moodTags,
          })),
          wishlistTitles: wishlist.map((w) => `${w.title} - ${w.artist}`),
        }),
      });
      const payload = await safeReadJsonResponse<RecommendationBundle & { error?: string }>(
        res,
        "生成推荐专辑失败，请稍后重试。"
      );
      if (!res.ok) {
        throw new Error(payload?.error || "生成推荐专辑失败，请稍后重试。");
      }
      if (!Array.isArray(payload.recommendations) || payload.recommendations.length === 0) {
        throw new Error("本次未获取到有效的推荐专辑列表，请点击重试。");
      }
      onUpdateRecommendations({
        tasteInsight: typeof payload.tasteInsight === "string" ? payload.tasteInsight : "",
        recommendations: payload.recommendations,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "请求失败，请检查网络或重试。");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E2E5EA]">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
            风格推荐与想收清单
          </h1>
          <p className="mt-1 text-sm text-[#5B6270]">
            依据你的藏品流派与高频聆听权重，挖掘同气质的必收黑胶专辑
          </p>
        </div>

        {recommendationBundle && (
          <button
            type="button"
            disabled={isLoading || vinyls.length === 0}
            onClick={handleGenerateRecommendations}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isLoading ? "正在分析推荐..." : "换一批风格推荐"}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* AI Recommendations Section */}
      {vinyls.length === 0 ? (
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-10 text-center">
          <Sparkles className="w-9 h-9 text-[#8D95A5] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#111318]">
            添加唱片并积累聆听记录后即可解锁推荐
          </p>
          <p className="text-sm text-[#5B6270] mt-1">
            系统会优先分析你最常播放的黑胶风格，为你精准挑选还没入手的好盘
          </p>
        </div>
      ) : !recommendationBundle && !isLoading ? (
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-8 md:p-10 text-center">
          <Sparkles className="w-9 h-9 text-[#2557D6] mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-[#111318]">
            准备好发掘下一张心头好了吗？
          </h2>
          <p className="text-sm text-[#5B6270] mt-1.5 max-w-xl mx-auto leading-relaxed">
            当前已收录 {vinyls.length} 张黑胶，点击下方按钮，顾问将结合你的高播放唱片为你匹配 5 张尚未收藏的风格相近专辑。
          </p>
          <button
            type="button"
            onClick={handleGenerateRecommendations}
            className="mt-5 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>生成个性化黑胶推荐</span>
          </button>
        </div>
      ) : isLoading ? (
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-12 flex flex-col items-center text-center">
          <Loader2 className="w-8 h-8 text-[#2557D6] animate-spin mb-3" />
          <p className="text-base font-semibold text-[#111318]">正在分析你的听歌偏好...</p>
          <p className="text-sm text-[#5B6270] mt-1">
            正在比对高频播放唱片与流派氛围，避开你已收录的专辑
          </p>
        </div>
      ) : recommendationBundle ? (
        <div className="space-y-5">
          {recommendationBundle.tasteInsight && (
            <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                <h2 className="text-xs font-semibold text-[#2557D6]">你的黑胶听感画像</h2>
                {recommendationBundle.updatedAt && (
                  <span className="text-xs font-mono tabular-nums text-[#8D95A5]">
                    已本地保存 ·{" "}
                    {new Date(recommendationBundle.updatedAt).toLocaleString("zh-CN", {
                      month: "2-digit",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </div>
              <p className="text-sm text-[#111318] leading-relaxed">
                {recommendationBundle.tasteInsight}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {(recommendationBundle.recommendations || []).map((rec, idx) => {
              const inWishlist = wishlist.some(
                (w) =>
                  normalizeArtistKey(w.artist) === normalizeArtistKey(rec.artist) &&
                  isAlbumTitleMatch(w.title, rec.title)
              );

              return (
                <article
                  key={`${rec.title}_${idx}`}
                  className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#111318] leading-snug">
                        {rec.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onOpenArtistProfile(rec.artist)}
                        className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-[#2557D6] hover:underline cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>{rec.artist}</span>
                      </button>
                      <p className="mt-1 text-xs text-[#5B6270] tabular-nums">
                        {[rec.genre, rec.year, rec.label].filter(Boolean).join(" · ")}
                      </p>
                    </div>

                    <p className="text-xs font-medium text-[#2557D6]">{rec.inspiredBy}</p>

                    <p className="text-sm text-[#272B33] leading-relaxed">{rec.reason}</p>

                    {rec.keyTracks?.length > 0 && (
                      <p className="text-xs text-[#5B6270]">
                        试听曲目：{rec.keyTracks.join(" / ")}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#E2E5EA] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={inWishlist}
                      onClick={() =>
                        void onAddToWishlist({
                          title: rec.title,
                          artist: rec.artist,
                          year: rec.year,
                          genre: rec.genre,
                          label: rec.label,
                          reason: rec.reason,
                          inspiredBy: rec.inspiredBy,
                          keyTracks: rec.keyTracks,
                        })
                      }
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        inWishlist
                          ? "bg-[#F6F7F8] border-[#E2E5EA] text-[#5B6270] cursor-default"
                          : "bg-white border-[#E2E5EA] hover:bg-[#F6F7F8] text-[#111318]"
                      }`}
                    >
                      {inWishlist ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#2557D6]" />
                          <span>已在想收清单</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-3.5 h-3.5" />
                          <span>加入想收清单</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenCaptureForAlbum({
                          title: rec.title,
                          artist: rec.artist,
                          year: rec.year,
                          genre: rec.genre,
                        })
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-[#2557D6] hover:bg-[#F6F7F8] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>已买？拍照入库</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Wantlist / 想收清单 */}
      <div className="pt-4 border-t border-[#E2E5EA]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              想收黑胶清单（{wishlist.length}）
            </h2>
            <p className="text-xs text-[#5B6270] mt-0.5">
              逛唱片店或海淘挖碟时的待买备忘录，入手后可直接拍照归档
            </p>
          </div>
        </div>

        {wishlist.length === 0 ? (
          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-8 text-center text-sm text-[#5B6270]">
            想收清单还是空的。你可以从上方的 AI 推荐或「艺术家全碟 Check List」中一键加入待收唱片。
          </div>
        ) : (
          <div className="bg-white border border-[#E2E5EA] rounded-2xl divide-y divide-[#E2E5EA]">
            {wishlist.map((item) => (
              <div
                key={item.id}
                className="p-4 md:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[#111318]">{item.title}</span>
                    <button
                      type="button"
                      onClick={() => onOpenArtistProfile(item.artist)}
                      className="text-xs font-medium text-[#2557D6] hover:underline cursor-pointer"
                    >
                      {item.artist}
                    </button>
                    <span className="text-xs font-mono tabular-nums text-[#5B6270]">
                      {[item.genre, item.year, item.label].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  {item.reason && (
                    <p className="text-xs text-[#5B6270] mt-1 line-clamp-2">{item.reason}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCaptureForAlbum({
                        title: item.title,
                        artist: item.artist,
                        year: item.year,
                        genre: item.genre,
                      })
                    }
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>入手入库</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRemoveFromWishlist(item.id)}
                    aria-label={`移除 ${item.title}`}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E2E5EA] text-[#5B6270] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
