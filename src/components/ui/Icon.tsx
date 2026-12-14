import styles from "./ui.module.css";

/**
 * Icons exported from the Figma file (public/icons). Each entry keeps the
 * asset's own width/height; `box` is the frame size it sits in on the design.
 */
const ICONS = {
  search: { w: 15.3333, h: 15.3333, box: 20 },
  check: { w: 12.6667, h: 9.33333, box: 16 },
  "checkbox-check": { w: 11.3333, h: 8.41667, box: 14 },
  alert: { w: 14, h: 14, box: 16 },
  copy: { w: 12.6667, h: 14, box: 16 },
  lock: { w: 12.6667, h: 14, box: 16 },
  phone: { w: 21.8887, h: 21.9282, box: 24 },
  "in-arrow": { w: 9.5, h: 9.5, box: 18 },
  "out-arrow": { w: 9.5, h: 9.5, box: 18 },
  play: { w: 12.8333, h: 15.3333, box: 20 },
  spin: { w: 12.5, h: 12.5, box: 28 },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  scale = 1,
  className,
}: {
  name: IconName;
  /** Multiplies the design size, e.g. 1.25 for the 20px copy icon. */
  scale?: number;
  className?: string;
}) {
  const i = ICONS[name];
  const box = i.box * scale;
  return (
    <span
      className={`${styles.icon} ${className ?? ""}`}
      style={{ width: box, height: box }}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVGs, no optimisation needed */}
      <img src={`/icons/${name}.svg`} width={i.w * scale} height={i.h * scale} alt="" />
    </span>
  );
}
