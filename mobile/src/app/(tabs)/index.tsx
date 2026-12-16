import { router } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppLogo, Flag } from "@/components/tiles";
import { Badge, Button, Card, Logo, Notice, Row, Section, Text } from "@/components/ui";
import { countryName, naira, phone } from "@/lib/format";
import type { Me } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { space, useTheme } from "@/theme";

const STATUS: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "brand" }> = {
  waiting: { label: "Waiting for code", tone: "brand" },
  received: { label: "Code received", tone: "success" },
  cancelled: { label: "Cancelled, refunded", tone: "neutral" },
  expired: { label: "Expired, refunded", tone: "neutral" },
  refunded: { label: "Refunded", tone: "neutral" },
};

const renewDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function Home() {
  const { c } = useTheme();
  const { data, error, refreshing, refresh } = useApi<Me>("/me");
  const first = data?.user.full_name.split(" ")[0];

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView
        contentContainerStyle={{ padding: space[4], paddingBottom: space[7], gap: space[6] }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
      >
        <Logo height={20} />

        <View style={{ gap: space[4] }}>
          <View style={{ gap: space[1] }}>
            <Text v="heading" accessibilityRole="header">{first ? `Hello, ${first}` : "Hello"}</Text>
            <Text tone="secondary">Wallet balance</Text>
            <Text v="money" accessibilityLabel={`Wallet balance ${data ? naira(data.balance_kobo) : "loading"}`} style={{ minHeight: 38 }}>
              {data ? naira(data.balance_kobo) : " "}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: space[3] }}>
            <Button variant="primary" label="Get a code" onPress={() => router.navigate("/codes")} style={{ flex: 1 }} />
            <Button label="Top up" onPress={() => router.navigate("/wallet")} style={{ flex: 1 }} />
          </View>
        </View>

        {error ? <Notice tone="warning">{error}</Notice> : null}

        <Section title="Your numbers">
          {data && !data.numbers.length ? (
            <Card>
              <Text tone="secondary">A monthly number is yours for as long as you renew it: texts and codes arrive here, and calls if you pick that plan.</Text>
              <Button label="Choose a number" onPress={() => router.navigate("/numbers")} />
            </Card>
          ) : (
            <Card padded={false} style={{ paddingVertical: space[1] }}>
              {(data?.numbers ?? []).map((n) => (
                <Row
                  key={n.id}
                  leading={<Flag country={n.country} />}
                  title={phone(n.phone)}
                  detail={`${n.plan === "sms" ? "SMS only" : "SMS and calls"}, ${n.status === "grace" ? "renewal overdue" : `renews ${renewDate(n.renews_at)}`}`}
                  trailing={n.status === "grace" ? <Badge tone="warning" label="Renew now" /> : null}
                  onPress={() => router.navigate({ pathname: "/numbers", params: { id: n.id } })}
                  accessibilityLabel={`${countryName(n.country)} number ${phone(n.phone)}`}
                />
              ))}
            </Card>
          )}
        </Section>

        <Section title="Recent Quick OTPs">
          {data && !data.otp.length ? (
            <Card>
              <Text tone="secondary">Need one code for one app? A Quick OTP number takes a single code, and you’re refunded if none arrives.</Text>
            </Card>
          ) : (
            <Card padded={false} style={{ paddingVertical: space[1] }}>
              {(data?.otp ?? []).map((o) => {
                const s = STATUS[o.status] ?? { label: o.status, tone: "neutral" as const };
                return (
                  <Row
                    key={o.id}
                    leading={<AppLogo slug={o.service} name={o.service_name} />}
                    title={o.service_name}
                    detail={countryName(o.country)}
                    trailing={o.code ? <Text v="number" tone="success">{o.code}</Text> : <Badge tone={s.tone} label={s.label} />}
                    onPress={() => router.navigate({ pathname: "/codes", params: { order: o.id } })}
                  />
                );
              })}
            </Card>
          )}
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}
