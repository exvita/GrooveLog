import { Disc3 } from "lucide-react";
import { useEffect, useState } from "react";

interface CoverImageProps {
  src?: string;
  alt: string;
  className?: string;
  title?: string;
  compact?: boolean;
}

export function CoverImage({
  src,
  alt,
  className = "",
  title,
  compact = false,
}: CoverImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EBEDF0] text-[#5B6270] select-none text-center ${
          compact ? "p-1" : "p-4"
        } ${className}`}
        role="img"
        aria-label={alt}
      >
        <Disc3
          className={compact ? "w-5 h-5 text-[#8D95A5]" : "w-10 h-10 text-[#8D95A5] mb-2"}
          strokeWidth={1.5}
        />
        {!compact && title && (
          <span className="text-xs font-medium text-[#424854] line-clamp-2 max-w-[16ch]">
            {title}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
