import { Stack } from "expo-router";
import { fonts, useTheme } from "@/theme";

/** Quick OTP steps after the app list: country, then the order. Native headers give the back button. */
export default function OtpLayout() {
  const { c } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.canvas },
        headerShadowVisible: false,
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: fonts.bold, color: c.text },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: c.canvas },
      }}
    >
      <Stack.Screen name="[service]" options={{ title: "Choose a country" }} />
      <Stack.Screen name="order/[id]" options={{ title: "Quick OTP" }} />
    </Stack>
  );
}
