import type { MediaView } from "@/lib/world/media";

// The photos and videos a resident sent Mike, small, each opening full size. A video plays right here.

export function Files({ files, as }: { files: MediaView[]; as?: string | null }) {
  if (!files.length) return null;
  const href = (url: string) => (as ? `${url}${url.includes("?") ? "&" : "?"}as=${encodeURIComponent(as)}` : url);
  return (
    <ul className="wq-files" aria-label="Photos and videos for Mike">
      {files.map((f, i) => (
        <li key={f.id}>
          {f.kind === "photo" ? (
            <a href={href(f.url)} target="_blank" rel="noopener" aria-label={`Open photo ${i + 1} full size`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={href(f.url)} alt={`Photo ${i + 1} the resident sent`} loading="lazy" />
            </a>
          ) : (
            <video src={href(f.url)} controls playsInline preload="metadata" aria-label="Video the resident sent" />
          )}
        </li>
      ))}
    </ul>
  );
}
