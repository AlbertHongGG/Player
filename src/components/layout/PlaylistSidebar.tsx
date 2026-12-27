import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Film, History } from "lucide-react";
import { useSessionStore } from "../../store/sessionStore";
import { useUiStore } from "../../store/uiStore";
import { useHistoryCount } from "../../store/historyStore";
import { playbackController } from "../../services/PlaybackController";
import { SidebarActionBar } from "./sidebar/SidebarActionBar";
import { MediaListView } from "./sidebar/MediaListView";
import { HistoryListView } from "./sidebar/HistoryListView";

export const PlaylistSidebar: React.FC = () => {
  const session = useSessionStore((s) => s.session);
  const isLoading = useSessionStore((s) => s.isLoading);

  const {
    isSidebarOpen,
    isImmersive,
    sidebarTab,
    setSidebarTab,
    historyFilterQuery,
    setHistoryFilterQuery,
  } = useUiStore();

  const historyCount = useHistoryCount();

  const handleOpenFile = () => {
    playbackController.pickAndOpenFile();
  };

  const handleOpenFolder = () => {
    playbackController.pickAndOpenFolder();
  };

  return (
    <AnimatePresence>
      {isSidebarOpen && (
        <>
          {isImmersive && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 z-30 bg-black/50 backdrop-blur-[2px]"
              onClick={() => useUiStore.getState().toggleSidebar()}
            />
          )}

          <motion.div
            initial={isImmersive ? { x: 340, opacity: 0 } : { width: 0, opacity: 0 }}
            animate={isImmersive ? { x: 0, opacity: 1 } : { width: 340, opacity: 1 }}
            exit={isImmersive ? { x: 340, opacity: 0 } : { width: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className={
              isImmersive
                ? "absolute top-0 right-0 h-full w-[340px] bg-[#121212]/95 backdrop-blur-xl border-l border-white/10 shadow-2xl flex flex-col overflow-hidden z-50 select-none"
                : "h-full bg-[#121212] border-l border-white/10 flex flex-col overflow-hidden shrink-0 z-30 select-none"
            }
          >
            {/* Header: Segmented Tabs & Contextual Action Bar */}
            <div className="p-3 border-b border-white/5 space-y-2.5 shrink-0 bg-[#0d0d0d]/40">
              <div className="flex items-center p-0.5 bg-[#181818] border border-white/10 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSidebarTab("nowPlaying")}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    sidebarTab === "nowPlaying"
                      ? "bg-[#242424] text-white shadow-sm"
                      : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  <Film
                    size={13}
                    className={sidebarTab === "nowPlaying" ? "text-[#facc15]" : ""}
                  />
                  <span>當前播放</span>
                  {session && (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#facc15]/10 text-[#facc15] border border-[#facc15]/20">
                      {session.items.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSidebarTab("history")}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    sidebarTab === "history"
                      ? "bg-[#242424] text-white shadow-sm"
                      : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  <History
                    size={13}
                    className={sidebarTab === "history" ? "text-[#facc15]" : ""}
                  />
                  <span>觀看歷史</span>
                  {historyCount > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-white/10 text-gray-300">
                      {historyCount}
                    </span>
                  )}
                </button>
              </div>

              <SidebarActionBar
                tab={sidebarTab}
                isLoading={isLoading}
                filterValue={historyFilterQuery}
                onFilterChange={setHistoryFilterQuery}
                onOpenFile={handleOpenFile}
                onOpenFolder={handleOpenFolder}
              />
            </div>

            <div className="flex-1 overflow-hidden flex flex-col relative">
              <div
                className={`flex-1 overflow-hidden flex flex-col ${
                  sidebarTab === "nowPlaying" ? "flex" : "hidden"
                }`}
              >
                <MediaListView onOpenFolder={handleOpenFolder} />
              </div>

              <div
                className={`flex-1 overflow-hidden flex flex-col ${
                  sidebarTab === "history" ? "flex" : "hidden"
                }`}
              >
                <HistoryListView onOpenFolder={handleOpenFolder} />
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
