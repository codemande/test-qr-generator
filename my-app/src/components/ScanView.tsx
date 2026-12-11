import { useCallback, useEffect, useId, useRef, useState } from "react";
import ScanResult from "./ScanResult";
import useCameraScanner, { type CameraStatus } from "../hooks/useCameraScanner";
import { decodeImageFile, ImageDecodeError } from "../lib/qrDecoder";
import { KIND_LABELS, parseScan } from "../lib/scanParse";
import type { QrPayload } from "../lib/models";
import type { ScanOutcome } from "./ScanResult";

interface CameraStateText {
  title: string;
  text: string;
  /** Label of the button that starts the camera, when one makes sense */
  action?: string;
  /** Show the camera-off icon */
  problem?: boolean;
}

type FocusTarget = "result" | "upload" | "start" | "stop";
import { AlertIcon, CameraIcon, CameraOffIcon, ScanIcon, SwitchCameraIcon, UploadIcon } from "./icons";

// What the viewfinder says in each camera state
const CAMERA_STATES: Readonly<Record<Exclude<CameraStatus, "live">, CameraStateText>> = {
  idle: {
    title: "Scan with your camera",
    text: "Your browser will ask to use the camera. The video stays on this device: nothing is recorded or uploaded.",
    action: "Start camera",
  },
  starting: {
    title: "Starting the camera…",
    text: "If your browser asks for permission, choose Allow.",
  },
  paused: {
    title: "Camera paused",
    text: "The camera turns off while you're in another tab or app.",
    action: "Resume camera",
  },
  denied: {
    title: "Camera access is blocked",
    text: "Allow the camera for this site from the icon in your browser's address bar or its site settings, then try again. You can still upload an image.",
    action: "Try again",
    problem: true,
  },
  nocamera: {
    title: "No camera found",
    text: "Connect a camera and try again, or upload a screenshot or photo of the code instead.",
    action: "Try again",
    problem: true,
  },
  inuse: {
    title: "The camera is in use",
    text: "Another app or browser tab is using the camera. Close it, then try again.",
    action: "Try again",
    problem: true,
  },
  insecure: {
    title: "The camera needs a secure page",
    text: "Browsers only allow the camera on https:// pages. Upload a screenshot or photo of the code instead.",
    problem: true,
  },
  unsupported: {
    title: "This browser can't use the camera here",
    text: "Upload a screenshot or photo of the code instead.",
    problem: true,
  },
  error: {
    title: "The camera couldn't start",
    text: "Try again, or upload a screenshot or photo of the code instead.",
    action: "Try again",
    problem: true,
  },
};

// Scan mode: read a QR code with the camera or from an image. Nothing leaves the browser.
export default function ScanView({ onLoad }: { onLoad: (payload: QrPayload) => void }) {
  const id = useId();
  const [result, setResult] = useState<ScanOutcome | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);

  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const cameraHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const startRef = useRef<HTMLButtonElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const autoStarted = useRef(false);

  const showResult = useCallback((text: string, from: ScanOutcome["from"], source: string) => {
    const parsed = parseScan(text);
    setResult({ parsed, from, source });
    setImageError("");
    setAnnouncement(`QR code found: ${KIND_LABELS[parsed.kind]}.`);
    setFocusTarget("result");
  }, []);

  const camera = useCameraScanner({
    onResult: (text) => {
      showResult(text, "camera", "Read with your camera");
    },
  });
  const { status, start } = camera;
  const state = status === "live" ? CAMERA_STATES.error : CAMERA_STATES[status];
  const live = status === "live";

  // Start straight away when the camera is already allowed for this site
  useEffect(() => {
    if (camera.permission === "granted" && status === "idle" && !result && !autoStarted.current) {
      autoStarted.current = true;
      void start();
    }
  }, [camera.permission, status, result, start]);

  // Announce camera changes for screen readers
  useEffect(() => {
    if (status === "live") setAnnouncement("Camera on. Point it at a QR code; it's read automatically.");
    else if (status !== "idle") setAnnouncement(CAMERA_STATES[status].title);
  }, [status]);

  // Keep focus on something that exists after the controls change
  useEffect(() => {
    if (!focusTarget) return;
    let el: HTMLElement | null;
    if (focusTarget === "stop") {
      if (status === "starting") return; // wait for the camera, or for its error
      el = live ? stopRef.current : (startRef.current ?? cameraHeadingRef.current);
    } else {
      el = { result: resultHeadingRef, upload: fileRef, start: startRef }[focusTarget].current;
    }
    el?.focus();
    setFocusTarget(null);
  }, [focusTarget, live, status, result]);

  const startCamera = () => {
    setResult(null);
    setFocusTarget("stop");
    void start();
  };

  const stopCamera = () => {
    camera.stop();
    setAnnouncement("Camera off.");
    setFocusTarget("start");
  };

  const readImage = async (file: File | undefined, how: "dropped" | "chosen" | "pasted") => {
    if (!file) return;
    if (live || status === "starting") camera.stop();
    setImageBusy(true);
    setImageError("");
    setAnnouncement("Reading the image…");
    try {
      const text = await decodeImageFile(file);
      if (text === null) {
        const message =
          "No QR code found in this image. Make sure the whole code is visible, sharp and not too small, then try again.";
        setImageError(message);
        setAnnouncement(message);
      } else {
        showResult(text, "image", file.name ? `Read from ${file.name}` : `Read from a ${how} image`);
      }
    } catch (err) {
      const known = err instanceof ImageDecodeError;
      const message = known ? err.message : "This image couldn't be read. Try another one.";
      if (!known) console.error(err);
      setImageError(message);
      setAnnouncement(message);
    } finally {
      setImageBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // Paste a screenshot anywhere on the page (Ctrl+V / Cmd+V)
  const readImageRef = useRef(readImage);
  useEffect(() => {
    readImageRef.current = readImage;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, [contenteditable='true']")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      void readImageRef.current(file, "pasted");
    };
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  const reset = () => {
    const from = result?.from;
    setResult(null);
    setAnnouncement("");
    if (from === "camera") {
      startCamera();
    } else {
      setFocusTarget("upload");
    }
  };

  return (
    <div className="scan-layout">
      <div className="scan-inputs">
        <section className="card" aria-labelledby={`${id}-camera`}>
          <div className="card-head">
            <h2 id={`${id}-camera`} ref={cameraHeadingRef} tabIndex={-1} className="card-title">
              <span className="step step-icon" aria-hidden="true">
                <CameraIcon />
              </span>
              Camera
            </h2>
            {live && camera.cameras.length > 1 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={camera.switchCamera}>
                <SwitchCameraIcon /> Switch camera
              </button>
            )}
          </div>

          <div className={`viewfinder${live ? " is-live" : ""}`}>
            {/* Always mounted so the stream has somewhere to go when it starts */}
            <video ref={camera.videoRef} className="viewfinder-video" muted playsInline aria-hidden={!live} tabIndex={-1} />
            {live ? (
              <span className="viewfinder-frame" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
            ) : (
              <div className={`viewfinder-placeholder${state.problem ? " is-problem" : ""}`}>
                <span className="viewfinder-icon" aria-hidden="true">
                  {state.problem ? <CameraOffIcon /> : <CameraIcon />}
                </span>
                <p className="viewfinder-title">{state.title}</p>
                <p className="viewfinder-text">{state.text}</p>
                {state.action && (
                  <button ref={startRef} type="button" className="btn btn-primary" onClick={startCamera}>
                    <CameraIcon /> {state.action}
                  </button>
                )}
              </div>
            )}
          </div>

          {live && (
            <div className="scan-live-bar">
              <p className="field-hint">Hold the code inside the frame. It&apos;s read automatically.</p>
              <button ref={stopRef} type="button" className="btn btn-secondary btn-sm" onClick={stopCamera}>
                Stop camera
              </button>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby={`${id}-upload`}>
          <div className="card-head">
            <h2 id={`${id}-upload`} className="card-title">
              <span className="step step-icon" aria-hidden="true">
                <UploadIcon />
              </span>
              Image
            </h2>
          </div>
          <div className="field">
            <label
              htmlFor={`${id}-file`}
              className={`dropzone${dragging ? " is-dragging" : ""}`}
              aria-busy={imageBusy}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => {
                setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void readImage(e.dataTransfer.files[0], "dropped");
              }}
            >
              <span className="dropzone-icon">
                <UploadIcon />
              </span>
              <span className="dropzone-text">
                <strong>{imageBusy ? "Reading the image…" : "Upload a screenshot or photo"}</strong>
                <span id={`${id}-file-hint`}>Drag and drop, paste, or click to choose. Read on your device.</span>
              </span>
            </label>
            <input
              ref={fileRef}
              id={`${id}-file`}
              type="file"
              accept="image/*"
              className="visually-hidden"
              aria-describedby={`${id}-file-hint${imageError ? ` ${id}-file-error` : ""}`}
              onChange={(e) => void readImage(e.target.files?.[0], "chosen")}
            />
            {imageError && (
              <p id={`${id}-file-error`} className="field-hint is-error">
                <AlertIcon /> {imageError}
              </p>
            )}
          </div>
        </section>
      </div>

      <section className="card scan-result-card" aria-labelledby={`${id}-result`}>
        <div className="card-head">
          <h2 id={`${id}-result`} className="card-title">
            Result
          </h2>
          {result && <span className="badge is-live">Found</span>}
        </div>
        {result ? (
          <ScanResult
            key={result.parsed.raw + result.source}
            result={result}
            headingRef={resultHeadingRef}
            onLoad={onLoad}
            onReset={reset}
            onAnnounce={setAnnouncement}
          />
        ) : (
          <div className="scan-empty">
            <span className="scan-empty-icon" aria-hidden="true">
              <ScanIcon />
            </span>
            <p>Point your camera at a QR code, or upload an image of one.</p>
            <p className="field-hint">
              Links are shown in full before you open them, and nothing opens or connects on its own.
            </p>
          </div>
        )}
      </section>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
