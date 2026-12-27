import { open } from "@tauri-apps/plugin-dialog";
import { SUPPORTED_VIDEO_EXTENSIONS } from "../domain/media/types";

export const fileDialogService = {
  async pickVideoFile(): Promise<string | null> {
    const selected = await open({
      title: "開啟影片檔案",
      multiple: false,
      directory: false,
      filters: [
        {
          name: "影片檔案",
          extensions: [...SUPPORTED_VIDEO_EXTENSIONS],
        },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },

  async pickFolder(): Promise<string | null> {
    const selected = await open({
      title: "匯入影片資料夾",
      multiple: false,
      directory: true,
    });
    return typeof selected === "string" ? selected : null;
  },
};
