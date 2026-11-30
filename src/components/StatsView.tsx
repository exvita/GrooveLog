import { BarChart3, Clock } from "lucide-react";
import { useMemo } from "react";
import { normalizeArtistKey } from "../lib/db";
import type { ListeningLog, VinylRecord, WishlistItem } from "../types/vinyl";
import { CoverImage } from "./CoverImage";

interface StatsViewProps {
  vinyls: VinylRecord[];
  logs: ListeningLog[];
  wishlist: WishlistItem[];
  onSelectVinyl: (vinyl: VinylRecord) => void;
}

export function StatsView({ vinyls, logs, wishlist, onSelectVinyl }: StatsViewProps) {
  const totalSpins = useMemo(
    () => vinyls.reduce((sum, v) => sum + (v.playCount || 0), 0),
    [vinyls]
  );

  const uniqueArtists = useMemo(() => {
    return new Set(vinyls.map((v) => normalizeArtistKey(v.artist))).size;
  }, [vinyls]);

  const topVinyls = useMemo(() => {
    return [...vinyls]
      .sort((a, b) => b.playCount - a.playCount || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 6);
  }, [vinyls]);

  const genreStats = useMemo(() => {
    const map = new Map<string, { count: number; spins: number }>();
    for (const v of vinyls) {
      const g = v.genre || "Other";
      const prev = map.get(g) || { count: 0, spins: 0 };
      map.set(g, { count: prev.count + 1, spins: prev.spins + (v.playCount || 0) });
    }
    return Array.from(map.entries())
      .map(([genre, data]) => ({ genre, ...data }))
      .sort((a, b) => b.spins - a.spins || b.count - a.count);
  }, [vinyls]);

  const maxGenreSpins = Math.max(1, ...genreStats.map((g) => g.spins || g.count));

  const recentLogs = useMemo(() => {
    const vinylMap = new Map(vinyls.map((v) => [v.id, v]));
    return logs
      .map((l) => ({ log: l, vinyl: vinylMap.get(l.vinylId) }))
      .filter((x): x is { log: ListeningLog; vinyl: VinylRecord } => Boolean(x.vinyl))
      .slice(0, 12);
  }, [logs, vinyls]);

  if (vinyls.length === 0) {
    return (
      <section className="max-w-5xl mx-auto px-4 md:px-6 py-10">
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-10 text-center">
          <BarChart3 className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-[#111318]">
            暂无聆听统计数据
          </h1>
          <p className="text-sm text-[#5B6270] mt-1">
            收藏黑胶并点击「聆听 +1」后，这里会自动统计你的常听榜单与流派偏好
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-6">
      <div className="pb-5 border-b border-[#E2E5EA]">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
          聆听统计与放碟轨迹
        </h1>
        <p className="mt-1 text-sm text-[#5B6270]">
          记录黑胶转盘上的每一次转动与时间偏好
        </p>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5">
          <span className="text-xs text-[#5B6270] block">藏品总数</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {vinyls.length}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5">
          <span className="text-xs text-[#5B6270] block">累计聆听次数</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#2557D6]">
            {totalSpins}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5">
          <span className="text-xs text-[#5B6270] block">收藏艺术家</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {uniqueArtists}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5">
          <span className="text-xs text-[#5B6270] block">想收清单</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {wishlist.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Top Played Records */}
        <div className="lg:col-span-7 bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E5EA]">
            <h2 className="font-display text-base font-semibold text-[#111318]">
              最常转动唱片榜
            </h2>
          </div>
          <ul className="divide-y divide-[#E2E5EA]">
            {topVinyls.map((vinyl, index) => (
              <li key={vinyl.id}>
                <button
                  type="button"
                  onClick={() => onSelectVinyl(vinyl)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F6F7F8] transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#8D95A5] w-5 shrink-0">
                      0{index + 1}
                    </span>
                    <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#E2E5EA] shrink-0">
                      <CoverImage
                        src={vinyl.coverImage}
                        alt={vinyl.title}
                        title={vinyl.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111318] truncate">{vinyl.title}</p>
                      <p className="text-xs text-[#5B6270] truncate">
                        {vinyl.artist} · {vinyl.genre}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#2557D6] shrink-0">
                    {vinyl.playCount} 次
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Genre Breakdown & Recent Logs */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5">
            <h2 className="font-display text-base font-semibold text-[#111318] mb-4">
              流派聆听分布
            </h2>
            <div className="space-y-3.5">
              {genreStats.map((g) => {
                const metric = g.spins > 0 ? g.spins : g.count;
                const widthPct = Math.max(8, Math.round((metric / maxGenreSpins) * 100));
                return (
                  <div key={g.genre}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#111318]">{g.genre}</span>
                      <span className="font-mono tabular-nums text-[#5B6270]">
                        {g.count} 张 · {g.spins} 次聆听
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EBEDF0] overflow-hidden">
                      <div
                        className="h-full bg-[#2557D6] rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5">
            <h2 className="font-display text-base font-semibold text-[#111318] mb-3 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#5B6270]" />
              <span>近期放碟动态</span>
            </h2>
            {recentLogs.length === 0 ? (
              <p className="text-xs text-[#5B6270]">暂无具体时间记录，点击「聆听 +1」即可生成。</p>
            ) : (
              <ul className="divide-y divide-[#E2E5EA]">
                {recentLogs.map(({ log, vinyl }) => (
                  <li key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectVinyl(vinyl)}
                        className="text-sm font-medium text-[#111318] hover:text-[#2557D6] truncate block text-left cursor-pointer"
                      >
                        {vinyl.title}
                      </button>
                      {log.note && (
                        <p className="text-xs text-[#5B6270] mt-0.5 line-clamp-1">{log.note}</p>
                      )}
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#8D95A5] shrink-0">
                      {new Date(log.playedAt).toLocaleDateString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
