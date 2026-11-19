import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.interval("Refresh Luma sign-in RSVPs", { minutes: 1 }, internal.lumaData.poll, {});
export default crons;
