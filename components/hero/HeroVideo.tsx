"use client";

import { useEffect, useRef } from "react";
import {motion}  from "framer-motion";
// H.264 MP4 with no audio track and its index at the start, so every browser plays it and it
// starts before the whole file has downloaded. It fades in once playing, over the dark hero.
const HERO_VIDEO_SRC = "/images/hero.mp4";
const EASE = [0.22, 1, 0.36, 1] as const;

export default function HeroVideo({ reduceMotion }: { reduceMotion: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (reduceMotion) {
      video.pause();
    } else {
      video.muted = true;
      video.play().catch(() => {});
    }
  }, [reduceMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* Video, fading in once it can play so it never flashes black */}
      <motion.video
        ref={videoRef}
        autoPlay={!reduceMotion}
        muted
        loop
        playsInline
        webkit-playsinline="true"
        preload="metadata"
        initial={{ opacity: 0, scale: 1.08 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.8, ease: EASE }}
        className="absolute inset-0 h-full w-full object-cover"
      >
        <source src={HERO_VIDEO_SRC} type="video/mp4" />
      </motion.video>
      {/*
        A dark layer over the video keeps the white text readable on any frame, however bright.
        A real layer, not opacity on the video: some browsers draw playing video in a hardware
        layer that ignores a parent's opacity. Darker at the top (menu) and bottom (stats card).
      */}
      <div className="absolute inset-0 bg-linear-to-b from-ink/85 via-ink/65 to-ink/90" />
    </div>
  );
}