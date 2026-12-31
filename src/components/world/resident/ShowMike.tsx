"use client";

import type React from "react";

import { useRef, useState } from "react";
import { MEDIA_LIMITS } from "@/lib/world/media";

// Show the agent: the resident takes a photo or a short video, or picks one from their phone, and it goes with their
// message to the agent they picked (Joy, Sarah or Mike), who looks at it in the console. Each photo is made smaller here
// on the phone first: it sends fast on a weak signal, and the place it was taken is left out.

export interface MikeFile {
  /** Ours, for the list, before the server has its id. */
  tmp: string;
  id: string | null;
  kind: "photo" | "video";
  /** A small picture to show on this phone only. */
  preview: string;
  state: "getting" | "ready" | "bad";
  problem?: string;
}

/** The photo, smaller and as a plain JPEG, or null when this phone can't open it. */
async function shrink(file: File): Promise<Blob | null> {
  const max = MEDIA_LIMITS.photoSide;
  try {
    const img = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * k);
    const h = Math.round(img.height * k);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.drawImage(img, 0, 0, w, h);
    img.close();
    return await new Promise((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

/** How long a video is, in seconds, or null when the phone can't tell. */
function seconds(url: string): Promise<number | null> {
  return new Promise((res) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (n: number | null) => {
      v.removeAttribute("src");
      res(n);
    };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = url;
  });
}

export function ShowMike({ asResident, files, setFiles, disabled, to }: { asResident: string; files: MikeFile[]; setFiles: React.Dispatch<React.SetStateAction<MikeFile[]>>; disabled: boolean; to: string | null }) {
  const who = to ?? "us";
  // One button: the phone itself offers "take a photo", "take a video" or "pick one", so the page asks nothing twice.
  const pickRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState("");
  const photos = files.filter((f) => f.kind === "photo" && f.state !== "bad").length;
  const videos = files.filter((f) => f.kind === "video" && f.state !== "bad").length;
  const room = photos < MEDIA_LIMITS.photos || videos < MEDIA_LIMITS.videos;

  const change = (tmp: string, part: Partial<MikeFile>) => setFiles((all) => all.map((f) => (f.tmp === tmp ? { ...f, ...part } : f)));

  const send = async (tmp: string, body: Blob) => {
    try {
      const res = await fetch(`/world/resident/media${asResident ? `?as=${encodeURIComponent(asResident)}` : ""}`, { method: "POST", body, headers: { "Content-Type": body.type || "application/octet-stream" } });
      const r = (await res.json().catch(() => null)) as { ok: boolean; id?: string; problem?: string } | null;
      if (r?.ok && r.id) change(tmp, { id: r.id, state: "ready" });
      else change(tmp, { state: "bad", problem: r?.problem ?? "That did not go through. Try again." });
    } catch {
      change(tmp, { state: "bad", problem: "That did not go through. Check your signal and try again." });
    }
  };

  const add = async (list: FileList | null) => {
    if (!list) return;
    let p = photos;
    let v = videos;
    setOver("");
    for (const file of Array.from(list)) {
      const isVideo = file.type.startsWith("video/");
      const tmp = Math.random().toString(36).slice(2);
      if (isVideo ? v >= MEDIA_LIMITS.videos : p >= MEDIA_LIMITS.photos) {
        setOver(isVideo ? "One message takes one video. The other one was left out." : `One message takes ${MEDIA_LIMITS.photos} photos. The rest were left out.`);
        continue;
      }
      if (isVideo) v++;
      else p++;
      const preview = URL.createObjectURL(file);
      setFiles((all) => [...all, { tmp, id: null, kind: isVideo ? "video" : "photo", preview, state: "getting" }]);
      if (isVideo) {
        const s = await seconds(preview);
        if ((s !== null && s > MEDIA_LIMITS.videoSeconds + 0.5) || file.size > MEDIA_LIMITS.videoBytes) {
          change(tmp, { state: "bad", problem: `Too long. Keep a video under ${MEDIA_LIMITS.videoSeconds} seconds.` });
          continue;
        }
        void send(tmp, file);
      } else {
        const small = await shrink(file);
        if (!small) {
          change(tmp, { state: "bad", problem: "This photo does not open here. Try another one." });
          continue;
        }
        void send(tmp, small);
      }
    }
  };

  const remove = (tmp: string) =>
    setFiles((all) => {
      const f = all.find((x) => x.tmp === tmp);
      if (f) URL.revokeObjectURL(f.preview);
      return all.filter((x) => x.tmp !== tmp);
    });

  return (
    <div className="wr-show">
      <button type="button" className="wr-show-btn" onClick={() => pickRef.current?.click()} disabled={disabled || !room}>
        <CameraIcon />
        {photos >= MEDIA_LIMITS.photos && room ? "Add a video" : files.length ? "Add another photo" : "Add a photo or video"}
      </button>
      <input
        ref={pickRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = "";
        }}
      />
      {over && <p className="wr-note" role="status">{over}</p>}
      {!room && !over && <p className="wr-note">That is all the photos and video one message can take.</p>}
      {files.length > 0 && (
        <ul className="wr-files" aria-label={`Going to ${who}`}>
          {files.map((f) => (
            <li key={f.tmp} className={`wr-file is-${f.state}`}>
              {f.kind === "photo" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" />
              ) : (
                <video src={f.preview} muted playsInline preload="metadata" aria-hidden />
              )}
              <span className="wr-file-state" role={f.state === "bad" ? "alert" : "status"}>
                {f.state === "getting" ? "Getting it ready..." : f.state === "ready" ? (f.kind === "photo" ? "Photo ready" : "Video ready") : f.problem}
              </span>
              <button type="button" className="wr-file-x" onClick={() => remove(f.tmp)} aria-label={f.kind === "photo" ? "Take this photo out" : "Take this video out"}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const svg = { viewBox: "0 0 24 24", width: 22, height: 22, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

function CameraIcon(): React.ReactElement {
  return (
    <svg {...svg}>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
