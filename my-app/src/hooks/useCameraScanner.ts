import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { createFrameDecoder, type DecodeEngine, type FrameDecoder } from "../lib/qrDecoder";
import { errorName } from "../lib/errors";

// Live camera scanning. The stream is stopped whenever it isn't needed: after a
// code is found, when the tab is hidden, and when the component unmounts.
//
/** Why the camera can't be used here at all. */
export type CameraSupport = "ok" | "insecure" | "unsupported";

/** What the camera is doing, or why it isn't. */
export type CameraStatus =
  | "idle"
  | "starting"
  | "live"
  | "paused"
  | "denied"
  | "nocamera"
  | "insecure"
  | "unsupported"
  | "inuse"
  | "error";

/** Camera permission as the Permissions API reports it; "unknown" where it can't tell. */
export type CameraPermission = PermissionState | "unknown";

export interface CameraDevice {
  deviceId: string;
  label: string;
}

export interface CameraScanner {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  /** Start (or restart) the camera, optionally a specific one */
  start: (preferredId?: string) => Promise<void>;
  stop: (nextStatus?: CameraStatus) => void;
  switchCamera: () => void;
  cameras: CameraDevice[];
  deviceId: string;
  engine: DecodeEngine | "";
  permission: CameraPermission;
}

const SCAN_INTERVAL_MS = 120;

export function cameraSupport(): CameraSupport {
  if (typeof window === "undefined") return "unsupported";
  if (!window.isSecureContext) return "insecure";
  // mediaDevices is undefined on insecure pages and in some embedded browsers
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (typeof media?.getUserMedia !== "function") return "unsupported";
  return "ok";
}

// Map getUserMedia errors to a status the UI can explain
export function statusForError(err: unknown): CameraStatus {
  switch (errorName(err)) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "nocamera";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "inuse";
    default:
      return "error";
  }
}

export default function useCameraScanner({ onResult }: { onResult: (text: string) => void }): CameraScanner {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef(0); // bumps on every start/stop so late callbacks are ignored
  const onResultRef = useRef(onResult);
  const [status, setStatus] = useState<CameraStatus>(() => {
    const support = cameraSupport();
    return support === "ok" ? "idle" : support;
  });
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [engine, setEngine] = useState<DecodeEngine | "">("");

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const release = useCallback(() => {
    sessionRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => {
      t.stop();
    });
    streamRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const stop = useCallback(
    (nextStatus: CameraStatus = "idle") => {
      release();
      setStatus((s) => (cameraSupport() === "ok" ? nextStatus : s));
    },
    [release]
  );

  const scanLoop = useCallback(async (session: number, decoder: FrameDecoder) => {
    const video = videoRef.current;
    while (session === sessionRef.current) {
      if (video && video.readyState >= 2 && !video.paused) {
        let text: string | null = null;
        try {
          text = await decoder.decode(video);
        } catch {
          text = null;
        }
        if (session !== sessionRef.current) return;
        if (text) {
          release();
          setStatus("idle");
          // vibrate is missing in Safari and desktop browsers
          (navigator as Partial<Navigator>).vibrate?.(40);
          onResultRef.current(text);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, SCAN_INTERVAL_MS));
    }
  }, [release]);

  const start = useCallback(
    async (preferredId: string = deviceId): Promise<void> => {
      const support = cameraSupport();
      if (support !== "ok") {
        setStatus(support);
        return;
      }
      release();
      const session = sessionRef.current;
      setStatus("starting");

      const video: MediaTrackConstraints = preferredId
        ? { deviceId: { exact: preferredId } }
        : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } };

      let stream: MediaStream | undefined;
      try {
        // Load the decoder at the same time as the permission prompt
        const [s, decoder] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video, audio: false }),
          createFrameDecoder(),
        ]);
        stream = s;
        // Left scan mode or pressed stop while the prompt was open: hang up straight away
        if (session !== sessionRef.current) {
          stream.getTracks().forEach((t) => {
            t.stop();
          });
          return;
        }
        streamRef.current = stream;
        setEngine(decoder.engine);

        const track = stream.getVideoTracks()[0];
        // Another app took the camera, or it was unplugged
        track?.addEventListener("ended", () => {
          if (session === sessionRef.current) stop("inuse");
        });
        const current = track?.getSettings().deviceId ?? "";
        setDeviceId(current);

        const el = videoRef.current;
        if (!el) {
          release();
          return;
        }
        el.srcObject = stream;
        el.muted = true;
        el.setAttribute("playsinline", "");
        await el.play();
        if (session !== sessionRef.current) return;
        setStatus("live");

        // Labels are only available once permission is granted
        const devices = await navigator.mediaDevices.enumerateDevices().catch((): MediaDeviceInfo[] => []);
        const videos = devices
          .filter((d) => d.kind === "videoinput")
          .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
        if (session === sessionRef.current) setCameras(videos);

        void scanLoop(session, decoder);
      } catch (err) {
        if (session !== sessionRef.current) return;
        stream?.getTracks().forEach((t) => {
          t.stop();
        });
        streamRef.current = null;
        // A saved camera that disappeared: retry with whichever camera there is
        const name = errorName(err);
        if (preferredId && (name === "OverconstrainedError" || name === "NotFoundError")) {
          setDeviceId("");
          void start("");
          return;
        }
        const next = statusForError(err);
        // Expected states (blocked, missing, busy) are explained on screen; log only surprises
        if (next === "error") console.error(err);
        setStatus(next);
      }
    },
    [deviceId, release, scanLoop, stop]
  );

  const switchCamera = useCallback(() => {
    if (cameras.length < 2) return;
    const index = cameras.findIndex((c) => c.deviceId === deviceId);
    const next = cameras[(index + 1) % cameras.length];
    if (next) void start(next.deviceId);
  }, [cameras, deviceId, start]);

  // Stop when the tab is hidden; the person resumes with a button
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && streamRef.current) stop("paused");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [stop]);

  // Leaving scan mode always turns the camera off
  useEffect(() => release, [release]);

  // Where the browser says so, know up front whether the camera is allowed or blocked
  const [permission, setPermission] = useState<CameraPermission>("unknown");
  useEffect(() => {
    // The Permissions API is missing in older Safari
    const permissions = navigator.permissions as Permissions | undefined;
    if (cameraSupport() !== "ok" || typeof permissions?.query !== "function") return undefined;
    let cancelled = false;
    let watched: PermissionStatus | null = null;
    const update = () => {
      if (cancelled || !watched) return;
      setPermission(watched.state);
      if (watched.state === "denied") setStatus((s) => (s === "idle" ? "denied" : s));
      if (watched.state !== "denied") setStatus((s) => (s === "denied" ? "idle" : s));
    };
    permissions
      .query({ name: "camera" })
      .then((result) => {
        watched = result;
        update();
        result.addEventListener("change", update);
      })
      .catch(() => undefined); // Firefox and older Safari don't know the "camera" permission
    return () => {
      cancelled = true;
      watched?.removeEventListener("change", update);
    };
  }, []);

  return { videoRef, status, start, stop, switchCamera, cameras, deviceId, engine, permission };
}
