import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { expireStalePermits } from "@/lib/expiry";

function isAuthorizedCronRequest(request: NextRequest): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured on the server.",
    };
  }

  const header = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!header.startsWith(prefix)) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  const provided = Buffer.from(header.slice(prefix.length), "utf8");
  const expected = Buffer.from(secret, "utf8");
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  return { ok: true, status: 200 };
}

async function handleExpireSweep(request: NextRequest) {
  const auth = isAuthorizedCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const result = await expireStalePermits();
  return NextResponse.json(
    {
      ok: true,
      ...result,
      checkedAt: new Date().toISOString(),
    },
    { status: 200 },
  );
}

export async function GET(request: NextRequest) {
  return handleExpireSweep(request);
}

export async function POST(request: NextRequest) {
  return handleExpireSweep(request);
}
