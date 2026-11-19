import { potluckOrigin } from "./publicHost";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const gmiOrigin = "https://mcp.gmicloud.ai";
export const resource = gmiOrigin + "/mcp";
// Only messages created by the app may cross the API boundary.
export class MenuRequestError extends Error {}
const configuredOrigin = process.env.SITE_URL || "http://localhost:59687";

export function menuOrigin(req: Request) {
  return new URL(req.url).origin === potluckOrigin ? potluckOrigin : configuredOrigin;
}

export async function hostClient(req: Request, slug: string) {
  const origin = menuOrigin(req);
  if (
    req.headers.get("origin") !== origin ||
    new URL(req.url).origin !== origin
  )
    throw new MenuRequestError(
      "Open Paca Potluck at its configured address to illustrate this menu.",
    );
  if (!/^[a-f0-9]{32}$/.test(slug)) throw new MenuRequestError("Invalid invitation.");
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new MenuRequestError("Sign in as the host.");
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  convex.setAuth(token);
  const event = await convex.query(api.potlucks.invite, { slug });
  if (!event?.isHost) throw new MenuRequestError("Only the host can illustrate this menu.");
  return { convex, event };
}

export async function withGmi<T>(
  token: string,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ name: "paca-potluck", version: "1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(resource), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    return await work(client);
  } finally {
    await client.close();
  }
}
export async function gmiTool<T>(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const r = await client.callTool({ name, arguments: args });
  if (r.isError) throw new MenuRequestError("GMI could not complete the request.");
  const block = Array.isArray(r.content) ? r.content[0] : undefined;
  const data =
    r.structuredContent ??
    (block?.type === "text" ? JSON.parse(block.text) : null);
  if (!data || data.error)
    throw new MenuRequestError("GMI could not complete the request. Check your GMI account.");
  return data as T;
}
