import { prisma } from "@/lib/prisma";

export interface EquipmentOption {
  id: string;
  tag: string;
  name: string;
}

export interface AreaOption {
  id: string;
  code: string;
  name: string;
  equipment: EquipmentOption[];
}

export interface PlantOption {
  id: string;
  code: string;
  name: string;
  location: string;
  areas: AreaOption[];
}

export async function getPlantHierarchy(): Promise<PlantOption[]> {
  return prisma.plant.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      location: true,
      areas: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          equipment: {
            orderBy: { tag: "asc" },
            select: {
              id: true,
              tag: true,
              name: true,
            },
          },
        },
      },
    },
  });
}
