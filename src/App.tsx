import { TitleBar } from "./components/layout/TitleBar";
import { Notify } from "./components/ui/Notify";
import { PlaylistSidebar } from "./components/layout/PlaylistSidebar";
import { VideoPlayer } from "./components/player/VideoPlayer";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { useUiStore } from "./store/uiStore";
import { useImmersiveHover } from "./hooks/useImmersiveHover";
import { useGlobalHotkeys } from "./hooks/useGlobalHotkeys";
import { useFileDrop } from "./hooks/useFileDrop";

function App() {
  const isImmersive = useUiStore((s) => s.isImmersive);
  const isCursorHidden = useUiStore((s) => s.isCursorHidden);
  useImmersiveHover();
  useGlobalHotkeys();
  useFileDrop();

  return (
    <div
      className={`flex w-screen h-screen bg-transparent text-white overflow-hidden rounded-lg relative ${
        isCursorHidden ? "cursor-none" : ""
      }`}
    >
      <TitleBar />
      <Notify />

      <div
        className={`flex flex-1 w-full h-full overflow-hidden relative rounded-lg bg-[#0f0f0f] shadow-2xl ring-1 ring-white/10 ${
          isImmersive ? "pt-0" : "pt-[48px]"
        }`}
      >
        <main className="flex-1 relative overflow-hidden bg-black flex">
          <div className="w-full h-full flex">
            <VideoPlayer />
          </div>
        </main>

        <ErrorBoundary fallbackTitle="側邊欄面板發生錯誤">
          <PlaylistSidebar />
        </ErrorBoundary>
      </div>
    </div>
  );
}

export default App;
