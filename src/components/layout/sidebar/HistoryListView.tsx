import React, { useMemo, useCallback } from "react";
import { History } from "lucide-react";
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
