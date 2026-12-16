import { useState, type ComponentRef, type ReactNode, type Ref } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
  type TextProps,
  type ViewProps,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { radius, space, TAP, type as t, useTheme } from "@/theme";

type Variant = keyof typeof t;
type Tone = "default" | "secondary" | "muted" | "brand" | "success" | "warning" | "danger" | "onBrand";

export function Text({ v = "body", tone = "default", style, ...rest }: TextProps & { v?: Variant; tone?: Tone }) {
  const { c } = useTheme();
  const color = {
    default: c.text,
    secondary: c.textSecondary,
    muted: c.textMuted,
    brand: c.brand,
    success: c.success,
    warning: c.warning,
    danger: c.danger,
    onBrand: c.onBrand,
  }[tone];
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[t[v], { color }, style]} />;
}

/** Page frame: safe area, canvas colour, scrolls, 16pt gutters. */
export function Screen({ children, scroll = true, edges = ["top"] }: { children: ReactNode; scroll?: boolean; edges?: ("top" | "bottom")[] }) {
  const { c } = useTheme();
  const body = <View style={{ paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[7], gap: space[6] }}>{children}</View>;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.canvas }}>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

/** A titled group. Space and type separate sections; no rules between them. */
export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space[3] }}>
      {title || action ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
          {title ? <Text v="heading" accessibilityRole="header">{title}</Text> : <View />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Card({ style, padded = true, ...rest }: ViewProps & { padded?: boolean }) {
  const { c } = useTheme();
  return <View {...rest} style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: padded ? space[4] : 0, gap: space[3] }, style]} />;
}

type ButtonProps = Omit<PressableProps, "children"> & {
  label: string;
  /** Shown while loading, e.g. “Buying…”. Keeps the button's width. */
  busyLabel?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  busy?: boolean;
  icon?: ReactNode;
};

/** Buttons name their result. Primary is the one brand-coloured action on a screen. */
export function Button({ label, busyLabel, variant = "secondary", busy, disabled, icon, style, ...rest }: ButtonProps) {
  const { c } = useTheme();
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      hitSlop={4}
      {...rest}
      style={(state) => {
        const pressed = state.pressed;
        const bg =
          variant === "primary" ? (pressed ? c.brandPressed : c.brand) : variant === "ghost" ? (pressed ? c.subtle : "transparent") : pressed ? c.subtle : c.surface;
        return [
          {
            minHeight: 48,
            minWidth: TAP,
            paddingHorizontal: space[4],
            borderRadius: radius.control,
            backgroundColor: bg,
            borderWidth: variant === "secondary" || variant === "danger" ? 1 : 0,
            borderColor: variant === "danger" ? c.danger : c.line,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
            gap: space[2],
            opacity: off && !busy ? 0.5 : 1,
          },
          typeof style === "function" ? style(state) : style,
        ];
      }}
    >
      {busy ? <ActivityIndicator size="small" color={variant === "primary" ? c.onBrand : c.text} /> : icon}
      <Text v="bodyStrong" tone={variant === "primary" ? "onBrand" : variant === "danger" ? "danger" : "default"} numberOfLines={1}>
        {busy && busyLabel ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

export type InputRef = ComponentRef<typeof TextInput>;
type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null; ref?: Ref<InputRef> };

/** Label above and always visible; placeholder shows format only; error sits under the field. */
export function Field({ label, hint, error, style, onFocus, onBlur, ref, ...rest }: FieldProps) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: space[1] }}>
      <Text v="smallStrong">{label}</Text>
      {hint ? <Text v="caption" tone="muted">{hint}</Text> : null}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={c.textMuted}
        maxFontSizeMultiplier={1.6}
        {...rest}
        onFocus={(e) => {
          setFocus(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          onBlur?.(e);
        }}
        style={[
          t.body,
          {
            minHeight: 48,
            paddingHorizontal: space[3],
            borderRadius: radius.control,
            borderWidth: focus ? 2 : 1,
            borderColor: error ? c.danger : focus ? c.brand : c.control,
            backgroundColor: c.surface,
            color: c.text,
          },
          style,
        ]}
      />
      {error ? (
        <Text v="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Status message. Tone carries meaning together with the words, never alone. */
export function Notice({ tone = "info", title, children }: { tone?: "info" | "success" | "warning" | "danger"; title?: string; children?: ReactNode }) {
  const { c } = useTheme();
  const bg = { info: c.subtle, success: c.successSoft, warning: c.warningSoft, danger: c.dangerSoft }[tone];
  const fg = tone === "info" ? "default" : tone;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: radius.control, padding: space[3], gap: space[1] }}>
      {title ? <Text v="smallStrong" tone={fg}>{title}</Text> : null}
      {typeof children === "string" ? <Text v="small" tone={fg}>{children}</Text> : children}
    </View>
  );
}

/** One fact per badge, status only. */
export function Badge({ tone = "neutral", label }: { tone?: "neutral" | "success" | "warning" | "danger" | "brand"; label: string }) {
  const { c } = useTheme();
  const bg = { neutral: c.subtle, success: c.successSoft, warning: c.warningSoft, danger: c.dangerSoft, brand: c.brandSoft }[tone];
  const fg = tone === "neutral" ? "secondary" : tone;
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: space[2], paddingVertical: 2 }}>
      <Text v="caption" tone={fg}>{label}</Text>
    </View>
  );
}

/** A tappable list row inside a card: leading tile, title, detail, trailing value. 56pt tall. */
export function Row({ leading, title, detail, trailing, onPress, accessibilityLabel }: { leading?: ReactNode; title: string; detail?: string; trailing?: ReactNode; onPress?: () => void; accessibilityLabel?: string }) {
  const { c } = useTheme();
  const inner = (pressed: boolean) => (
    <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[2], backgroundColor: pressed ? c.subtle : "transparent" }}>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="bodyStrong" numberOfLines={1}>{title}</Text>
        {detail ? <Text v="small" tone="muted" numberOfLines={1}>{detail}</Text> : null}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return inner(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress}>
      {({ pressed }) => inner(pressed)}
    </Pressable>
  );
}

/** The brand highlight, same idea as the site: one phrase inside a heading set in mono, in brand colour. Once per screen at most. */
export function Highlight({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <RNText style={{ fontFamily: t.number.fontFamily, color: c.brand }}>{children}</RNText>;
}

/** The wordmark, swapped for the light version on dark backgrounds. */
export function Logo({ height = 24 }: { height?: number }) {
  const { dark } = useTheme();
  return (
    <Image
      accessibilityRole="image"
      accessibilityLabel="Numbunner"
      source={dark ? require("@/assets/brand/logo-inverse.png") : require("@/assets/brand/logo.png")}
      style={{ height, width: (height * 1237) / 155, alignSelf: "flex-start" }}
      contentFit="contain"
    />
  );
}
