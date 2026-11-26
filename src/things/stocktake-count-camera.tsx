"use client";
// Camera scan for the stock count: the browser's BarcodeDetector (Chromium only) on a live getUserMedia stream. Formats code_128, code_39, ean_13, qr_code;
// default camera "environment"; switch camera; torch. The same value is not sent twice in a row (it resets only when a frame shows no code).
// No BarcodeDetector or no camera API -> onUnavailable("unsupported"); camera refused or failed -> onUnavailable("denied"). No library is used.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/t";
import { Button, Icons } from "@/components/hallmark";

export const cameraSupported = () => typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

export function CameraBox({ onCode, onUnavailable }: { onCode: (code: string) => void; onUnavailable: (why: "unsupported" | "denied") => void }) {
  const { t } = useT();
  const m = (k: string) => t("gold-stocktake", `stockCount.${k}`);
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onUnavailable });
  useEffect(() => { cb.current = { onCode, onUnavailable }; });
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [torch, setTorch] = useState(false);
  const stream = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!cameraSupported()) { cb.current.onUnavailable("unsupported"); return; }
    let stopped = false, timer: ReturnType<typeof setTimeout>, last = "";
    const detector = new (window as any).BarcodeDetector({ formats: ["code_128", "code_39", "ean_13", "qr_code"] });
    const stopStream = () => stream.current?.getTracks().forEach((x) => x.stop());
    const loop = async () => {
      if (stopped) return;
      try {
        const v = video.current ? (await detector.detect(video.current))[0]?.rawValue : undefined;
        if (v) { if (v !== last) { last = v; cb.current.onCode(v); } } else last = "";
      } catch { /* a frame that cannot be read is skipped */ }
      timer = setTimeout(loop, 200);
    };
    (async () => {
      try { stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } }); }
      catch { if (!stopped) cb.current.onUnavailable("denied"); return; }
      if (stopped) return stopStream();
      if (video.current) { video.current.srcObject = stream.current; await video.current.play().catch(() => {}); }
      loop();
    })();
    return () => { stopped = true; clearTimeout(timer); stopStream(); setTorch(false); };
  }, [facing]);

  const toggleTorch = () => {
    const track = stream.current?.getVideoTracks()[0];
    track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch((x) => !x)).catch(() => {});   // a device without a torch stays off
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="relative w-full max-w-[30rem] overflow-hidden rounded-[12px] bg-black">
        <video ref={video} playsInline muted aria-label={m("useCamera")} className="block aspect-[4/3] w-full object-cover" />
        <div aria-hidden className="pointer-events-none absolute inset-0 m-auto h-1/3 w-2/3 rounded-[10px] shadow-[0_0_0_2px_rgb(255_255_255/.9),0_0_0_9999px_rgb(0_0_0/.35)]" />
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" variant="soft" icon={<Icons.SwitchCamera aria-hidden />} onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>{m("switchCamera")}</Button>
        <Button size="sm" variant="soft" icon={<Icons.Flashlight aria-hidden />} aria-pressed={torch} onClick={toggleTorch}>{m("torch")}</Button>
      </div>
    </div>
  );
}
