import { getDiscColorPreset } from "./discColors";
import type { VinylRecord } from "../types/vinyl";

export type PosterTheme = "editorial" | "obsidian" | "christmas" | "cny";

interface PosterColors {
  bg: string;
  cardBg: string;
  border: string;
  ink: string;
  muted: string;
  subtle: string;
  accent: string;
  gold: string;
  placeholderBg: string;
}

function getPosterColors(theme: PosterTheme): PosterColors {
  if (theme === "obsidian") {
    return {
      bg: "#101218",
      cardBg: "#181C26",
      border: "#2B3242",
      ink: "#F4F6FA",
      muted: "#B4BDD0",
      subtle: "#7F8A9F",
      accent: "#6B96FF",
      gold: "#6B96FF",
      placeholderBg: "#212634",
    };
  }
  if (theme === "christmas") {
    return {
      bg: "#091712",
      cardBg: "#11251E",
      border: "#2D5244",
      ink: "#F4F8F6",
      muted: "#C4D8CE",
      subtle: "#92B1A2",
      accent: "#F06B6B",
      gold: "#F3C669",
      placeholderBg: "#19332A",
    };
  }
  if (theme === "cny") {
    return {
      bg: "#1C0A0D",
      cardBg: "#291014",
      border: "#68332D",
      ink: "#FDF5EC",
      muted: "#E4C5B3",
      subtle: "#C39986",
      accent: "#F46A50",
      gold: "#EAB34D",
      placeholderBg: "#37161B",
    };
  }
  return {
    bg: "#F6F5F0",
    cardBg: "#FFFFFF",
    border: "#DFDDD6",
    ink: "#14161C",
    muted: "#575E6C",
    subtle: "#8B919E",
    accent: "#2557D6",
    gold: "#2557D6",
    placeholderBg: "#EAE8E1",
  };
}

function drawCanvasSnowflake(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  alpha: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, r * 0.14);
  ctx.lineCap = "round";
  for (let k = 0; k < 6; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.62);
    ctx.lineTo(-r * 0.24, -r * 0.82);
    ctx.moveTo(0, -r * 0.62);
    ctx.lineTo(r * 0.24, -r * 0.82);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawFestivePosterBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  width: number,
  height: number,
  colors: PosterColors
) {
  if (theme !== "christmas" && theme !== "cny") return;

  ctx.save();
  const topGlow = ctx.createRadialGradient(width * 0.5, 0, 20, width * 0.5, 0, width * 0.75);
  if (theme === "christmas") {
    topGlow.addColorStop(0, "rgba(243, 198, 105, 0.16)");
    topGlow.addColorStop(0.55, "rgba(34, 197, 94, 0.08)");
    topGlow.addColorStop(1, "transparent");
  } else {
    topGlow.addColorStop(0, "rgba(244, 106, 80, 0.22)");
    topGlow.addColorStop(0.55, "rgba(234, 179, 77, 0.1)");
    topGlow.addColorStop(1, "transparent");
  }
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, width, height);

  if (theme === "christmas") {
    drawCanvasSnowflake(ctx, width - 92, 84, 24, "#BAE6FD", 0.35);
    drawCanvasSnowflake(ctx, width - 148, 56, 13, "#F3C669", 0.45);
    drawCanvasSnowflake(ctx, 88, height - 110, 16, "#E2EFFA", 0.22);
    drawCanvasSnowflake(ctx, width - 82, height - 125, 18, "#BAE6FD", 0.25);

    ctx.strokeStyle = "rgba(243, 198, 105, 0.32)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 24);
    ctx.stroke();
  } else {
    // Imperial gold inner hairline + traditional corner fret accents
    ctx.strokeStyle = "rgba(234, 179, 77, 0.45)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 20);
    ctx.stroke();

    const inset = 38;
    const arm = 28;
    ctx.strokeStyle = colors.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(inset, inset + arm);
    ctx.lineTo(inset, inset);
    ctx.lineTo(inset + arm, inset);
    // Top-right
    ctx.moveTo(width - inset - arm, inset);
    ctx.lineTo(width - inset, inset);
    ctx.lineTo(width - inset, inset + arm);
    // Bottom-left
    ctx.moveTo(inset, height - inset - arm);
    ctx.lineTo(inset, height - inset);
    ctx.lineTo(inset + arm, height - inset);
    // Bottom-right
    ctx.moveTo(width - inset - arm, height - inset);
    ctx.lineTo(width - inset, height - inset);
    ctx.lineTo(width - inset, height - inset - arm);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCnySealStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  label = "丙午"
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 8);
  ctx.fillStyle = "#C6281E";
  ctx.fill();
  ctx.strokeStyle = "#EAB34D";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#FFF7ED";
  ctx.font = `700 ${Math.round(size * 0.42)}px "Noto Serif SC", "Songti SC", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

export interface PosterOutput {
  blob: Blob;
  objectUrl: string;
}

function loadSafeImage(src?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || !src.trim()) {
      resolve(null);
      return;
    }
    const img = new Image();
    const isDataOrBlob = src.startsWith("data:") || src.startsWith("blob:");
    const isRelative = src.startsWith("/");
    if (!isDataOrBlob && !isRelative) {
      img.crossOrigin = "anonymous";
    }
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function canvasToPngOutput(canvas: HTMLCanvasElement): Promise<PosterOutput> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve({ blob, objectUrl: URL.createObjectURL(blob) });
            return;
          }
          try {
            const dataUrl = canvas.toDataURL("image/png");
            const parts = dataUrl.split(",");
            const bin = atob(parts[1] || "");
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            const fallbackBlob = new Blob([arr], { type: "image/png" });
            resolve({ blob: fallbackBlob, objectUrl: URL.createObjectURL(fallbackBlob) });
          } catch (err) {
            reject(err instanceof Error ? err : new Error("画布导出 PNG 失败"));
          }
        },
        "image/png",
        0.96
      );
    } catch (err) {
      reject(err instanceof Error ? err : new Error("画布导出 PNG 失败"));
    }
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverFit(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  radius: number,
  fallbackTitle: string,
  colors: PosterColors
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(size / iw, size / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = x + (size - dw) / 2;
    const dy = y + (size - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = colors.placeholderBg;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size * 0.09, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = colors.muted;
    ctx.font = '600 18px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = "center";
    const truncated = fallbackTitle.slice(0, 12);
    ctx.fillText(truncated, x + size / 2, y + size - 24);
  }

  // Subtle left vinyl sleeve spine crease
  const spineGrad = ctx.createLinearGradient(x, y, x + Math.max(12, size * 0.04), y);
  spineGrad.addColorStop(0, "rgba(0,0,0,0.22)");
  spineGrad.addColorStop(0.5, "rgba(255,255,255,0.10)");
  spineGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = spineGrad;
  ctx.fillRect(x, y, Math.max(12, size * 0.04), size);

  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  let out = text;
  if (ctx.measureText(out).width <= maxWidth) {
    ctx.fillText(out, x, y);
    return;
  }
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  ctx.fillText(`${out}…`, x, y);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\n+/);

  for (const para of paragraphs) {
    let current = "";
    for (const ch of para) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (lines.length >= maxLines) break;
    if (current) lines.push(current);
    if (lines.length >= maxLines) break;
  }

  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    if (text.length > lines.join("").length) {
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

function drawVinylDiscOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  discColorId?: string
) {
  const preset = getDiscColorPreset(discColorId);
  ctx.save();
  ctx.globalAlpha = preset.translucent ? (preset.id === "clear" ? 0.55 : 0.85) : 1;

  const grad = ctx.createRadialGradient(
    cx - radius * 0.2,
    cy - radius * 0.2,
    radius * 0.08,
    cx,
    cy,
    radius
  );
  grad.addColorStop(0, preset.highlightHex);
  grad.addColorStop(0.45, preset.baseHex);
  grad.addColorStop(1, preset.rimHex);

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = preset.rimHex;
  ctx.stroke();

  // Concentric grooves
  ctx.globalAlpha = preset.translucent ? 0.42 : 0.55;
  ctx.strokeStyle = preset.grooveHex;
  ctx.lineWidth = 1.2;
  for (const ratio of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * ratio, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Center label
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = preset.labelRingHex;
  ctx.fill();

  // Spindle hole
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = preset.centerDotHex;
  ctx.fill();

  ctx.restore();
}

export type PosterGridSize = "2x2" | "3x3" | "4x4";

export async function generateGrid3x3Poster(
  selectedVinyls: VinylRecord[],
  options: {
    title?: string;
    totalCollectionCount: number;
    totalSpins: number;
    theme: PosterTheme;
    showCaptions: boolean;
    gridSize?: PosterGridSize;
  }
): Promise<PosterOutput> {
  const gridSize: PosterGridSize = options.gridSize || "3x3";
  const cols = gridSize === "2x2" ? 2 : gridSize === "4x4" ? 4 : 3;
  const totalCells = cols * cols;
  const defaultTitle =
    gridSize === "2x2"
      ? "我的黑胶四宫格"
      : gridSize === "4x4"
        ? "我的黑胶十六宫格"
        : "我的黑胶九宫格";

  const items = selectedVinyls.slice(0, totalCells);
  const colors = getPosterColors(options.theme);
  const showCaptions = options.showCaptions;

  const width = 1200;
  const paddingX = 72;
  const gap = cols === 2 ? 34 : cols === 4 ? 22 : 28;
  const cellSize = Math.floor((width - paddingX * 2 - gap * (cols - 1)) / cols);
  const captionHeight = showCaptions ? (cols === 2 ? 68 : cols === 4 ? 52 : 62) : 0;
  const rowStep = cellSize + captionHeight + gap;
  const headerHeight = 196;
  const footerHeight = 112;
  const height = headerHeight + rowStep * cols - gap + footerHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持画布生成图片。");

  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);
  drawFestivePosterBackdrop(ctx, options.theme, width, height, colors);

  // Header
  ctx.fillStyle = options.theme === "christmas" || options.theme === "cny" ? colors.gold : colors.accent;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  const headerTag =
    options.theme === "christmas"
      ? "GROOVELOG · WINTER VINYL EDITION"
      : options.theme === "cny"
        ? "GROOVELOG · 丙午听春限定"
        : "GROOVELOG · VINYL ARCHIVE";
  ctx.fillText(headerTag, paddingX, 74);

  if (options.theme === "cny") {
    drawCnySealStamp(ctx, width - paddingX - 52, 48, 52, "丙午");
  }

  ctx.fillStyle = colors.ink;
  ctx.font = '700 46px "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  drawTruncatedText(
    ctx,
    (options.title || defaultTitle).trim() || defaultTitle,
    paddingX,
    132,
    width - paddingX * 2 - (options.theme === "cny" ? 68 : 0)
  );

  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(paddingX, 162);
  ctx.lineTo(width - paddingX, 162);
  ctx.stroke();

  const loadedImages = await Promise.all(items.map((v) => loadSafeImage(v.coverImage)));
  const titleFontSize = cols === 2 ? 26 : cols === 4 ? 18 : 22;
  const artistFontSize = cols === 2 ? 20 : cols === 4 ? 15 : 18;
  const titleOffsetY = cols === 2 ? 32 : cols === 4 ? 26 : 30;
  const artistOffsetY = cols === 2 ? 60 : cols === 4 ? 47 : 54;
  const cellRadius = cols === 4 ? 10 : 14;

  for (let i = 0; i < totalCells; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const x = paddingX + col * (cellSize + gap);
    const y = headerHeight + row * rowStep;
    const vinyl = items[i];

    if (vinyl) {
      drawCoverFit(
        ctx,
        loadedImages[i],
        x,
        y,
        cellSize,
        cellRadius,
        vinyl.title,
        colors
      );
      if (showCaptions) {
        ctx.fillStyle = colors.ink;
        ctx.font = `600 ${titleFontSize}px "PingFang SC", "Noto Sans SC", system-ui, sans-serif`;
        ctx.textAlign = "left";
        drawTruncatedText(ctx, vinyl.title, x + 2, y + cellSize + titleOffsetY, cellSize - 4);

        ctx.fillStyle = colors.muted;
        ctx.font = `400 ${artistFontSize}px "PingFang SC", "Noto Sans SC", system-ui, sans-serif`;
        drawTruncatedText(
          ctx,
          vinyl.artist || "未知艺人",
          x + 2,
          y + cellSize + artistOffsetY,
          cellSize - 4
        );
      }
    } else {
      ctx.save();
      drawRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
      ctx.fillStyle = colors.placeholderBg;
      ctx.fill();
      ctx.strokeStyle = colors.border;
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Footer
  const footerY = height - 68;
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(paddingX, footerY - 32);
  ctx.lineTo(width - paddingX, footerY - 32);
  ctx.stroke();

  const dateText = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  ctx.fillStyle = colors.muted;
  ctx.font = '500 22px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.fillText(
    `藏品总计 ${options.totalCollectionCount} 张 · 累计聆听 ${options.totalSpins} 次`,
    paddingX,
    footerY + 6
  );

  ctx.textAlign = "right";
  ctx.fillStyle = colors.subtle;
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(dateText, width - paddingX, footerY + 6);

  return canvasToPngOutput(canvas);
}

export async function generateSingleVinylPoster(
  vinyl: VinylRecord,
  options: { theme: PosterTheme }
): Promise<PosterOutput> {
  const colors = getPosterColors(options.theme);
  const width = 1080;
  const height = 1480;
  const paddingX = 76;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持画布生成图片。");

  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);
  drawFestivePosterBackdrop(ctx, options.theme, width, height, colors);

  // Outer Editorial Frame Card
  ctx.save();
  drawRoundedRect(ctx, 40, 40, width - 80, height - 80, 32);
  ctx.fillStyle = colors.cardBg;
  ctx.fill();
  ctx.strokeStyle =
    options.theme === "cny"
      ? "rgba(234, 179, 77, 0.55)"
      : options.theme === "christmas"
        ? "rgba(243, 198, 105, 0.38)"
        : colors.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Top Header
  ctx.fillStyle =
    options.theme === "christmas" || options.theme === "cny" ? colors.gold : colors.accent;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  const singleTag =
    options.theme === "christmas"
      ? "GROOVELOG · WINTER VINYL"
      : options.theme === "cny"
        ? "GROOVELOG · 丙午听春"
        : "GROOVELOG · SINGLE ARCHIVE";
  ctx.fillText(singleTag, paddingX, 114);

  const discPreset = getDiscColorPreset(vinyl.discColor);
  if (options.theme === "cny") {
    drawCnySealStamp(ctx, width - paddingX - 42, 86, 42, "丙午");
    ctx.textAlign = "right";
    ctx.fillStyle = colors.subtle;
    ctx.font = '500 20px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(`盘面：${discPreset.shortLabel}`, width - paddingX - 54, 114);
  } else {
    ctx.textAlign = "right";
    ctx.fillStyle = colors.subtle;
    ctx.font = '500 20px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(`盘面：${discPreset.shortLabel}`, width - paddingX, 114);
  }

  // Album Sleeve + Peeking Color-Matched Vinyl Disc
  const coverSize = 620;
  const coverX = paddingX + 14;
  const coverY = 160;
  drawVinylDiscOnCanvas(
    ctx,
    coverX + coverSize - 42,
    coverY + coverSize / 2,
    coverSize * 0.45,
    vinyl.discColor
  );
  const coverImg = await loadSafeImage(vinyl.coverImage);
  drawCoverFit(ctx, coverImg, coverX, coverY, coverSize, 18, vinyl.title, colors);

  // Title & Artist
  let cursorY = coverY + coverSize + 72;
  ctx.textAlign = "left";
  ctx.fillStyle = colors.ink;
  ctx.font = '700 46px "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  const titleLines = wrapTextLines(ctx, vinyl.title, width - paddingX * 2, 2);
  for (const line of titleLines) {
    ctx.fillText(line, paddingX, cursorY);
    cursorY += 56;
  }

  ctx.fillStyle = colors.accent;
  ctx.font = '600 30px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  drawTruncatedText(ctx, vinyl.artist, paddingX, cursorY + 8, width - paddingX * 2);
  cursorY += 54;

  // Metadata Strip
  const metaParts = [
    vinyl.genre,
    vinyl.year,
    vinyl.label,
    vinyl.format,
    `聆听 ${vinyl.playCount || 0} 次`,
    vinyl.rating ? `评分 ${vinyl.rating}★` : "",
  ].filter(Boolean);
  ctx.fillStyle = colors.muted;
  ctx.font = '500 22px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  drawTruncatedText(ctx, metaParts.join(" · "), paddingX, cursorY + 4, width - paddingX * 2);
  cursorY += 46;

  // Divider
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(paddingX, cursorY);
  ctx.lineTo(width - paddingX, cursorY);
  ctx.stroke();
  cursorY += 44;

  // Notes or Key Tracks
  const noteSource =
    (vinyl.notes && vinyl.notes.trim()) ||
    (vinyl.keyTracks && vinyl.keyTracks.length > 0
      ? `代表曲目：${vinyl.keyTracks.join(" / ")}`
      : "黑胶转盘上的每一次转动，都是属于自己的时间刻度。");

  ctx.fillStyle = colors.muted;
  ctx.font = '400 24px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  const noteLines = wrapTextLines(ctx, noteSource, width - paddingX * 2, 4);
  for (const line of noteLines) {
    ctx.fillText(line, paddingX, cursorY);
    cursorY += 36;
  }

  // Footer
  const footerY = height - 86;
  ctx.fillStyle = colors.subtle;
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  ctx.fillText(
    new Date().toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }),
    paddingX,
    footerY
  );
  ctx.textAlign = "right";
  ctx.fillText("exvita.com/vinyl", width - paddingX, footerY);

  return canvasToPngOutput(canvas);
}
