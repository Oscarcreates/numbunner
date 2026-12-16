import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "@/theme";

/** Native tab bar: SF Symbols on iPhone, Material icons on Android. Five places, named for where they lead. */
export default function AppTabs() {
  const { c } = useTheme();
  return (
    <NativeTabs backgroundColor={c.surface} iconColor={{ default: c.textMuted, selected: c.brand }} labelStyle={{ default: { color: c.textMuted }, selected: { color: c.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="codes">
        <NativeTabs.Trigger.Label>Quick OTP</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "message", selected: "message.fill" }} md="sms" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="numbers">
        <NativeTabs.Trigger.Label>Numbers</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "phone", selected: "phone.fill" }} md="call" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="wallet">
        <NativeTabs.Trigger.Label>Wallet</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "creditcard", selected: "creditcard.fill" }} md="account_balance_wallet" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
