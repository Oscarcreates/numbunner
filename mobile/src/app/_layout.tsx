import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { AtkinsonHyperlegibleNext_700Bold } from "@expo-google-fonts/atkinson-hyperlegible-next/700Bold";
import { MartianMono_400Regular } from "@expo-google-fonts/martian-mono/400Regular";
import { MartianMono_600SemiBold } from "@expo-google-fonts/martian-mono/600SemiBold";
import { useFonts } from "expo-font";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth";
import { clearLastResponse, registerPush, urlOf, useLastNotificationResponse, watchPushToken } from "@/lib/push";
import { ThemeProvider, useTheme } from "@/theme";

SplashScreen.preventAutoHideAsync();

/** Signed in: keep this phone registered for notifications, and open the screen a tapped notification points to. */
function PushBridge() {
  useEffect(() => {
    registerPush().catch(() => {}); // never prompts here; the prompt comes from a button
    return watchPushToken();
  }, []);
  const response = useLastNotificationResponse();
  const opened = useRef<string | null>(null);
  useEffect(() => {
    const url = urlOf(response);
    const id = response?.notification.request.identifier ?? null;
    if (!url || !id || opened.current === id) return;
    opened.current = id;
    router.push(url as never);
    clearLastResponse().catch(() => {});
  }, [response]);
  return null;
}

function Routes() {
  const { session, ready } = useAuth();
  const { c, dark } = useTheme();
  const [fontsLoaded, fontError] = useFonts({
    AtkinsonHyperlegibleNext_400Regular,
    AtkinsonHyperlegibleNext_700Bold,
    MartianMono_400Regular,
    MartianMono_600SemiBold,
  });
  const done = ready && (fontsLoaded || !!fontError);
  useEffect(() => {
    if (done) SplashScreen.hideAsync();
  }, [done]);
  if (!done) return null;
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      {session ? <PushBridge /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.canvas } }}>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="otp" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <Routes />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
