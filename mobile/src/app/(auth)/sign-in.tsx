import { Link } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Button, Field, Logo, Notice, Screen, Text, Highlight, type InputRef } from "@/components/ui";
import { useSubmit } from "@/components/form";
import { useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/config";
import { space } from "@/theme";

export default function SignIn() {
  const { signIn } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const pw = useRef<InputRef>(null);
  const f = useSubmit();
  const submit = () => f.run(() => signIn(identifier.trim(), password));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen edges={["top", "bottom"]}>
        <View style={{ gap: space[5], paddingTop: space[6] }}>
          <Logo height={26} />
          <View style={{ gap: space[2] }}>
            <Text v="title" accessibilityRole="header">
              Codes and calls on <Highlight>your own number</Highlight>
            </Text>
            <Text tone="secondary">Sign in with the email or phone number on your Numbunner account.</Text>
          </View>
        </View>

        <View style={{ gap: space[4] }}>
          {f.error ? <Notice tone="danger">{f.error}</Notice> : null}
          <Field
            label="Email or phone number"
            placeholder="name@example.com or 0803 555 0192"
            value={identifier}
            onChangeText={(v) => {
              setIdentifier(v);
              f.clearField("identifier");
            }}
            error={f.fields.identifier}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => pw.current?.focus()}
          />
          <Field
            ref={pw}
            label="Password"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              f.clearField("password");
            }}
            error={f.fields.password}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          <Button variant="primary" label="Sign in" busyLabel="Signing in…" busy={f.busy} onPress={submit} />
          <Button variant="ghost" label="Reset your password" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/forgot-password`)} />
        </View>

        <View style={{ gap: space[2] }}>
          <Text tone="secondary">New to Numbunner?</Text>
          <Link href="/sign-up" asChild>
            <Button label="Create an account" />
          </Link>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
