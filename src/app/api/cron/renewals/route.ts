import { cronHandler } from "@/lib/cron";
import { runRenewals } from "@/lib/numbers-service";

export const maxDuration = 300;
export const { GET, POST } = cronHandler(runRenewals);
