import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui";
import { flagUrl, logoUrl } from "@/lib/format";
import { radius, useTheme } from "@/theme";

/** 36pt tile with the site's flag artwork. Width and height fixed, so nothing jumps while it loads. */
export function Flag({ country, size = 36 }: { country: string; size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: radius.control, overflow: "hidden", backgroundColor: c.subtle }}>
      <Image source={{ uri: flagUrl(country) }} style={{ width: size, height: size }} contentFit="cover" accessibilityIgnoresInvertColors />
    </View>
  );
}

/** App logo from the site; falls back to the app's initial on a neutral tile. */
export function AppLogo({ slug, name, size = 36 }: { slug: string; name: string; size?: number }) {
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ width: size, height: size, borderRadius: radius.control, backgroundColor: c.subtle, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {failed ? (
        <Text v="bodyStrong" tone="secondary">{name.slice(0, 1).toUpperCase()}</Text>
      ) : (
        <Image source={{ uri: logoUrl(slug) }} style={{ width: size * 0.6, height: size * 0.6 }} contentFit="contain" onError={() => setFailed(true)} />
      )}
    </View>
  );
}
