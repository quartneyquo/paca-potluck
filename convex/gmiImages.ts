import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { checkPrice, readImage, submitImage } from "./gmiProvider";

const identifiers = { eventId: v.id("events"), attempt: v.string() };
export const checkConnection = internalAction({
  args: {},
  returns: v.boolean(),
  handler: async () => {
    await checkPrice();
    return true;
  },
});

export const submit = internalAction({
  args: { ...identifiers, prompt: v.string() },
  handler: async (ctx, { prompt, ...id }) => {
    try {
      await checkPrice();
    } catch {
      await ctx.runMutation(internal.menuUpdates.update, {
        ...id,
        unsubmitted: true,
        error:
          "Illustration paused. Check Paca’s GMI key and the approved per-image price.",
      });
      return;
    }
    // Never retry an ambiguous paid POST. Polls and downloads can safely be retried.
    let requestId: string;
    try {
      requestId = await submitImage(prompt, "16:9");
    } catch {
      await ctx.runMutation(internal.menuUpdates.update, {
        ...id,
        error:
          "Paca couldn’t confirm the GMI submission. Check GMI’s request history.",
      });
      return;
    }
    await ctx.runMutation(internal.menuUpdates.update, { ...id, requestId });
  },
});

export const poll = internalAction({
  args: { ...identifiers, requestId: v.string(), started: v.number() },
  handler: async (ctx, { started, requestId, ...id }) => {
    const expired = Date.now() - started > 48 * 60 * 60_000;
    if (expired) {
      await ctx.runMutation(internal.menuUpdates.update, {
        ...id,
        error:
          "GMI hasn’t delivered this illustration after two days. Check GMI’s request history.",
      });
      return;
    }
    let image;
    try {
      const run = await readImage(requestId);
      if (run.state === "failed") {
        await ctx.runMutation(internal.menuUpdates.update, {
          ...id,
          error: "GMI couldn’t finish this illustration.",
        });
        return;
      }
      if (run.state !== "ready") {
        await ctx.runMutation(internal.menuUpdates.update, {
          ...id,
          requestId,
          processing: run.state === "processing",
          wait: Date.now() - started > 10 * 60_000 ? 120_000 : 15_000,
        });
        return;
      }
      image = await ctx.storage.store(run.blob);
    } catch {
      await ctx.runMutation(internal.menuUpdates.update, {
        ...id,
        requestId,
        wait: 120_000,
      });
      return;
    }
    let attached = false;
    try {
      attached = await ctx.runMutation(internal.menuUpdates.update, {
        ...id,
        image,
      });
    } finally {
      if (!attached) await ctx.storage.delete(image);
    }
  },
});
