import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Checkbox } from "@/components/checkbox";
import { useSubmit } from "@/components/form";
import { Button, Field, Notice, Screen, Text } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/config";
import { space } from "@/theme";

const open = (hash: string) => WebBrowser.openBrowserAsync(`${API_URL}/help#${hash}`);

export default function SignUp() {
  const { signUp } = useAuth();
  const [v, setV] = useState({ full_name: "", email: "", phone: "", password: "", ref: "" });
  const [terms, setTerms] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const f = useSubmit();
  const set = (k: keyof typeof v) => (text: string) => {
    setV((x) => ({ ...x, [k]: text }));
    f.clearField(k);
  };
  const submit = () =>
    f.run(async () => {
      const r = await signUp({ ...v, ref: v.ref.trim(), terms: terms ? "on" : "" });
      if (r.confirm) setSentTo(r.confirm);
    });

  if (sentTo) {
    return (
      <Screen edges={["top", "bottom"]}>
        <View style={{ gap: space[3], paddingTop: space[7] }}>
          <Text v="title" accessibilityRole="header">Check your email</Text>
          <Text tone="secondary">
            We’ve sent a link to {sentTo}. Open it to confirm your account, then come back and sign in. Check your spam folder if it isn’t there in a minute.
          </Text>
        </View>
        <Button variant="primary" label="Go to sign in" onPress={() => router.replace("/sign-in")} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen edges={["top", "bottom"]}>
        <View style={{ gap: space[2], paddingTop: space[4] }}>
          <Button variant="ghost" label="Back to sign in" onPress={() => router.back()} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
          <Text v="title" accessibilityRole="header">Create your account</Text>
          <Text tone="secondary">It takes a minute. You only pay when you get a number.</Text>
        </View>
        <View style={{ gap: space[4] }}>
          {f.error ? <Notice tone="danger">{f.error}</Notice> : null}
          <Field label="Full name" value={v.full_name} onChangeText={set("full_name")} error={f.fields.full_name} autoComplete="name" textContentType="name" autoCapitalize="words" />
          <Field label="Email" placeholder="name@example.com" value={v.email} onChangeText={set("email")} error={f.fields.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" />
          <Field label="Phone number" hint="Nigerian number, 11 digits" placeholder="0803 555 0192" value={v.phone} onChangeText={set("phone")} error={f.fields.phone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
          <Field label="Password" hint="At least 8 characters, including a number" value={v.password} onChangeText={set("password")} error={f.fields.password} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
          <Field label="Referral code (optional)" hint="If a friend sent you a link, their 7-letter code" placeholder="ab3kx9q" value={v.ref} onChangeText={set("ref")} autoCapitalize="none" autoCorrect={false} maxLength={7} />
          <Checkbox checked={terms} onChange={(x) => { setTerms(x); f.clearField("terms"); }} error={f.fields.terms}>
            <Text v="small" tone="secondary">
              I agree to the{" "}
              <Text v="small" tone="brand" accessibilityRole="link" onPress={() => open("terms")} style={{ textDecorationLine: "underline" }}>Terms of use</Text> and the{" "}
              <Text v="small" tone="brand" accessibilityRole="link" onPress={() => open("privacy")} style={{ textDecorationLine: "underline" }}>Privacy policy</Text>
            </Text>
          </Checkbox>
          <Button variant="primary" label="Create account" busyLabel="Creating your account…" busy={f.busy} onPress={submit} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
