import { useEffect, useRef, useCallback } from "react";
import { useVideoStore } from "../store/videoStore";
import { useUiStore } from "../store/uiStore";

export function useImmersiveHover(): void {
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const isFullscreen = useVideoStore((s) => s.isFullscreen);
  const isImmersive = useUiStore((s) => s.isImmersive);

  const idleTimerRef = useRef<number | null>(null);

  const resetIdleTimer = useCallback(() => {
    const ui = useUiStore.getState();
    ui.setIsCursorHidden(false);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    if (isPlaying && (isImmersive || isFullscreen)) {
      idleTimerRef.current = window.setTimeout(() => {
        const uiState = useUiStore.getState();
        if (!uiState.isTopHovered && !uiState.isBottomHovered) {
          uiState.setIsCursorHidden(true);
          uiState.setIsNearTop(false);
          uiState.setIsNearBottom(false);
        }
      }, 2500);
    }
  }, [isPlaying, isImmersive, isFullscreen]);

  useEffect(() => {
    const ui = useUiStore.getState();
    if (!isImmersive && !isFullscreen) {
      ui.setIsNearTop(false);
      ui.setIsNearBottom(false);
      ui.setIsCursorHidden(false);
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const topBoundary = 100;
      const bottomBoundary = window.innerHeight - 130;

      const uiState = useUiStore.getState();
      const isInsideSidebar = uiState.isSidebarOpen && e.clientX >= window.innerWidth - 340;

      uiState.setIsNearTop(e.clientY <= topBoundary && !isInsideSidebar);
      uiState.setIsNearBottom(e.clientY >= bottomBoundary && !isInsideSidebar);
      resetIdleTimer();
    };

    const handleMouseLeave = () => {
      const uiState = useUiStore.getState();
      uiState.setIsNearTop(false);
      uiState.setIsNearBottom(false);
      uiState.setIsCursorHidden(true);
    };

    window.addEventListener("mousemove", handleMouseMove);
    document.documentElement.addEventListener("mouseleave", handleMouseLeave);

    resetIdleTimer();

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.documentElement.removeEventListener("mouseleave", handleMouseLeave);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, [isImmersive, isFullscreen, resetIdleTimer]);
}
