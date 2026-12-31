import { describe, expect, it } from "vitest";
import { changePasswordSchema, loginSchema, passwordSchema, registerSchema } from "./auth";

describe("passwordSchema", () => {
  it("rejects short or weak passwords", () => {
    expect(passwordSchema.safeParse("abc").success).toBe(false);
    expect(passwordSchema.safeParse("abcdefgh").success).toBe(false);
    expect(passwordSchema.safeParse("Abcdefgh").success).toBe(false);
  });

  it("accepts mixed-case passwords with a digit", () => {
    expect(passwordSchema.safeParse("Abcdefg1").success).toBe(true);
  });
});

describe("loginSchema", () => {
  it("requires username and password", () => {
    expect(loginSchema.safeParse({ username: "", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ username: "admin", password: "x" }).success).toBe(true);
  });
});

describe("registerSchema", () => {
  it("requires matching strong passwords and a code", () => {
    const base = {
      email: "user@example.com",
      password: "Abcdefg1",
      confirmPassword: "Abcdefg1",
      code: "123456",
    };
    expect(registerSchema.safeParse(base).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, email: "bad" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, confirmPassword: "Other1aa" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, code: "" }).success).toBe(false);
  });
});

describe("changePasswordSchema byte bound", () => {
  it("enforces bcrypt 72-byte UTF-8 limit and confirmation match", () => {
    const base = {
      oldPassword: "OldPassw0rd",
      newPassword: "A".repeat(70) + "a1",
      confirmPassword: "",
    };
    expect(
      changePasswordSchema.safeParse({ ...base, confirmPassword: base.newPassword }).success
    ).toBe(true);
    const overBytes = { ...base, newPassword: `Aa1${"é".repeat(35)}`, confirmPassword: "" };
    const parsed = changePasswordSchema.safeParse({
      ...overBytes,
      confirmPassword: overBytes.newPassword,
    });
    expect(parsed.success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...base, newPassword: "short1" }).success).toBe(false);
  });
});
