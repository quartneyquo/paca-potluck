import { potluckOrigin } from "@/lib/publicHost";

// Browsers fetch this on the original relying party before using its saved keys here.
export function GET() {
  return Response.json({ origins: [potluckOrigin] });
}
