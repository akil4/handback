import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const sp = request.nextUrl.searchParams;
  const type = sp.get("type")?.trim() ?? "";
  const equipmentId = sp.get("equipmentId")?.trim() ?? "";
  const plannedStartRaw = sp.get("plannedStart")?.trim() ?? "";
  const plannedEndRaw = sp.get("plannedEnd")?.trim() ?? "";
  const excludeId = sp.get("excludeId")?.trim() || undefined;

  if (!type || !equipmentId || !plannedStartRaw || !plannedEndRaw) {
    return NextResponse.json(
      {
        error:
          "Query params type, equipmentId, plannedStart, and plannedEnd are required.",
      },
      { status: 400 },
    );
  }

  const plannedStart = new Date(plannedStartRaw);
  const plannedEnd = new Date(plannedEndRaw);
  if (
    Number.isNaN(plannedStart.getTime()) ||
    Number.isNaN(plannedEnd.getTime()) ||
    plannedEnd <= plannedStart
  ) {
    return NextResponse.json(
      { error: "Provide a valid planned start and end time window." },
      { status: 400 },
    );
  }

  const equipment = await prisma.equipment.findUnique({
    where: { id: equipmentId },
    select: { areaId: true },
  });
  if (!equipment) {
    return NextResponse.json(
      { error: "Selected equipment item does not exist." },
      { status: 404 },
    );
  }

  const conflicts = await findPermitConflicts({
    type,
    areaId: equipment.areaId,
    plannedStart,
    plannedEnd,
    excludePermitId: excludeId,
  });

  return NextResponse.json(
    {
      conflicts,
      hasBlockingConflict: conflicts.some((c) => c.severity === "BLOCKING"),
    },
    { status: 200 },
  );
}
