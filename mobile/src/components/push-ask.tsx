import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { Button, Card, Text } from "@/components/ui";
import { pushState, registerPush, type PushState } from "@/lib/push";

/**
 * Asks for notifications at the moment they're obviously useful (waiting for a code), never at launch.
 * Hidden when they're already on, or on the web preview.
 */
export function PushAsk() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setState, () => setState("unavailable"));
  }, []);

  if (state === "ask") {
    return (
      <Card>
        <Text v="bodyStrong">Get the code even with the app closed</Text>
        <Text v="small" tone="secondary">We’ll send a notification the moment it arrives, and when we refund you.</Text>
        <Button
          label="Turn on notifications"
          busy={busy}
          busyLabel="Turning on…"
          onPress={async () => {
            setBusy(true);
            setState(await registerPush({ ask: true }));
            setBusy(false);
          }}
        />
      </Card>
    );
  }
  if (state === "off") {
    return (
      <Card>
        <Text v="small" tone="secondary">Notifications are off for Numbunner, so the code only shows here. Turn them on in Settings to get codes with the app closed.</Text>
        <Button label="Open Settings" onPress={() => Linking.openSettings()} />
      </Card>
    );
  }
  return null;
}
