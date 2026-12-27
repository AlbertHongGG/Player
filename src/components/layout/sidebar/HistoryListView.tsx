import React, { useMemo, useCallback } from "react";
import { History, Search } from "lucide-react";
import { useHistoryStore, useHistoryIds } from "../../../store/historyStore";
import { useUiStore } from "../../../store/uiStore";
import { useNotifyStore } from "../../../store/notifyStore";
import { playbackController } from "../../../services/PlaybackController";
import { HistoryItemCard } from "./HistoryItemCard";
import { SidebarEmptyState } from "./SidebarEmptyState";

interface HistoryListViewProps {
  onOpenFolder?: () => void;
}

export const HistoryListView: React.FC<HistoryListViewProps> = ({ onOpenFolder }) => {
  const historyFilterQuery = useUiStore((s) => s.historyFilterQuery);
  const setHistoryFilterQuery = useUiStore((s) => s.setHistoryFilterQuery);
  const { show } = useNotifyStore();

  const historyIds = useHistoryIds();
  const byId = useHistoryStore((s) => s.byId);
  const removeEntry = useHistoryStore((s) => s.removeEntry);

  const filteredIds = useMemo(() => {
    const q = historyFilterQuery.trim().toLowerCase();
    if (!q) return historyIds;
    return historyIds.filter((id) => {
      const record = byId[id];
      return record && record.title.toLowerCase().includes(q);
    });
  }, [historyIds, byId, historyFilterQuery]);

  const handleSelectHistory = useCallback(
    async (folderPath: string, lastItemId?: string) => {
      await playbackController.openFolder(folderPath, {
        itemId: lastItemId,
        autoCloseSidebarInImmersive: true,
      });
    },
    []
  );

  const handleDeleteEntry = useCallback(
    (e: React.MouseEvent, folderPath: string, title: string) => {
      e.stopPropagation();
      removeEntry(folderPath);
      show(`已移除「${title}」的觀看紀錄`, "info");
    },
    [removeEntry, show]
  );

  if (historyIds.length === 0) {
    return (
      <SidebarEmptyState
        icon={History}
        title="NO HISTORY"
        onClick={onOpenFolder}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Cohesive search bar scoped solely to the History tab */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <div className="flex items-center gap-1.5 bg-[#1a1a1a] border border-white/10 rounded-xl px-3 py-1.5 focus-within:border-[#facc15]/50 focus-within:ring-1 focus-within:ring-[#facc15]/30 transition-all">
          <input
            type="text"
            value={historyFilterQuery}
            onChange={(e) => setHistoryFilterQuery(e.target.value)}
            placeholder="搜尋歷史資料夾..."
            className="w-full bg-transparent text-xs text-white placeholder-gray-500 py-0.5 focus:outline-none selection:bg-[#facc15]/30"
          />
          <Search size={13} className="text-gray-500 shrink-0" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2 pb-6">
        {filteredIds.map((id) => (
          <HistoryItemCard
            key={id}
            folderPath={id}
            onSelect={handleSelectHistory}
            onDelete={handleDeleteEntry}
          />
        ))}

        {filteredIds.length === 0 && historyFilterQuery && (
          <div className="text-center py-12 text-gray-500 text-xs font-mono uppercase tracking-widest">
            找不到「{historyFilterQuery}」
          </div>
        )}
      </div>
    </div>
  );
};
