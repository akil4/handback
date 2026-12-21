import { NextResponse } from "next/server";
import { getPlantHierarchy } from "@/lib/assets";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const plants = await getPlantHierarchy();
  return NextResponse.json({ plants }, { status: 200 });
}
