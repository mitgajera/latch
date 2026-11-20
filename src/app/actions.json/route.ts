import { actionJson } from "@/server/actions";

// Maps the app's home page to the Latch Action, so sharing the site URL unfurls as a Blink.
const RULES = {
  rules: [
    { pathPattern: "/", apiPath: "/api/actions/latch" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export function GET() {
  return actionJson(RULES);
}

export const OPTIONS = GET;
