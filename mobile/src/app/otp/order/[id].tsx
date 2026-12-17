import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ScrollView, View } from "react-native";
import { useSubmit } from "@/components/form";
import { PushAsk } from "@/components/push-ask";
import { AppLogo } from "@/components/tiles";
import { Button, Card, Field, Notice, Text } from "@/components/ui";
import { api } from "@/lib/api";
import { clock, mmss, naira, phone, spaceCode } from "@/lib/format";
import type { OtpOrder } from "@/lib/types";
import { radius, space, useTheme } from "@/theme";

type Res = { order: OtpOrder; window_minutes: number; server_time: string };

/** Polls our own server every 5 seconds while waiting (the server talks to the provider, never the app). */
function useOrder(id: string) {
  const [res, setRes] = useState<Res | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0); // server clock minus phone clock, so the countdown is right on a phone set wrong
  const status = res?.order.status;
  const seq = useRef(0);

  async function load() {
    const n = ++seq.current;
    try {
      const r = await api<Res>(`/otp/${id}`);
      if (n !== seq.current) return;
      setRes(r);
      setOffset(new Date(r.server_time).getTime() - Date.now());
      setError(null);
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e.message : "Couldn’t load this order.");
    }
  }

  useEffect(() => {
    // State is set after the request resolves: this syncs with our server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (status !== "waiting") return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, id]);

  return { res, error, offset, reload: load };
}

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { res, error, offset, reload } = useOrder(id);
  const order = res?.order;

  // A code arriving is the moment that matters: a buzz, and screen readers announce it.
  const prev = useRef(order?.status);
  useEffect(() => {
    if (prev.current === "waiting" && order?.status === "received") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      AccessibilityInfo.announceForAccessibility(`Your ${order.service_name} code has arrived: ${order.code ?? "open the message"}`);
    }
    prev.current = order?.status;
  }, [order?.status, order?.code, order?.service_name]);

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space[4], paddingBottom: space[7], gap: space[5] }}>
        {error && !order ? <Notice tone="warning">{error}</Notice> : null}
        {!order ? null : order.status === "waiting" ? (
          <Waiting order={order} windowMinutes={res.window_minutes} offset={offset} onChange={reload} />
        ) : order.status === "received" ? (
          <Received order={order} />
        ) : (
          <Refunded order={order} />
        )}
      </ScrollView>
    </>
  );
}

function Head({ order, title, lead }: { order: OtpOrder; title: string; lead: string }) {
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <AppLogo slug={order.service} name={order.service_name} size={40} />
        <Text v="small" tone="secondary" style={{ flex: 1 }}>{order.service_name}, {order.country_name}</Text>
      </View>
      <Text v="title" accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Text>
      <Text tone="secondary">{lead}</Text>
    </View>
  );
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(what: string, value: string) {
    await Clipboard.setStringAsync(value);
    Haptics.selectionAsync().catch(() => {});
    setCopied(what);
    setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
  }
  return { copied, copy };
}

function Waiting({ order, windowMinutes, offset, onChange }: { order: OtpOrder; windowMinutes: number; offset: number; onChange: () => Promise<void> }) {
  const { c } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const { copied, copy } = useCopy();
  const cancel = useSubmit();
  const swap = useSubmit();
  const [swapped, setSwapped] = useState(false);

  const left = new Date(order.expires_at).getTime() - (now + offset);
  const used = Math.min(1, Math.max(0, 1 - left / (windowMinutes * 60_000)));
  const number = order.phone ? phone(order.phone) : null;

  return (
    <>
      <Head order={order} title={`Waiting for your ${order.service_name} code`} lead={`Enter this number in ${order.service_name}, choose ${order.country_name}, and ask for an SMS code. It shows up here by itself.`} />

      <Card style={{ gap: space[4] }}>
        <View style={{ gap: space[1] }}>
          <Text v="small" tone="secondary">Your number</Text>
          <Text v="code" style={{ fontSize: 26, lineHeight: 34, letterSpacing: 0.5 }} selectable accessibilityLabel={number ? `Your number ${number.split("").join(" ")}` : "Getting your number"}>
            {number ?? "Getting your number…"}
          </Text>
        </View>
        {order.phone ? (
          <Button
            variant="primary"
            label={copied === "number" ? "Number copied" : "Copy number"}
            onPress={() => copy("number", order.phone!)}
          />
        ) : null}
        {swapped ? <Notice tone="success">You have a new number. Enter it in the app.</Notice> : null}
      </Card>

      <Card style={{ gap: space[3] }}>
        <View accessibilityRole="progressbar" accessibilityLabel="Time left before refund" accessibilityValue={{ min: 0, max: 100, now: Math.round(used * 100) }} style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[3] }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text v="bodyStrong">Listening for an SMS</Text>
            <Text v="small" tone="secondary">Most codes arrive within 30 seconds.</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text v="number" style={{ fontSize: 20 }} accessibilityLabel={`${Math.ceil(left / 60000)} minutes left`}>{mmss(left)}</Text>
            <Text v="caption" tone="muted">left before refund</Text>
          </View>
        </View>
        <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.subtle, overflow: "hidden" }}>
          <View style={{ height: 6, width: `${used * 100}%`, backgroundColor: c.textSecondary }} />
        </View>
      </Card>

      <PushAsk />

      {cancel.error || swap.error ? <Notice tone="danger">{cancel.error ?? swap.error}</Notice> : null}

      <View style={{ gap: space[3] }}>
        <Button
          label="Try a different number"
          busy={swap.busy}
          busyLabel="Getting a new number…"
          disabled={cancel.busy}
          onPress={() =>
            swap.run(async () => {
              await api(`/otp/${order.id}/swap`, { method: "POST" });
              setSwapped(true);
              await onChange();
            })
          }
        />
        <Text v="small" tone="secondary">If {order.service_name} says the number is already in use, switch it. Switching is free while you wait.</Text>
        <Button
          variant="ghost"
          label={`Cancel and refund ${naira(order.price_kobo)}`}
          busy={cancel.busy}
          busyLabel="Cancelling…"
          disabled={swap.busy}
          onPress={() =>
            cancel.run(async () => {
              await api(`/otp/${order.id}/cancel`, { method: "POST" });
              await onChange();
            })
          }
        />
      </View>
    </>
  );
}

function Received({ order }: { order: OtpOrder }) {
  const { copied, copy } = useCopy();
  const report = useSubmit();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  // Fixed when the screen opens; the server enforces the 20-minute window either way.
  const [canReport] = useState(() => Boolean(order.received_at && Date.now() - new Date(order.received_at).getTime() < 20 * 60_000 && !order.reported_at));
  const secs = order.received_at ? Math.round((new Date(order.received_at).getTime() - new Date(order.created_at).getTime()) / 1000) : null;

  return (
    <>
      <Head order={order} title={`Your ${order.service_name} code has arrived`} lead={`Enter it in ${order.service_name} now. Codes usually expire after 10 minutes.`} />

      <Card style={{ gap: space[4] }}>
        {order.code ? (
          <Text v="code" style={{ fontSize: 44, lineHeight: 54 }} selectable accessibilityLabel={`Code ${order.code.split("").join(" ")}`}>
            {spaceCode(order.code)}
          </Text>
        ) : (
          <Text v="bodyStrong">We couldn’t find a code in the message. Read it below.</Text>
        )}
        {order.received_at ? (
          <Text v="small" tone="success">
            Received at {clock(order.received_at)}
            {secs !== null ? `, ${secs < 120 ? `${secs} seconds` : `${Math.round(secs / 60)} minutes`} after you asked` : ""}
          </Text>
        ) : null}
        {order.code ? <Button variant="primary" label={copied === "code" ? "Code copied" : "Copy code"} onPress={() => copy("code", order.code!)} /> : null}
        <Text v="small" tone="secondary" selectable>Full message: “{order.message}”</Text>
      </Card>

      <Details order={order} />

      <Button label="Get another code" onPress={() => router.navigate("/codes")} />

      <View style={{ gap: space[3] }}>
        <Text v="heading" accessibilityRole="header">Code didn’t work?</Text>
        {order.reported_at || sent ? (
          <Notice tone="success">{sent ?? "Thanks. We’re checking the message log and will email you."}</Notice>
        ) : canReport ? (
          <>
            <Text tone="secondary">Report it within 20 minutes. We check the message log and refund you if the code was faulty.</Text>
            {open ? (
              <>
                <Field label="What happened?" placeholder="The app said the code was wrong" value={note} onChangeText={setNote} multiline style={{ minHeight: 96, paddingTop: space[3], textAlignVertical: "top" }} error={report.fields.note} />
                {report.error ? <Notice tone="danger">{report.error}</Notice> : null}
                <Button
                  label="Send report"
                  busy={report.busy}
                  busyLabel="Sending…"
                  onPress={() =>
                    report.run(async () => {
                      const r = await api<{ message: string }>(`/otp/${order.id}/report`, { method: "POST", body: { note } });
                      setSent(r.message);
                    })
                  }
                />
              </>
            ) : (
              <Button variant="ghost" label="Report a problem" onPress={() => setOpen(true)} />
            )}
          </>
        ) : (
          <Text tone="secondary">Reports close 20 minutes after the code arrives. Email support@numbunner.online if you still need help.</Text>
        )}
      </View>
    </>
  );
}

function Refunded({ order }: { order: OtpOrder }) {
  return (
    <>
      <Head order={order} title={`No ${order.service_name} code arrived, so we refunded you`} lead="This happens when an app is slow or blocks a number. Trying another country usually works. Countries with more numbers ready deliver faster." />
      <Notice tone="success">{`${naira(order.price_kobo)} is back in your wallet.`}</Notice>
      <Button variant="primary" label="Try again" onPress={() => router.replace({ pathname: "/otp/[service]", params: { service: order.service, name: order.service_name } })} />
      <Details order={order} />
    </>
  );
}

function Details({ order }: { order: OtpOrder }) {
  const rows: [string, string][] = [
    ["Number", order.phone ? phone(order.phone) : "None given"],
    ["Charged", `${naira(order.price_kobo)} from wallet`],
  ];
  if (order.status === "received") rows.push(["Number expires", clock(order.expires_at)]);
  return (
    <Card style={{ gap: space[2] }}>
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
          <Text v="small" tone="secondary">{k}</Text>
          <Text v="small" style={{ flexShrink: 1, textAlign: "right" }}>{v}</Text>
        </View>
      ))}
      {order.status === "received" ? <Text v="caption" tone="muted">If {order.service_name} sends a second code before then, it shows up here at no extra cost.</Text> : null}
    </Card>
  );
}
