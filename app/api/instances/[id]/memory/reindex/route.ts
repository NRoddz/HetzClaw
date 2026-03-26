import { NextResponse } from "next/server";
import { reindexInstanceMemory } from "@/lib/instance-service";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const result = await reindexInstanceMemory(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to rebuild native memory." },
      { status: 400 }
    );
  }
}
