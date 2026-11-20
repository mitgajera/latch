import { headers } from "next/headers";
import { appOrigin } from "@/lib/share";

// Public origin for absolute links built while rendering a page: NEXT_PUBLIC_APP_URL when set,
// otherwise the host the request came in on.
export async function pageOrigin(): Promise<string> {
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "localhost:3000";
  const proto = incoming.get("x-forwarded-proto")?.split(",")[0]?.trim() || (host.startsWith("localhost") ? "http" : "https");
  try {
    return appOrigin(`${proto}://${host}`);
  } catch {
    return appOrigin("http://localhost:3000");
  }
}
