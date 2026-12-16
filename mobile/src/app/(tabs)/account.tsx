import { Card, Button, Screen, Text } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { View } from "react-native";
import { space } from "@/theme";

export default function Account() {
  const { session, signOut } = useAuth();
  return (
    <Screen>
      <Text v="title" accessibilityRole="header">Account</Text>
      <Card>
        <View style={{ gap: space[1] }}>
          <Text tone="secondary">Signed in as</Text>
          <Text v="bodyStrong">{session?.user.email}</Text>
        </View>
      </Card>
      <Button variant="danger" label="Sign out" onPress={signOut} />
    </Screen>
  );
}
