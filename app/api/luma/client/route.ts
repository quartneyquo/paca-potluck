import { potluckOrigin } from "@/lib/publicHost";
const origin =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.SITE_URL ||
  "http://localhost:59687";
export function GET() {
  return Response.json(
    {
      client_id: origin + "/api/luma/client",
      client_name: "Paca Potluck",
      client_uri: potluckOrigin,
      redirect_uris: [...new Set([origin, potluckOrigin])].map(site => site + "/api/luma/connect"),
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
