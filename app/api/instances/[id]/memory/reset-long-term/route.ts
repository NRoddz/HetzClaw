import { NextResponse } from "next/server";
import { resetInstanceLongTermMemory } from "@/lib/instance-service";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const result = await resetInstanceLongTermMemory(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to clear long-term memory." },
      { status: 400 }
    );
  }
}
