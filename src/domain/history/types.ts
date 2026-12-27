export interface MediaProgressRecord {
  readonly itemId: string;       // Stable relative file name within the folder
  readonly itemTitle: string;
  readonly position: number;     // Current playback time in seconds
  readonly duration: number;     // Total video duration in seconds
  readonly percentage: number;   // Precomputed integer 0-100
  readonly isCompleted: boolean; // True if >= 90% or remaining <= 30s
  readonly updatedAt: number;    // Epoch timestamp (ms)
}

export interface FolderHistoryRecord {
  readonly folderPath: string;   // Normalized absolute folder path (Primary Key)
  readonly title: string;        // Folder display name
  readonly totalItems: number;   // Total video count at last scan
  readonly lastItemId: string;   // Last played MediaFile.id
  readonly lastItemTitle: string;
  readonly lastWatchedAt: number;
  readonly itemProgressMap: Readonly<Record<string, MediaProgressRecord>>;
}
