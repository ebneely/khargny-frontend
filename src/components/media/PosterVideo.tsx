"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Play, X } from "lucide-react";
import { lockPageScroll } from "@/lib/page-scroll-lock";
import type { VideoRef } from "@/lib/video";
import styles from "./PosterVideo.module.css";

// Poster only until tapped: the file is never requested before that (preload="none"), then it plays in a lightbox.
export function PosterVideo({
  video,
  label,
  closeLabel,
  className = "",
  small = false,
  style,
}: {
  video: VideoRef;
  label: string;
  closeLabel: string;
  className?: string;
  small?: boolean;
  style?: React.CSSProperties;
}) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const close = React.useCallback(() => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`${styles.tile} ${className}`}
        style={style}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={video.posterUrl} alt="" loading="lazy" decoding="async" />
        <span className={`${styles.badge} ${small ? styles.badgeSmall : ""}`} aria-hidden="true">
          <Play size={small ? 12 : 22} fill="currentColor" />
        </span>
      </button>
      {open && <Lightbox video={video} label={label} closeLabel={closeLabel} onClose={close} />}
    </>
  );
}

function Lightbox({
  video,
  label,
  closeLabel,
  onClose,
}: {
  video: VideoRef;
  label: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const closeButton = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const release = lockPageScroll();
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      release();
    };
  }, [onClose]);
  return createPortal(
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <button ref={closeButton} type="button" className={styles.close} aria-label={closeLabel} onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        className={styles.player}
        src={video.url}
        poster={video.posterUrl}
        controls
        autoPlay
        playsInline
        preload="none"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      />
    </div>,
    document.body,
  );
}
