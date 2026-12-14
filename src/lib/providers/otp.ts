import "server-only";
import { textverified } from "./textverified";
import { fivesim } from "./fivesim";
import type { OtpProvider } from "./otp-types";

/** US → TextVerified (non-VoIP), every other country → 5sim. */
export function providerFor(name: "textverified" | "5sim"): OtpProvider {
  return name === "textverified" ? textverified : fivesim;
}
export function providerNameForCountry(iso: string): "textverified" | "5sim" {
  return iso === "US" ? "textverified" : "5sim";
}
export { OutOfStockError } from "./otp-types";
