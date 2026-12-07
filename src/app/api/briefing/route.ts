import { connection } from "next/server";
import { json } from "@/server/http";
import { marketBriefing } from "@/server/briefing-service";

// Always answers 200. Sources that cannot be read come back as empty lists and the page hides them.
export async function GET() {
  await connection();
  try {
    return json(await marketBriefing());
  } catch (error) {
    console.error(error);
    return json({ headlines: [], outcomes: [], statements: [], polymarket: [], world: [] });
  }
}
