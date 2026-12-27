import React from "react";
import { Play, Film, CheckCircle2, FolderOpen, FileVideo } from "lucide-react";
import { useSessionStore } from "../../../store/sessionStore";
import { useHistoryItem } from "../../../store/historyStore";
import { playbackController } from "../../../services/PlaybackController";
import { formatFileSize } from "../../../domain/media/formatters";
import { isTrackableSession } from "../../../domain/history/rules";
import type { MediaFile } from "../../../types/bindings";
import { SidebarEmptyState } from "./SidebarEmptyState";

interface MediaListViewProps {
  onOpenFolder: () => void;
}

export const MediaListView: React.FC<MediaListViewProps> = ({ onOpenFolder }) => {
  const session = useSessionStore((s) => s.session);
  const activeItemId = useSessionStore((s) => s.activeItemId);

  const isFolder = isTrackableSession(session);
  const historyEntry = useHistoryItem(isFolder ? session.rootPath : null);

  if (!session) {
    return (
      <SidebarEmptyState
        icon={Film}
        title="NO MEDIA"
        onClick={onOpenFolder}
      />
    );
  }

  const handleSelectItem = (item: MediaFile) => {
    playbackController.playItem(item, {
      announceResume: true,
      closeSidebarInImmersive: true,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar p-3 pb-12 space-y-2">
      {/* Current Source Header */}
      <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 text-[11px] text-gray-300">
        {isFolder ? (
          <FolderOpen size={13} className="text-[#facc15] shrink-0" />
        ) : (
          <FileVideo size={13} className="text-[#facc15] shrink-0" />
        )}
        <span className="font-semibold truncate flex-1" title={session.rootPath}>
          {session.title}
        </span>
        <span className="text-[10px] font-mono text-gray-500 shrink-0">
          {isFolder ? `${session.items.length} 部` : "單檔"}
        </span>
      </div>

      {/* Single-file notice */}
      {!isFolder && (
        <p className="px-2 text-[10px] text-gray-500">
          單檔播放模式不會寫入歷史紀錄
        </p>
      )}

      {/* Media Items */}
      <div className="space-y-1.5">
        {session.items.map((item, idx) => {
          const isSelected = activeItemId === item.id;
          const progress = isFolder ? historyEntry?.itemProgressMap[item.id] : undefined;
          const isCompleted = progress?.isCompleted ?? false;
          const percentage = progress?.percentage ?? 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectItem(item)}
              className={`w-full text-left p-3 rounded-xl transition-all duration-200 border flex flex-col gap-1.5 group relative cursor-pointer overflow-hidden ${
                isSelected
                  ? "bg-[#facc15]/10 border-[#facc15]/40 text-white shadow-[0_0_15px_rgba(250,204,21,0.12)]"
                  : "bg-white/[0.02] border-white/5 text-gray-300 hover:bg-white/[0.06] hover:border-white/15"
              }`}
            >
              <div className="flex items-center justify-between w-full gap-2">
                <div className="flex items-center gap-2 overflow-hidden flex-1">
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? "bg-[#facc15] text-black"
                        : isCompleted
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : "bg-white/10 text-gray-400 group-hover:text-white"
                    }`}
                  >
                    {isSelected ? (
                      <Play size={11} className="fill-current ml-0.5" />
                    ) : isCompleted ? (
                      <CheckCircle2 size={12} />
                    ) : (
                      <span className="text-[10px] font-mono font-bold">{idx + 1}</span>
                    )}
                  </div>
                  <span
                    className={`text-xs font-medium truncate ${
                      isSelected ? "text-[#facc15] font-semibold" : ""
                    }`}
                    title={item.fileName}
                  >
                    {item.title}
                  </span>
                </div>

                {isFolder && isCompleted ? (
                  <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                    已看過
                  </span>
                ) : isFolder && percentage > 0 ? (
                  <span className="text-[9px] font-mono font-medium text-gray-400 shrink-0">
                    {percentage}%
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2 text-[10px] text-gray-500 pl-8 font-mono uppercase">
                <span>{item.extension}</span>
                <span>•</span>
                <span>{formatFileSize(item.fileSize)}</span>
              </div>

              {isFolder && !isCompleted && percentage > 0 && (
                <div className="w-full bg-white/5 h-0.5 rounded-full overflow-hidden mt-0.5">
                  <div
                    className="bg-[#facc15]/80 h-full rounded-full transition-all duration-300"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
