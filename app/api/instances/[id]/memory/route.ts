import { NextResponse } from "next/server";
import { saveInstanceMemory } from "@/lib/instance-service";
import { memoryService } from "@/lib/memory-service";
import { instanceRepository } from "@/lib/repository";
import { saveMemorySchema } from "@/lib/validation";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = instanceRepository.findById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ memory: await memoryService.read(instance) });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const parsed = saveMemorySchema.parse(await request.json());
    const memory = await saveInstanceMemory(id, parsed);
    return NextResponse.json({ ok: true, memory });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save memory settings." },
      { status: 400 }
    );
  }
}
