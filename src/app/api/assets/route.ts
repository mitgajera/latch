import { connection } from "next/server";
import { json } from "@/server/http";
import { assetList } from "@/server/assets-service";

// The assets the picker shows, live from Phoenix. On failure the page keeps SOL only.
export async function GET() {
  await connection();
  try {
    return json({ assets: await assetList() });
  } catch (error) {
    console.error(error);
    return json({ assets: [] }, 503);
  }
}
