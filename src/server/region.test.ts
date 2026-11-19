import { describe, expect, it } from "vitest";
import { regionFromHeaders } from "./region";

const headers = (country?: string) => new Headers(country === undefined ? {} : { "x-vercel-ip-country": country });

describe("regionFromHeaders", () => {
  it("flags the countries Phoenix's terms exclude", () => {
    for (const country of ["US", "CA", "GB", "us"]) {
      expect(regionFromHeaders(headers(country)).restricted).toBe(true);
    }
  });

  it("does not flag other countries or a missing header", () => {
    expect(regionFromHeaders(headers("IN"))).toEqual({ country: "IN", restricted: false });
    expect(regionFromHeaders(headers())).toEqual({ country: null, restricted: false });
    expect(regionFromHeaders(headers(" "))).toEqual({ country: null, restricted: false });
  });
});
