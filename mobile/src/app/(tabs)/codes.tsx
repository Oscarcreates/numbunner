import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppLogo } from "@/components/tiles";
import { Badge, Card, Field, Highlight, Notice, Row, Section, Text } from "@/components/ui";
import { ago, naira } from "@/lib/format";
import type { OtpApp, OtpOrder } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { radius, space, useTheme } from "@/theme";

type Apps = { apps: OtpApp[]; window_minutes: number };

/** Quick OTP, step one: pick the app. Orders still waiting for a code sit on top, so you can get back to them. */
export default function QuickOtp() {
  const { c } = useTheme();
  const apps = useApi<Apps>("/otp/apps");
  const orders = useApi<{ orders: OtpOrder[] }>("/otp");
  const [q, setQ] = useState("");

  const list = useMemo(() => {
    const all = apps.data?.apps ?? [];
    const s = q.trim().toLowerCase();
    if (!s) return all;
    return all.filter((a) => a.name.toLowerCase().includes(s) || a.also.includes(s) || a.slug.includes(s));
  }, [apps.data, q]);

  const waiting = (orders.data?.orders ?? []).filter((o) => o.status === "waiting");
  const recent = (orders.data?.orders ?? []).filter((o) => o.status !== "waiting").slice(0, 3);
  const refreshing = apps.refreshing || orders.refreshing;
  const minutes = apps.data?.window_minutes;

  const header = (
    <View style={{ gap: space[6], paddingBottom: space[3] }}>
      <View style={{ gap: space[2] }}>
        <Text v="title" accessibilityRole="header">
          Get <Highlight>one code</Highlight>, no monthly plan
        </Text>
        <Text tone="secondary">
          {minutes
            ? `Pick the app, then a country. The number is yours for ${minutes} minutes, and if no code arrives, the money goes back to your wallet.`
            : "Pick the app, then a country. If no code arrives, the money goes back to your wallet."}
        </Text>
      </View>

      {waiting.length ? (
        <Section title="Waiting for a code">
          <Card padded={false} style={{ paddingVertical: space[1] }}>
            {waiting.map((o) => (
              <Row
                key={o.id}
                leading={<AppLogo slug={o.service} name={o.service_name} />}
                title={o.service_name}
                detail={`${o.country_name}, started ${ago(o.created_at)}`}
                trailing={<Badge label="Waiting" />}
                onPress={() => router.push(`/otp/order/${o.id}`)}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      {recent.length ? (
        <Section title="Recent">
          <Card padded={false} style={{ paddingVertical: space[1] }}>
            {recent.map((o) => (
              <Row
                key={o.id}
                leading={<AppLogo slug={o.service} name={o.service_name} />}
                title={o.service_name}
                detail={`${o.code ? "Code received" : "Refunded"}, ${ago(o.created_at)}`}
                trailing={o.code ? <Text v="number" tone="success">{o.code}</Text> : null}
                onPress={() => router.push(`/otp/order/${o.id}`)}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      <View style={{ gap: space[3] }}>
        <Text v="heading" accessibilityRole="header">Choose the app</Text>
        <Field label="Search apps" placeholder="WhatsApp, Telegram, Google…" value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
        {apps.error ? <Notice tone="warning">{apps.error}</Notice> : null}
        {apps.data && !apps.data.apps.length ? <Notice tone="warning">Quick OTP is paused while we update prices. Please try again in a few minutes.</Notice> : null}
        {apps.data && apps.data.apps.length && !list.length ? <Text tone="secondary">No app matches “{q.trim()}”. Try “Other” if yours isn’t listed.</Text> : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.canvas }}>
      <FlatList
        data={list}
        keyExtractor={(a) => a.slug}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space[4], paddingBottom: space[7] }}
        ListHeaderComponent={header}
        initialNumToRender={20}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              apps.refresh();
              orders.refresh();
            }}
            tintColor={c.brand}
          />
        }
        renderItem={({ item, index }) => (
          <View
            style={{
              backgroundColor: c.surface,
              borderTopLeftRadius: index === 0 ? radius.card : 0,
              borderTopRightRadius: index === 0 ? radius.card : 0,
              borderBottomLeftRadius: index === list.length - 1 ? radius.card : 0,
              borderBottomRightRadius: index === list.length - 1 ? radius.card : 0,
              overflow: "hidden",
            }}
          >
            <Row
              leading={<AppLogo slug={item.slug} name={item.name} />}
              title={item.name}
              detail={`${item.countries} ${item.countries === 1 ? "country" : "countries"}`}
              trailing={<Text v="number" tone="secondary">from {naira(item.from_kobo)}</Text>}
              onPress={() => router.push({ pathname: "/otp/[service]", params: { service: item.slug, name: item.name } })}
              accessibilityLabel={`${item.name}, from ${naira(item.from_kobo)}`}
            />
          </View>
        )}
      />
    </SafeAreaView>
  );
}
