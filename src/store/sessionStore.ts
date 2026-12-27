import { create } from "zustand";
import type { MediaFile, PlaybackSession } from "../types/bindings";

interface SessionStore {
  session: PlaybackSession | null;
  activeItemId: string | null;
  isLoading: boolean;
  error: string | null;

  setSession: (session: PlaybackSession | null, activeItemId?: string | null) => void;
  setActiveItemId: (itemId: string | null) => void;
  setIsLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionStore>((set) => ({
  session: null,
  activeItemId: null,
  isLoading: false,
  error: null,

  setSession: (session, activeItemId = null) =>
    set({ session, activeItemId, error: null }),
  setActiveItemId: (activeItemId) => set({ activeItemId }),
  setIsLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  clear: () => set({ session: null, activeItemId: null, isLoading: false, error: null }),
}));

export const selectActiveItem = (state: SessionStore): MediaFile | null => {
  if (!state.session || !state.activeItemId) return null;
  return state.session.items.find((item) => item.id === state.activeItemId) ?? null;
};
