import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui";
import { radius, space, useTheme } from "@/theme";

/** 44pt row; the box itself is 24pt with a check mark drawn in type, not an emoji. */
export function Checkbox({ checked, onChange, children, error }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; error?: string | null }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space[1] }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => onChange(!checked)}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space[3] }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: radius.control / 2,
            borderWidth: checked ? 0 : 1.5,
            borderColor: error ? c.danger : c.control,
            backgroundColor: checked ? c.brand : c.surface,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {checked ? <View style={{ width: 12, height: 7, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: c.onBrand, transform: [{ rotate: "-45deg" }, { translateY: -1 }] }} /> : null}
        </View>
        <View style={{ flex: 1 }}>{children}</View>
      </Pressable>
      {error ? <Text v="small" tone="danger">{error}</Text> : null}
    </View>
  );
}
