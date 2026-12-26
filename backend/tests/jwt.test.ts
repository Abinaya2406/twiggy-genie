import { describe, expect, it } from "vitest";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "../src/utils/jwt.js";

describe("JWT Utilities", () => {
  it("signs and verifies access tokens with user claims", () => {
    const token = signAccessToken({ id: "user-123", email: "a@example.com", role: "user" });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe("user-123");
    expect(payload.email).toBe("a@example.com");
    expect(payload.role).toBe("user");
    expect(payload.tokenType).toBe("access");
  });

  it("rejects refresh tokens when verified as access tokens", () => {
    const refresh = signRefreshToken("user-123");
    expect(() => verifyAccessToken(refresh.token)).toThrow();
    const verified = verifyRefreshToken(refresh.token);
    expect(verified.sub).toBe("user-123");
    expect(verified.jti).toBe(refresh.jti);
  });

  it("produces deterministic sha256 token hashes", () => {
    const a = hashToken("sample-token");
    const b = hashToken("sample-token");
    const c = hashToken("other-token");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

