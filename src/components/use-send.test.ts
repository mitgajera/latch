import { describe, expect, it } from "vitest";
import { isUserRejection } from "./use-send";

describe("isUserRejection", () => {
  it("recognises wallet rejections", () => {
    expect(isUserRejection({ code: 4001, message: "anything" })).toBe(true);
    expect(isUserRejection(new Error("User rejected the request."))).toBe(true);
    expect(isUserRejection(new Error("User exited before signing"))).toBe(true);
  });

  it("does not treat network failures as a cancel", () => {
    expect(isUserRejection(new Error("WebSocket connection closed"))).toBe(false);
    expect(isUserRejection(new Error("Transaction was not confirmed in 60 seconds"))).toBe(false);
    expect(isUserRejection(new Error("Access denied by RPC"))).toBe(false);
  });
});
