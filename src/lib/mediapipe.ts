// MediaPipe WASM runtime, pinned to the installed @mediapipe/tasks-vision version.
export const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";

/** Camera permission can remain pending indefinitely. Wait for decoded pixels before loading vision. */
export function onVideoReady(video: HTMLVideoElement | null, start: () => void) {
  if (!video) return;
  if (video.readyState >= 2) start();
  else {
    video.addEventListener("loadeddata", start, { once: true });
    return () => video.removeEventListener("loadeddata", start);
  }
}
