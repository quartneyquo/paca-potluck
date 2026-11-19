import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { gmiOrigin, menuOrigin, resource, hostClient, MenuRequestError } from "@/lib/gmiMenu";

const scope = "models:read generation:read generation:write";
const cookie = {
  httpOnly: true,

  sameSite: "lax" as const,
  path: "/api/menu-art",
};
export async function POST(req: NextRequest) {
  const origin = menuOrigin(req);
  const redirect = origin + "/api/menu-art/connect";
  const cookieOptions = { ...cookie, secure: origin.startsWith("https://") };
  try {
    const { slug } = await req.json();
    await hostClient(req, slug);
    const registration = await fetch(gmiOrigin + "/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Paca Potluck menu illustrator",
        redirect_uris: [redirect],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!registration.ok)
      throw new MenuRequestError("GMI could not start sign-in. Try again.");
    const { client_id } = await registration.json();
    if (typeof client_id !== "string")
      throw new MenuRequestError("GMI sign-in is unavailable.");
    const verifier = randomBytes(32).toString("base64url"),
      state = randomBytes(24).toString("hex");
    const auth = new URL("/authorize", gmiOrigin);
    auth.search = new URLSearchParams({
      client_id,
      redirect_uri: redirect,
      response_type: "code",
      scope,
      state,
      resource,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    }).toString();
    const res = NextResponse.json({ url: auth.href });
    res.cookies.set(
      "paca_menu_flow",
      JSON.stringify({ client_id, verifier, state, slug }),
      { ...cookieOptions, maxAge: 600 },
    );
    return res;
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof MenuRequestError ? e.message : "Unable to connect GMI." },
      { status: 400 },
    );
  }
}

export async function GET(req: NextRequest) {
  let dest = "/";
  const origin = menuOrigin(req);
  const redirect = origin + "/api/menu-art/connect";
  const cookieOptions = { ...cookie, secure: origin.startsWith("https://") };
  try {
    const flow = JSON.parse(req.cookies.get("paca_menu_flow")?.value ?? "{}");
    if (
      !/^[a-f0-9]{32}$/.test(flow.slug) ||
      !flow.state ||
      req.nextUrl.searchParams.get("state") !== flow.state
    )
      throw Error();
    dest = "/invite/" + flow.slug + "/menu";
    const code = req.nextUrl.searchParams.get("code");
    const issuer = req.nextUrl.searchParams.get("iss");
    if (!code || (issuer && issuer !== gmiOrigin)) throw Error();
    const r = await fetch(gmiOrigin + "/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: flow.client_id,
        code,
        redirect_uri: redirect,
        code_verifier: flow.verifier,
        resource,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error();
    const token = await r.json();
    if (typeof token.access_token !== "string") throw Error();
    const res = NextResponse.redirect(new URL(dest, origin));
    res.cookies.set(
      "paca_menu_gmi",
      JSON.stringify({ slug: flow.slug, access: token.access_token }),
      {
        ...cookieOptions,
        sameSite: "strict",
        maxAge: Math.min(Number(token.expires_in) || 1800, 3600),
      },
    );
    res.cookies.set("paca_menu_flow", "", { ...cookieOptions, maxAge: 0 });
    return res;
  } catch {
    const res = NextResponse.redirect(new URL(dest + "?gmi=connect", origin));
    res.cookies.set("paca_menu_flow", "", { ...cookieOptions, maxAge: 0 });
    return res;
  }
}
