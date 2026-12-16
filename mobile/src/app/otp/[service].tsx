import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSubmit } from "@/components/form";
import { AppLogo, Flag } from "@/components/tiles";
import { Button, Field, Notice, Text } from "@/components/ui";
import { api } from "@/lib/api";
import { naira } from "@/lib/format";
import type { OtpCountry, OtpOrder } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { radius, space, TAP, useTheme } from "@/theme";

type Sort = "price" | "stock";

/** In stock first; then cheapest (or most ready) first. Same order as the website. */
function sortCountries(list: OtpCountry[], sort: Sort) {
  return [...list].sort((a, b) => {
    if (a.stock > 0 !== b.stock > 0) return a.stock > 0 ? -1 : 1;
    return sort === "price" ? a.price_kobo - b.price_kobo || b.stock - a.stock : b.stock - a.stock || a.price_kobo - b.price_kobo;
  });
}

/** Quick OTP, step two: pick a country and pay from the wallet. */
export default function ChooseCountry() {
  const { c } = useTheme();
  const { service, name } = useLocalSearchParams<{ service: string; name?: string }>();
  const appName = name || "this app";
  const { data, error } = useApi<{ countries: OtpCountry[]; balance_kobo: number }>(`/otp/countries?service=${encodeURIComponent(service)}`);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("price");
  const [picked, setPicked] = useState<string | null>(null);
  const buy = useSubmit();

  const sorted = useMemo(() => sortCountries(data?.countries ?? [], sort), [data, sort]);
  const s = q.trim().toLowerCase();
  const shown = s ? sorted.filter((x) => x.name.toLowerCase().includes(s) || x.country.toLowerCase() === s) : sorted;
  const inStock = sorted.filter((x) => x.stock > 0);
  // Nothing tapped yet: the first country in stock is the default, as on the website.
  const selected = sorted.find((x) => x.country === picked && x.stock > 0) ?? inStock[0];
  const balance = data?.balance_kobo ?? 0;
  const short = selected ? selected.price_kobo - balance : 0;

  function confirm() {
    if (!selected) return;
    buy.run(async () => {
      const r = await api<{ order: OtpOrder }>("/otp", { method: "POST", body: { service, country: selected.country } });
      router.replace(`/otp/order/${r.order.id}`);
    });
  }

  const header = (
    <View style={{ gap: space[4], paddingBottom: space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <AppLogo slug={service} name={appName} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text v="heading" accessibilityRole="header">{appName}</Text>
          <Text v="small" tone="secondary">
            {data ? `Available in ${inStock.length} ${inStock.length === 1 ? "country" : "countries"}. More numbers ready usually means a faster code.` : " "}
          </Text>
        </View>
      </View>
      {error ? <Notice tone="warning">{error}</Notice> : null}
      {sorted.length > 6 ? (
        <>
          <Field label="Search countries" placeholder="United States, UK…" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
          <Segmented value={sort} onChange={setSort} />
        </>
      ) : null}
      {data && !inStock.length ? <Notice tone="warning">{`No ${appName} numbers are free right now. Try again in a few minutes, or pick another app.`}</Notice> : null}
      {s && !shown.length ? <Text tone="secondary">No country matches “{q.trim()}”.</Text> : null}
    </View>
  );

  return (
    <>
      <FlatList
        data={shown}
        keyExtractor={(x) => x.country}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space[4], paddingBottom: space[5] }}
        ListHeaderComponent={header}
        initialNumToRender={20}
        renderItem={({ item, index }) => (
          <CountryRow
            item={item}
            checked={selected?.country === item.country}
            first={index === 0}
            last={index === shown.length - 1}
            onPress={() => setPicked(item.country)}
          />
        )}
      />
      {/* The total and the one action stay in reach of the thumb while the list scrolls. */}
      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel }}>
        <View style={{ padding: space[4], gap: space[3] }}>
          {selected ? (
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space[3] }}>
              <Text tone="secondary" style={{ flex: 1 }} numberOfLines={1}>
                {selected.name}, paid from wallet
              </Text>
              <Text v="number" style={{ fontSize: 20 }}>{naira(selected.price_kobo)}</Text>
            </View>
          ) : null}
          {buy.error ? <Notice tone="danger">{buy.error}</Notice> : null}
          {selected && short > 0 ? (
            <>
              <Text v="small" tone="secondary">
                Your balance is {naira(balance)}. Add at least {naira(short)} to get this number.
              </Text>
              <Button variant="primary" label="Top up your wallet" onPress={() => router.navigate("/wallet")} />
            </>
          ) : (
            <Button
              variant="primary"
              label={selected ? `Get a number for ${naira(selected.price_kobo)}` : data ? "No numbers free" : "Loading prices…"}
              busyLabel="Getting your number…"
              busy={buy.busy}
              disabled={!selected}
              onPress={confirm}
            />
          )}
        </View>
      </SafeAreaView>
    </>
  );
}

function CountryRow({ item, checked, first, last, onPress }: { item: OtpCountry; checked: boolean; first: boolean; last: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const off = item.stock === 0;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked, disabled: off }}
      accessibilityLabel={`${item.name}, ${naira(item.price_kobo)}, ${off ? "none ready" : `${item.stock} ready`}`}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        paddingHorizontal: space[4],
        paddingVertical: space[2],
        backgroundColor: pressed ? c.subtle : c.surface,
        borderTopLeftRadius: first ? radius.card : 0,
        borderTopRightRadius: first ? radius.card : 0,
        borderBottomLeftRadius: last ? radius.card : 0,
        borderBottomRightRadius: last ? radius.card : 0,
        opacity: off ? 0.55 : 1,
      })}
    >
      <Radio checked={checked} />
      <Flag country={item.country} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="bodyStrong" numberOfLines={1}>{item.name}</Text>
        <Text v="small" tone="muted">{off ? "None ready right now" : `${item.stock.toLocaleString("en-NG")} ${item.stock === 1 ? "number" : "numbers"} ready`}</Text>
      </View>
      <Text v="number">{naira(item.price_kobo)}</Text>
    </Pressable>
  );
}

function Radio({ checked }: { checked: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: checked ? c.text : c.control, alignItems: "center", justifyContent: "center" }}>
      {checked ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.text }} /> : null}
    </View>
  );
}

function Segmented({ value, onChange }: { value: Sort; onChange: (s: Sort) => void }) {
  const { c } = useTheme();
  const opts: [Sort, string][] = [
    ["price", "Lowest price"],
    ["stock", "Most ready"],
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Sort countries" style={{ flexDirection: "row", backgroundColor: c.subtle, borderRadius: radius.control, padding: 2 }}>
      {opts.map(([k, label]) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(k)}
            style={{ flex: 1, minHeight: TAP, alignItems: "center", justifyContent: "center", borderRadius: radius.control - 2, backgroundColor: on ? c.surface : "transparent" }}
          >
            <Text v="smallStrong" tone={on ? "default" : "secondary"}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
