import { cronHandler } from "@/lib/cron";
import { expireDueOrders } from "@/lib/otp-service";

export const maxDuration = 60;
export const { GET, POST } = cronHandler(expireDueOrders);
