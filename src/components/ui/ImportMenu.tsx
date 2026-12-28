import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FileVideo, FolderOpen, FolderPlus } from "lucide-react";
import { Tooltip } from "./Tooltip";
import { playbackController } from "../../services/PlaybackController";

interface ImportMenuProps {
  onOpenChange?: (isOpen: boolean) => void;
}

/**
 * Minimal header import menu unifying single-file and folder native Explorer dialogs.
 */
export const ImportMenu: React.FC<ImportMenuProps> = ({ onOpenChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const setOpen = (next: boolean) => {
    setIsOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleOpenFolder = () => {
    setOpen(false);
    playbackController.pickAndOpenFolder();
  };

  const handleOpenFile = () => {
    setOpen(false);
    playbackController.pickAndOpenFile();
  };

  return (
    <div ref={containerRef} className="relative">
      <Tooltip content="Import Media" position="bottom" disabled={isOpen}>
        <button
          type="button"
          onClick={() => setOpen(!isOpen)}
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
            isOpen
              ? "text-[#facc15] bg-white/10"
              : "text-gray-400 hover:text-white hover:bg-white/10"
          }`}
          aria-label="Import media"
          aria-expanded={isOpen}
          aria-haspopup="menu"
        >
          <FolderPlus size={16} />
        </button>
      </Tooltip>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className="absolute right-0 top-full mt-2 w-56 p-1.5 rounded-xl bg-[#141414]/95 backdrop-blur-xl border border-white/10 shadow-2xl z-50 select-none"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleOpenFolder}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-gray-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <FolderOpen size={14} className="text-[#facc15]" />
                <span>Import Folder</span>
              </span>
              <span className="text-[10px] font-mono text-gray-500">Ctrl+Shift+O</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleOpenFile}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-gray-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <FileVideo size={14} className="text-gray-300" />
                <span>Open Video File</span>
              </span>
              <span className="text-[10px] font-mono text-gray-500">Ctrl+O</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
