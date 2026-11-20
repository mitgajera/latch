import { connection } from "next/server";
import { json } from "@/server/http";
import { marketOdds } from "@/server/odds-service";

// Always answers 200. When Kalshi cannot be read the answer is { available: false } and the page
// simply hides the odds.
export async function GET() {
  await connection();
  try {
    return json(await marketOdds());
  } catch (error) {
    console.error(error);
    return json({ available: false });
  }
}
