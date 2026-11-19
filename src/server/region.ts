export const RESTRICTED_COUNTRIES = new Set(["US", "CA", "GB"]);

// Reads the country set by Vercel or Cloudflare; other hosts report null.
export function regionFromHeaders(headers: Headers) {
  const header = headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry");
  const country = header?.trim().toUpperCase() || null;
  return { country, restricted: country !== null && RESTRICTED_COUNTRIES.has(country) };
}
