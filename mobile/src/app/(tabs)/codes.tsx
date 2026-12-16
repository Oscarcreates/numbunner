import { Card, Screen, Text } from "@/components/ui";

// Built in the next step of mobile/PLAN.md.
export default function Placeholder() {
  return (
    <Screen>
      <Text v="title" accessibilityRole="header">Quick OTP</Text>
      <Card>
        <Text tone="secondary">This part of the app is being built.</Text>
      </Card>
    </Screen>
  );
}
