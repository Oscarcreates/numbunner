import { cronHandler } from "@/lib/cron";
import { runFollowups } from "@/lib/followups";

export const maxDuration = 120;
export const { GET, POST } = cronHandler(() => runFollowups());
