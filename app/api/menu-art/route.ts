import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { api } from "@/convex/_generated/api";
import { withGmi, gmiTool, hostClient, MenuRequestError } from "@/lib/gmiMenu";
import { illustrationPlan, mascotReference, menuSnapshot } from "@/lib/menu";

type Generation = {
  status: string;
  request_id: string;
  media?: Array<{ type: string; url: string }>;
};
export async function POST(req: NextRequest) {
  try {
    const { slug, op, key, price, model } = await req.json();
    const { convex, event } = await hostClient(req, slug);
    const session = JSON.parse(req.cookies.get("paca_menu_gmi")?.value || "{}");
    const token =
      session.slug === slug && typeof session.access === "string"
        ? session.access
        : null;
    if (!token) return NextResponse.json({ connect: true });
    return await withGmi(token, async (client) => {
      if (op === "check") {
        const art = await convex.query(api.menuArt.view, { slug }),
          job = art?.job;
        if (!job?.requestId)
          throw new MenuRequestError("There is no submitted illustration to check.");
        const run = await gmiTool<Generation>(client, "get_generation", {
          request_id: job.requestId,
        });
        if (run.status === "failed" || run.status === "cancelled") {
          await convex.mutation(api.menuArt.finishAttempt, {
            slug,
            attempt: job.attempt,
          });
          throw new MenuRequestError(
            "GMI could not finish this illustration. You can review a new quote.",
          );
        }
        if (run.status !== "success") {
          if (run.status === "processing" && !job.processing) {
            await convex.mutation(api.menuArt.markProcessing, { slug, requestId: job.requestId });
          }
          return NextResponse.json({ pending: true, phase: run.status });
        }
        const file = run.media?.find(
          (m) => m.type === "image" || /\.(png|jpe?g|webp)(\?|$)/i.test(m.url),
        );
        if (!file || new URL(file.url).protocol !== "https:")
          throw new MenuRequestError("GMI has not returned an image yet.");
        const response = await fetch(file.url, {
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        });
        if (
          !response.ok ||
          Number(response.headers.get("content-length")) > 5_000_000
        )
          throw new MenuRequestError("Could not retrieve the GMI illustration.");
        const bytes = await response.arrayBuffer();
        await convex.action(api.menuArt.save, {
          slug,
          attempt: job.attempt,
          bytes,
        });
        return NextResponse.json({ saved: true });
      }
      if (op !== "quote" && op !== "generate")
        throw new MenuRequestError("Unknown menu request.");
      const rows = await convex.query(api.potlucks.table, { slug });
      const current = menuSnapshot(event, rows);
      if (!current.names.length || current.key !== key)
        throw new MenuRequestError(
          "Review the current event and dishes before illustrating the menu.",
        );
      const { prompt, featured } = illustrationPlan(event, current.names);
      if (!featured.length)
        throw new MenuRequestError(
          "Shorten a dish or event name so it fits in the painting brief.",
        );
      const args = {
        model_id: "gemini-3.1-flash-lite-image",
        prompt,
        n: 1,
        parameters: { image: [mascotReference], aspect_ratio: "16:9", image_output_format: "png" },
      };
      const quote = await gmiTool<{ price_usd: string }>(
        client,
        "estimate_generation",
        args,
      );
      if (!quote.price_usd || !/^\d+(\.\d+)?$/.test(quote.price_usd))
        throw new MenuRequestError("GMI could not quote this illustration.");
      if (op === "quote" || price !== quote.price_usd || model !== args.model_id)
        return NextResponse.json({
          price: quote.price_usd,
          model: args.model_id,
          featured,
          total: current.names.length,
        });
      const attempt = randomUUID();
      await convex.mutation(api.menuArt.reserve, {
        slug,
        key: current.key,
        attempt,
      });
      // Retain the reservation if the connection drops after submission. A retry must never enqueue another paid job.
      const run = await gmiTool<Generation>(client, "submit_generation", {
        ...args,
        wait_seconds: 1,
      });
      if (!run.request_id)
        throw new MenuRequestError("Check GMI job history before trying again.");
      await convex.mutation(api.menuArt.track, {
        slug,
        attempt,
        requestId: run.request_id,
      });
      return NextResponse.json({ pending: true });
    });
  } catch (e) {
    if (e instanceof Error && /unauthorized|401|invalid.token/i.test(e.message))
      return NextResponse.json({ connect: true });
    const error = e instanceof MenuRequestError ? e.message : "Unable to illustrate this menu. Please try again.";
    return NextResponse.json({ error }, { status: 400 });
  }
}
