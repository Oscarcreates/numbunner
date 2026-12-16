import { Tabs } from "expo-router";
import { fonts, useTheme } from "@/theme";

/** Browser preview only. The phone uses the native tab bar (app-tabs.tsx). */
export default function AppTabs() {
  const { c } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.brand,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, height: 60 },
        tabBarLabelStyle: { fontFamily: fonts.regular, fontSize: 13 },
        tabBarIconStyle: { display: "none" },
        sceneStyle: { backgroundColor: c.canvas },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="codes" options={{ title: "Quick OTP" }} />
      <Tabs.Screen name="numbers" options={{ title: "Numbers" }} />
      <Tabs.Screen name="wallet" options={{ title: "Wallet" }} />
      <Tabs.Screen name="account" options={{ title: "Account" }} />
    </Tabs>
  );
}
