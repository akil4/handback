import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/session-constants";

export { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS };

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  assignedAreaId: string | null;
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
    assignedAreaId: user.assignedAreaId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string,
): Promise<SessionUser | null> {
  try {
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
      return null;
    }

    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role as Role,
      assignedAreaId:
        typeof payload.assignedAreaId === "string"
          ? payload.assignedAreaId
          : null,
    };
  } catch {
    return null;
  }
}

export function clearSessionCookie(
  response: NextResponse,
  request: NextRequest,
): void {
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const decoded = await verifySessionToken(token);
  if (!decoded) {
    return null;
  }

  // Re-read authoritative role and assigned area so Admin changes take effect immediately.
  const currentUser = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      assignedAreaId: true,
    },
  });

  if (!currentUser) {
    return null;
  }

  return currentUser;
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
