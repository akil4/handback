import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  getSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getSession();
  if (!user) {
    const response = NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
    if (request.cookies.has(SESSION_COOKIE_NAME)) {
      clearSessionCookie(response, request);
    }
    return response;
  }

  return NextResponse.json({ user }, { status: 200 });
}
