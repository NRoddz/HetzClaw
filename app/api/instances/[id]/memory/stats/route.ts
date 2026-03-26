import { NextResponse } from "next/server";
import { memoryService } from "@/lib/memory-service";
import { instanceRepository } from "@/lib/repository";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = instanceRepository.findById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const memory = await memoryService.read(instance);
  return NextResponse.json({ stats: memory.stats, health: memory.health });
}
