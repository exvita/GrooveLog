import { Star } from "lucide-react";

interface StarRatingProps {
  value?: number;
  onChange?: (next: number | undefined) => void;
  size?: "xs" | "sm" | "md";
  readonly?: boolean;
  showText?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: "一般",
  2: "尚可",
  3: "不错",
  4: "很喜欢",
  5: "神专必藏",
};

export function StarRating({
  value = 0,
  onChange,
  size = "md",
  readonly = false,
  showText = false,
}: StarRatingProps) {
  const safeVal = Math.max(0, Math.min(5, Math.round(value || 0)));

  const iconClass =
    size === "xs"
      ? "w-3 h-3"
      : size === "sm"
        ? "w-3.5 h-3.5"
        : "w-5 h-5";

  const buttonClass =
    size === "xs"
      ? "p-0.5"
      : size === "sm"
        ? "p-1 min-w-[26px] min-h-[26px]"
        : "p-1.5 min-w-[36px] min-h-[36px]";

  if (readonly) {
    if (safeVal <= 0) return null;
    return (
      <span
        className="inline-flex items-center gap-0.5 text-[#D97706] shrink-0"
        aria-label={`评分 ${safeVal} 星`}
      >
        <Star className={`${iconClass} fill-[#F59E0B] text-[#F59E0B]`} />
        <span className="font-mono text-[11px] font-semibold tabular-nums leading-none">
          {safeVal}
        </span>
      </span>
    );
  }

  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      <div role="radiogroup" aria-label="唱片评分" className="inline-flex items-center">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= safeVal;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={safeVal === star}
              aria-label={`评 ${star} 星${safeVal === star ? "（再次点击取消评分）" : ""}`}
              onClick={() => onChange?.(safeVal === star ? undefined : star)}
              className={`${buttonClass} inline-flex items-center justify-center rounded-md transition-transform active:scale-90 cursor-pointer hover:bg-[#FEF3C7]/60`}
            >
              <Star
                className={`${iconClass} transition-colors ${
                  filled
                    ? "fill-[#F59E0B] text-[#F59E0B]"
                    : "text-[#CBD5E1] hover:text-[#F59E0B]"
                }`}
              />
            </button>
          );
        })}
      </div>
      {showText && (
        <span className="text-xs text-[#5B6270] tabular-nums ml-1">
          {safeVal > 0 ? `${safeVal} 星 · ${RATING_LABELS[safeVal]}` : "未评分"}
        </span>
      )}
    </div>
  );
}
