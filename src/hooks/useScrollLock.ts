import { useEffect } from "react";

let activeLockCount = 0;
let savedScrollX = 0;
let savedScrollY = 0;

interface SavedStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
}

let savedStyles: SavedStyles | null = null;

function acquireScrollLock() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (activeLockCount === 0) {
    const html = document.documentElement;
    const body = document.body;

    savedScrollX = window.scrollX || window.pageXOffset || 0;
    savedScrollY = window.scrollY || window.pageYOffset || 0;

    savedStyles = {
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyOverflow: body.style.overflow,
      bodyOverscrollBehavior: body.style.overscrollBehavior,
    };

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    // Pin body at current scroll offset so iOS Safari / mobile browsers cannot
    // scroll the underlying page while dragging inside any floating modal/drawer.
    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = `-${savedScrollX}px`;
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
  }

  activeLockCount += 1;
}

function releaseScrollLock() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (activeLockCount <= 0) return;

  activeLockCount -= 1;

  if (activeLockCount === 0 && savedStyles) {
    const html = document.documentElement;
    const body = document.body;

    html.style.overflow = savedStyles.htmlOverflow;
    html.style.overscrollBehavior = savedStyles.htmlOverscrollBehavior;

    body.style.position = savedStyles.bodyPosition;
    body.style.top = savedStyles.bodyTop;
    body.style.left = savedStyles.bodyLeft;
    body.style.right = savedStyles.bodyRight;
    body.style.width = savedStyles.bodyWidth;
    body.style.overflow = savedStyles.bodyOverflow;
    body.style.overscrollBehavior = savedStyles.bodyOverscrollBehavior;

    const restoreX = savedScrollX;
    const restoreY = savedScrollY;
    savedStyles = null;

    try {
      window.scrollTo({
        top: restoreY,
        left: restoreX,
        behavior: "instant" as ScrollBehavior,
      });
    } catch {
      window.scrollTo(restoreX, restoreY);
    }
  }
}

/**
 * Locks background page scrolling with reference counting so nested/overlapping
 * modals and drawers preserve the exact underlying scroll position on close
 * (including iOS Safari and mobile PWAs).
 */
export function useScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked) return;
    acquireScrollLock();
    return () => {
      releaseScrollLock();
    };
  }, [isLocked]);
}
