import { describe, expect, it } from "vitest";
import { getBackendOrigin } from "../api/config";

describe("API configuration", () => {
  it("uses the local gateway origin when the API URL is relative", () => {
    expect(getBackendOrigin()).toBe(
      `${window.location.protocol}//${window.location.hostname}:8080`
    );
  });
});
