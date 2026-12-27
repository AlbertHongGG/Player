import React from "react";
import { motion } from "framer-motion";
import { Film, FileVideo, FolderOpen } from "lucide-react";
import { playbackController } from "../../services/PlaybackController";

export const VideoEmptyState: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-gradient-to-b from-transparent to-black/40 select-none px-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="flex flex-col items-center text-center"
      >
        <div className="relative flex items-center justify-center w-24 h-24 rounded-full bg-[#111111] border border-white/10 shadow-2xl mb-7">
          <Film
            size={40}
            strokeWidth={1.8}
            className="text-[#facc15] drop-shadow-[0_0_12px_rgba(250,204,21,0.35)]"
          />
        </div>

        <h2 className="text-3xl font-bold mb-2 text-white tracking-tight">
          Player
        </h2>
        <p className="text-xs text-gray-400 tracking-[0.18em] uppercase font-semibold mb-8">
          Local Video Player
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => playbackController.pickAndOpenFile()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#facc15] hover:bg-[#fde047] text-black text-xs font-bold tracking-wide transition-all cursor-pointer shadow-lg shadow-[#facc15]/10"
          >
            <FileVideo size={15} />
            <span>開啟影片檔案</span>
          </button>

          <button
            type="button"
            onClick={() => playbackController.pickAndOpenFolder()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-semibold tracking-wide transition-all cursor-pointer"
          >
            <FolderOpen size={15} />
            <span>匯入資料夾</span>
          </button>
        </div>

        <p className="text-[11px] text-gray-500 mt-6 tracking-wide">
          也可以直接將影片檔案或資料夾拖曳至此視窗播放（Ctrl+O / Ctrl+Shift+O）
        </p>
      </motion.div>
    </div>
  );
};
