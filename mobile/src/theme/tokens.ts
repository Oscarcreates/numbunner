/**
 * Numbunner design tokens. Light mirrors the website (src/app/globals.css); dark is designed,
 * not inverted: raised surfaces are lighter than the canvas. Every text pair passes WCAG AA
 * (lowest: control outline on dark surface, 4.89:1). Re-check with a calculator after any change.
 */
export const palettes = {
  light: {
    canvas: "#f4f6f9",
    surface: "#ffffff",
    subtle: "#eaeef3",
    line: "#dce2ea",
    control: "#7b8898",
    text: "#0f172a",
    textSecondary: "#3d4a5c",
    textMuted: "#546273",
    brand: "#1d4ed8",
    brandPressed: "#1e40af",
    onBrand: "#ffffff",
    brandSoft: "#e8eefc",
    success: "#166534",
    successSoft: "#dcfce7",
    warning: "#8a4b08",
    warningSoft: "#fef3c7",
    danger: "#b42318",
    dangerSoft: "#fee4e2",
    scrim: "rgba(15, 23, 42, 0.4)",
  },
  dark: {
    canvas: "#0b111c",
    surface: "#141c2b",
    subtle: "#1d2738",
    line: "#2b3649",
    control: "#7d8aa0",
    text: "#e9eef6",
    textSecondary: "#b9c3d2",
    textMuted: "#93a0b4",
    brand: "#7aa2ff",
    brandPressed: "#9ab9ff",
    onBrand: "#0b111c",
    brandSoft: "#1c2a4a",
    success: "#6fd99a",
    successSoft: "#143222",
    warning: "#f2c46b",
    warningSoft: "#3a2d12",
    danger: "#ff8d84",
    dangerSoft: "#3d1a1a",
    scrim: "rgba(0, 0, 0, 0.55)",
  },
} as const;

export type Palette = { [K in keyof (typeof palettes)["light"]]: string };

/** 4, 8, 12, 16, 24, 32, 48, 64. Space inside a group is smaller than space between groups. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 } as const;

/** Three radii plus a pill. Nested corners: inner = outer − padding. */
export const radius = { control: 8, card: 12, panel: 20, pill: 999 } as const;

/** Atkinson Hyperlegible Next: made for people who misread letters, which is the job when you copy codes. Martian Mono: tabular digits for numbers, codes and money. */
export const fonts = {
  regular: "AtkinsonHyperlegibleNext_400Regular",
  bold: "AtkinsonHyperlegibleNext_700Bold",
  mono: "MartianMono_400Regular",
  monoBold: "MartianMono_600SemiBold",
} as const;

/** One scale. Body 17; line height tightens as size grows. Two weights per screen. */
export const type = {
  display: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 38, letterSpacing: -0.6 },
  title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 30, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 25 },
  body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 25 },
  bodyStrong: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 25 },
  small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  smallStrong: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  code: { fontFamily: fonts.monoBold, fontSize: 32, lineHeight: 40, letterSpacing: 2 },
  number: { fontFamily: fonts.mono, fontSize: 17, lineHeight: 25 },
  money: { fontFamily: fonts.mono, fontSize: 30, lineHeight: 38, letterSpacing: -0.5 },
} as const;

/** 150–300ms, eased, opacity and transform only. Removed when the OS asks for reduced motion. */
export const motion = { fast: 150, reveal: 250 } as const;

/** Smallest tap target. */
export const TAP = 44;
