import { actionJson } from "@/server/actions";

// Maps the front page and the app to the Latch Action, so sharing either URL unfurls as a Blink.
const RULES = {
  rules: [
    { pathPattern: "/", apiPath: "/api/actions/latch" },
    { pathPattern: "/app", apiPath: "/api/actions/latch" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export function GET() {
  return actionJson(RULES);
}

export const OPTIONS = GET;
