"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui";
import s from "./calls.module.css";

// Decorative waveform heights (px). The bars only show progress; the audio element is the source of truth.
const BARS = [14, 22, 30, 18, 26, 34, 20, 28, 16, 32, 24, 18, 30, 22, 26, 14, 28, 34, 20, 24, 16, 30, 22, 18, 26, 32, 20, 14, 28, 24, 18, 30, 22, 16];

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function VoicemailPlayer({ src, durationS }: { src: string; durationS: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationS);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const onTime = () => setTime(a.currentTime);
    const onMeta = () => Number.isFinite(a.duration) && setDuration(Math.round(a.duration));
    const onEnd = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("ended", onEnd);
    };
  }, []);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else {
      a.pause();
      setPlaying(false);
    }
  };
  const progress = duration ? time / duration : 0;

  return (
    <div className={s.player}>
      <audio ref={ref} src={src} preload="metadata" />
      <button type="button" className={s.play} onClick={toggle} aria-label={playing ? "Pause voicemail" : "Play voicemail"}>
        {playing ? <span className={s.pause} aria-hidden="true" /> : <Icon name="play" />}
      </button>
      <div className={s.wave} aria-hidden="true">
        {BARS.map((h, i) => (
          <span key={i} style={{ height: h }} data-played={i / BARS.length < progress} />
        ))}
      </div>
      <span className="t-mono" aria-label={`${mmss(time)} of ${mmss(duration)}`}>
        {mmss(time)} / {mmss(duration)}
      </span>
    </div>
  );
}
