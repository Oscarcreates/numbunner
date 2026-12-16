import { mobileUser, mJson } from "@/lib/mobile";
import { getOtpApps } from "@/lib/catalog-data";
import { appOptions } from "@/lib/otp-apps";
import { getSettings } from "@/lib/settings";

/** Every app on sale for Quick OTP, in the same order as the website. */
export async function GET(req: Request) {
  const u = await mobileUser(req);
  if (u instanceof Response) return u;
  const [apps, settings] = await Promise.all([getOtpApps(), getSettings()]);
  return mJson({
    apps: appOptions(apps).map((a) => ({ slug: a.slug, name: a.name, also: a.also, from_kobo: a.from, countries: a.countries })),
    window_minutes: settings.otp_window_minutes,
  });
}
