import React from "react";
import { FileVideo, FolderOpen, Search, Loader2 } from "lucide-react";
import type { SidebarTab } from "../../../store/uiStore";

interface SidebarActionBarProps {
  tab: SidebarTab;
  isLoading: boolean;
  filterValue: string;
  onFilterChange: (value: string) => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
}

export const SidebarActionBar: React.FC<SidebarActionBarProps> = ({
  tab,
  isLoading,
  filterValue,
  onFilterChange,
  onOpenFile,
  onOpenFolder,
}) => {
  if (tab === "nowPlaying") {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenFile}
          disabled={isLoading}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-gray-200 hover:text-white transition-all disabled:opacity-50 cursor-pointer"
        >
          {isLoading ? (
            <Loader2 size={13} className="animate-spin text-[#facc15]" />
          ) : (
            <FileVideo size={13} className="text-[#facc15]" />
          )}
          <span>開啟檔案</span>
        </button>

        <button
          type="button"
          onClick={onOpenFolder}
          disabled={isLoading}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#facc15]/10 hover:bg-[#facc15]/20 border border-[#facc15]/30 text-xs font-medium text-[#facc15] transition-all disabled:opacity-50 cursor-pointer"
        >
          <FolderOpen size={13} />
          <span>匯入資料夾</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 bg-[#1a1a1a] border border-white/10 rounded-xl px-3 py-1.5 focus-within:border-[#facc15]/50 focus-within:ring-1 focus-within:ring-[#facc15]/30 transition-all">
      <input
        type="text"
        value={filterValue}
        onChange={(e) => onFilterChange(e.target.value)}
        placeholder="搜尋歷史資料夾..."
        className="w-full bg-transparent text-xs text-white placeholder-gray-500 py-0.5 focus:outline-none selection:bg-[#facc15]/30"
      />
      <Search size={13} className="text-gray-500 shrink-0" />
    </div>
  );
};
