import { mascotReference } from "../lib/menu";
import { menuImage } from "./menuImage";
const base = "https://console.gmicloud.ai/api/v1/ie/requestqueue/apikey";
const model = "gemini-3.1-flash-lite-image";

async function request(path: string, payload?: object) {
  const key = process.env.GMI_API_KEY;
  if (!key) throw Error("Missing API key");
  const result = await fetch(base + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: payload && JSON.stringify(payload),
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!result.ok) throw Error("GMI HTTP " + result.status);
  return result.json();
}

// GMI quotes multimodal unit prices in millionths of a US dollar.
export async function checkPrice() {
  const details = await request("/models/" + model);
  const pricing =
    details.price_info ?? details.pricing ?? details.multimodal?.pricing;
  const rawPrice = pricing?.price;
  const price =
    typeof rawPrice === "string" && /^\d+$/.test(rawPrice)
      ? Number(rawPrice)
      : rawPrice;
  if (
    typeof price !== "number" ||
    !Number.isSafeInteger(price) ||
    price < 0 ||
    price > 35_000 ||
    !/^images?$/i.test(pricing?.unit ?? "")
  )
    throw Error("Cannot verify an image price within the approved limit.");
}
export async function submitImage(prompt: string, aspect: "16:9" | "1:1") {
  const receipt = await request("/requests", {
    model,
    payload: {
      prompt,
      image: [mascotReference],
      aspect_ratio: aspect,
      image_output_format: aspect === "1:1" ? "jpeg" : "png",
    },
  });
  if (
    typeof receipt.request_id !== "string" ||
    !/^[\w-]{1,128}$/.test(receipt.request_id)
  )
    throw Error("Missing receipt");
  return receipt.request_id as string;
}
export async function readImage(requestId: string) {
  const run = await request("/requests/" + encodeURIComponent(requestId));
  if (run.request_id !== requestId) throw Error("Unexpected receipt");
  if (["failed", "cancelled", "canceled", "error"].includes(run.status))
    return { state: "failed" } as const;
  if (run.status !== "success")
    return {
      state: run.status === "processing" ? "processing" : "queued",
    } as const;
  const url = new URL(run.outcome?.media_urls?.[0]?.url);
  if (url.origin !== "https://storage.googleapis.com")
    throw Error("Unexpected media host");
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (
    !response.ok ||
    Number(response.headers.get("content-length")) > 5_000_000
  )
    throw Error("Invalid media");
  return {
    state: "ready",
    blob: menuImage(await response.arrayBuffer()),
  } as const;
}
