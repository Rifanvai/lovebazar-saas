"use client";

/**
 * Love Bazar Seller Dashboard — shared media uploader.
 *
 * ONE upload behaviour for every image/video field in the dashboard:
 * file picker, type + size check, upload to the Supabase Storage bucket
 * "product-images" (public read, authenticated write — see migration 0008),
 * then the public URL is handed back to the caller. The URL-paste field in
 * every place stays as-is; this button sits next to it as an alternative,
 * so a seller on a phone can pick a file instead of hosting it elsewhere.
 *
 * Images: JPG / PNG / WebP, under 5 MB (same rule as the product form).
 * Videos: MP4 / WebM, under 50 MB. Videos live under a `videos/` folder
 * in the same bucket — the bucket's policies put no MIME restriction on
 * uploads, so no new bucket or migration is needed for video.
 */
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { getDashboardSupabase } from "./data";

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

export type MediaKind = "image" | "video";

const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"];
const VIDEO_EXTS = ["mp4", "webm"];

function fileExt(name: string): string {
  const m = /\.([^.]+)$/.exec(name.trim().toLowerCase());
  return m ? m[1] : "";
}

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_EXTS.includes(fileExt(file.name));
}

function isVideoFile(file: File): boolean {
  return (
    file.type === "video/mp4" ||
    file.type === "video/webm" ||
    VIDEO_EXTS.includes(fileExt(file.name))
  );
}

/**
 * Validate + upload one file. Returns the public storage URL.
 * Throws an Error with a plain-words message on any failure.
 */
export async function uploadMediaFile(
  vendorId: string,
  file: File,
  kind: MediaKind,
  folder = "",
): Promise<string> {
  if (kind === "image" && !isImageFile(file)) {
    throw new Error("Please choose an image file (JPG, PNG or WebP).");
  }
  if (kind === "video" && !isVideoFile(file)) {
    throw new Error("Please choose a video file (MP4 or WebM).");
  }
  const maxBytes = kind === "image" ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES;
  const maxLabel = kind === "image" ? "5 MB" : "50 MB";
  if (file.size > maxBytes) {
    throw new Error(
      `${kind === "image" ? "Image" : "Video"} must be under ${maxLabel}.`,
    );
  }
  const supabase = getDashboardSupabase();
  const sanitized = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "-") || "file";
  const subfolder = kind === "video" ? "videos" : folder;
  const path = subfolder
    ? `${vendorId}/${subfolder}/${Date.now()}-${sanitized}`
    : `${vendorId}/${Date.now()}-${sanitized}`;
  const { error } = await supabase.storage.from("product-images").upload(path, file);
  if (error) throw error;
  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

/**
 * A file-upload button that drops into any dashboard form.
 * Shows "Uploading…" while busy and a plain-words error below on failure.
 * `compact` renders a small icon-only button (for list rows).
 */
export function MediaUploadButton({
  vendorId,
  kind,
  folder,
  onUploaded,
  label,
  compact,
  className,
}: {
  vendorId: string | null | undefined;
  kind: MediaKind;
  folder?: string;
  onUploaded: (url: string) => void;
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultLabel = kind === "image" ? "Upload image" : "Upload video";
  const accept =
    kind === "image" ? "image/*" : "video/mp4,video/webm,.mp4,.webm";

  async function handleFile(file: File) {
    setError(null);
    if (!vendorId) {
      setError("Store not loaded yet — please try again in a moment.");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadMediaFile(vendorId, file, kind, folder);
      onUploaded(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Upload failed. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  if (compact) {
    return (
      <span className="shrink-0">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          title={uploading ? "Uploading…" : label ?? defaultLabel}
          aria-label={label ?? defaultLabel}
          className="rounded-full bg-gray-100 p-2 text-gray-700 transition hover:bg-gray-200 disabled:opacity-60"
        >
          <Upload size={14} />
        </button>
        {error && (
          <span className="mt-1 block text-[11px] font-bold text-red-600">{error}</span>
        )}
      </span>
    );
  }

  return (
    <span className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200 disabled:opacity-60"
      >
        {uploading ? "Uploading…" : label ?? defaultLabel}
      </button>
      {error && (
        <span className="mt-1 block text-[12px] font-bold text-red-600">{error}</span>
      )}
    </span>
  );
}
