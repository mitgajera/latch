export const RESTRICTED_COUNTRIES = new Set(["US", "CA", "GB"]);

export function regionFromHeaders(headers: Headers) {
  const country = headers.get("x-vercel-ip-country")?.trim().toUpperCase() || null;
  return { country, restricted: country !== null && RESTRICTED_COUNTRIES.has(country) };
}
