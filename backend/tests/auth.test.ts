import bcrypt from "bcryptjs";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { connectDatabase, disconnectDatabase, getDatabase } from "../src/config/database.js";

describe("Complete User Authentication & Profile Suite (SQLite)", () => {
  const app = createApp();

  beforeEach(() => {
    connectDatabase(":memory:");
  });

  afterEach(() => {
    disconnectDatabase();
  });

  async function registerUser(email: string, name: string, password = "SecurePassword123!") {
    return request(app).post("/api/v1/auth/register").send({ email, name, password });
  }

  it("registers a user with normalized email, bcrypt password hash, and never exposes passwordHash", async () => {
    const res = await registerUser("  Alice.Test@Example.COM  ", "  Alice Doe  ");
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user.email).toBe("alice.test@example.com");
    expect(res.body.user.name).toBe("Alice Doe");
    expect(res.body.user.role).toBe("user");
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password_hash).toBeUndefined();

    const row = getDatabase()
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get(res.body.user.id) as { password_hash: string };
    expect(row.password_hash).not.toBe("SecurePassword123!");
    expect(row.password_hash.startsWith("$2")).toBe(true);
    expect(await bcrypt.compare("SecurePassword123!", row.password_hash)).toBe(true);
  });

  it("prevents duplicate email registrations case-insensitively and rejects invalid/escalation payloads", async () => {
    const first = await registerUser("dup@example.com", "First User");
    expect(first.status).toBe(201);

    const dup = await registerUser("DUP@Example.com", "Second User");
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("CONFLICT");

    const badEmail = await request(app).post("/api/v1/auth/register").send({
      email: "not-an-email",
      name: "Bad",
      password: "SecurePassword123!",
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe("VALIDATION_ERROR");

    const shortPass = await request(app).post("/api/v1/auth/register").send({
      email: "short@example.com",
      name: "Short",
      password: "123",
    });
    expect(shortPass.status).toBe(400);

    const spacePass = await request(app).post("/api/v1/auth/register").send({
      email: "space@example.com",
      name: "Space",
      password: "        ",
    });
    expect(spacePass.status).toBe(400);

    // Reject mass-assignment attempt to register as admin
    const privilegeEscalation = await request(app).post("/api/v1/auth/register").send({
      email: "hacker@example.com",
      name: "Hacker",
      password: "SecurePassword123!",
      role: "admin",
    });
    expect(privilegeEscalation.status).toBe(400);
    expect(privilegeEscalation.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("handles login errors consistently and rejects invalid/missing tokens on protected routes", async () => {
    await registerUser("bob@example.com", "Bob");

    const wrongPass = await request(app).post("/api/v1/auth/login").send({
      email: "bob@example.com",
      password: "WrongPassword!",
    });
    const unknownEmail = await request(app).post("/api/v1/auth/login").send({
      email: "ghost@example.com",
      password: "WrongPassword!",
    });
    expect(wrongPass.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(unknownEmail.body.error.message);

    const okLogin = await request(app).post("/api/v1/auth/login").send({
      email: "  BOB@example.com ",
      password: "SecurePassword123!",
    });
    expect(okLogin.status).toBe(200);

    // Protected route checks
    expect((await request(app).get("/api/v1/auth/me")).status).toBe(401);
    expect(
      (await request(app).get("/api/v1/auth/me").set("Authorization", "Bearer invalid.jwt.token"))
        .status
    ).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", `Bearer ${okLogin.body.refreshToken}`)
      ).status
    ).toBe(401);
    expect(
      (await request(app).get("/api/v1/auth/me").set("Authorization", "Token abc")).status
    ).toBe(401);
  });

  it("supports profile management, duplicate email checks on update, and role protection", async () => {
    const alice = await registerUser("alice-prof@example.com", "Alice");
    await registerUser("bob-prof@example.com", "Bob");

    const updateOk = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({
        name: "Alice Updated",
        email: "ALICE.NEW@example.com",
        allergies: ["Peanuts", "peanut", "  Tree Nuts "],
        dietaryPreferences: ["Veg"],
        budgetCapAmount: 350,
        budgetCurrency: "inr",
        blockUnknownAllergens: true,
      });
    expect(updateOk.status).toBe(200);
    expect(updateOk.body.user.name).toBe("Alice Updated");
    expect(updateOk.body.user.email).toBe("alice.new@example.com");
    expect(updateOk.body.user.safetyProfile.allergies).toEqual(["peanuts", "peanut", "tree nuts"]);
    expect(updateOk.body.user.safetyProfile.budgetCurrency).toBe("INR");
    expect(updateOk.body.user.safetyProfile.blockUnknownAllergens).toBe(true);

    // Cannot change email to another user's email
    const dupEmailUpdate = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({ email: "bob-prof@example.com" });
    expect(dupEmailUpdate.status).toBe(409);

    // Cannot escalate own role via profile patch
    const roleEscalation = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({ role: "admin" });
    expect(roleEscalation.status).toBe(400);

    // Empty body rejected
    const emptyPatch = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({});
    expect(emptyPatch.status).toBe(400);
  });

  it("supports password change (revoking old refresh tokens) and logout-all", async () => {
    const reg = await registerUser("pw@example.com", "PW User");
    const login2 = await request(app).post("/api/v1/auth/login").send({
      email: "pw@example.com",
      password: "SecurePassword123!",
    });

    const badCurrent = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${reg.body.accessToken}`)
      .send({ currentPassword: "WrongPassword!", newPassword: "NewStrongPassword456!" });
    expect(badCurrent.status).toBe(401);

    const samePass = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${reg.body.accessToken}`)
      .send({ currentPassword: "SecurePassword123!", newPassword: "SecurePassword123!" });
    expect(samePass.status).toBe(400);

    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${reg.body.accessToken}`)
      .send({ currentPassword: "SecurePassword123!", newPassword: "NewStrongPassword456!" });
    expect(changed.status).toBe(200);
    expect(changed.body.accessToken).toBeTruthy();

    // Old refresh tokens from both sessions must be revoked
    expect(
      (
        await request(app)
          .post("/api/v1/auth/refresh")
          .send({ refreshToken: reg.body.refreshToken })
      ).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1/auth/refresh")
          .send({ refreshToken: login2.body.refreshToken })
      ).status
    ).toBe(401);

    // Old password rejected, new password accepted
    expect(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .send({ email: "pw@example.com", password: "SecurePassword123!" })
      ).status
    ).toBe(401);
    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "pw@example.com", password: "NewStrongPassword456!" });
    expect(newLogin.status).toBe(200);

    // Logout-all revokes active refresh tokens for this user
    const logoutAll = await request(app)
      .post("/api/v1/auth/logout-all")
      .set("Authorization", `Bearer ${newLogin.body.accessToken}`);
    expect(logoutAll.status).toBe(200);
    expect(logoutAll.body.revokedCount).toBeGreaterThanOrEqual(2);

    expect(
      (
        await request(app)
          .post("/api/v1/auth/refresh")
          .send({ refreshToken: changed.body.refreshToken })
      ).status
    ).toBe(401);
  });

  it("isolates sessions/accounts and supports password-confirmed self-deletion only", async () => {
    const alice = await registerUser("alice-del@example.com", "Alice");
    const bob = await registerUser("bob-del@example.com", "Bob");

    // Alice trying to revoke Bob's refresh token via logout must NOT revoke Bob's token
    await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({ refreshToken: bob.body.refreshToken });

    const bobRefreshStillWorks = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: bob.body.refreshToken });
    expect(bobRefreshStillWorks.status).toBe(200);

    // Deleting own account requires correct password
    const badDelete = await request(app)
      .delete("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({ password: "WrongPassword!" });
    expect(badDelete.status).toBe(401);

    const deleted = await request(app)
      .delete("/api/v1/auth/me")
      .set("Authorization", `Bearer ${alice.body.accessToken}`)
      .send({ password: "SecurePassword123!" });
    expect(deleted.status).toBe(200);

    // Alice is gone, Bob is untouched
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", `Bearer ${alice.body.accessToken}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", `Bearer ${bobRefreshStillWorks.body.accessToken}`)
      ).status
    ).toBe(200);
  });
});
