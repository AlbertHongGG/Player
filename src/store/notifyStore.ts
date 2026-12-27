import { create } from "zustand";

type NotifyType = "success" | "error" | "info" | "warning";

interface NotifyStore {
  message: string | null;
  type: NotifyType;
  show: (message: string, type?: NotifyType) => void;
  hide: () => void;
}

let hideTimer: ReturnType<typeof setTimeout> | null = null;

function clearHideTimer() {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

export const useNotifyStore = create<NotifyStore>((set) => ({
  message: null,
  type: "info",
  show: (message, type = "info") => {
    clearHideTimer();
    set({ message, type });
    hideTimer = setTimeout(() => {
      hideTimer = null;
      set({ message: null });
    }, 3000);
  },
  hide: () => {
    clearHideTimer();
    set({ message: null });
  },
}));
