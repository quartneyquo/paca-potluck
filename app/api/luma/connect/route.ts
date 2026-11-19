import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { potluckOrigin } from "@/lib/publicHost";
const origin =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.SITE_URL ||
  "http://localhost:59687";
const cookie = {
  httpOnly: true,
  secure: origin.startsWith("https:"),
  sameSite: "lax" as const,
  path: "/api/luma",
  maxAge: 600,
};
export async function POST(req: NextRequest) {
  const currentOrigin = req.nextUrl.origin;
  if (
    req.headers.get("origin") !== currentOrigin ||
    ![potluckOrigin, origin].includes(currentOrigin)
  )
    return NextResponse.json(
      { error: "Open Paca at its public web address to connect Luma." },
      { status: 403 },
    );
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token)
    return NextResponse.json(
      { error: "Sign in as the host first." },
      { status: 401 },
    );
  try {
    const client = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
    client.setAuth(token);
    const binding = randomBytes(32).toString("hex");
    const result = await client.action(api.lumaOAuth.start, {
      brandedCallback: currentOrigin === potluckOrigin,
      bindingHash: createHash("sha256").update(binding).digest("hex"),
    });
    const res = NextResponse.json({ url: result.url });
    res.cookies.set(
      "paca_luma_flow",
      JSON.stringify({ state: result.state, binding }),
      cookie,
    );
    return res;
  } catch {
    return NextResponse.json(
      { error: "Could not start Luma sign-in. Please try again." },
      { status: 400 },
    );
  }
}
export async function GET(req: NextRequest) {
  const brandedCallback = req.nextUrl.origin === potluckOrigin;
  let success = false;
  try {
    const flow = JSON.parse(req.cookies.get("paca_luma_flow")?.value || "{}");
    const code = req.nextUrl.searchParams.get("code"),
      state = req.nextUrl.searchParams.get("state"),
      iss = req.nextUrl.searchParams.get("iss");
    if (
      !state ||
      flow.state !== state ||
      !code ||
      req.nextUrl.searchParams.has("error") ||
      (iss && iss !== "https://api.luma.com")
    )
      throw Error();
    const client = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
    await client.action(api.lumaOAuth.finish, {
      state,
      brandedCallback,
      binding: flow.binding,
      code,
    });
    success = true;
  } catch {
    /* Never expose provider codes or tokens in a redirect/error. */
  }
  const res = NextResponse.redirect(
    (brandedCallback ? potluckOrigin : origin) + "/host?mode=luma&luma=" + (success ? "connected" : "retry"),
  );
  res.cookies.set("paca_luma_flow", "", { ...cookie, maxAge: 0 });
  return res;
}
