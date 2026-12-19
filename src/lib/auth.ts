import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import type { Role } from "@/generated/prisma/client";

export const SESSION_COOKIE_NAME = "ptw_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8-hour plant shift

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

const VALID_ROLES = new Set<Role>([
  "REQUESTER",
  "AREA_OWNER",
  "SAFETY_OFFICER",
  "ADMIN",
]);

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET must be set (minimum 16 characters).");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser> {
  const { payload } = await jwtVerify(token, getJwtSecret(), {
    algorithms: ["HS256"],
  });

  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    typeof payload.name !== "string" ||
    typeof payload.role !== "string" ||
    !VALID_ROLES.has(payload.role as Role)
  ) {
    throw new Error("Invalid session payload.");
  }

  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role as Role,
  };
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  return verifySessionToken(token);
}

export function formatRoleLabel(role: Role): string {
  switch (role) {
    case "REQUESTER":
      return "Requester";
    case "AREA_OWNER":
      return "Area Owner";
    case "SAFETY_OFFICER":
      return "Safety Officer";
    case "ADMIN":
      return "Admin";
  }
}
