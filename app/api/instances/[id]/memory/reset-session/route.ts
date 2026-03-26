import { NextResponse } from "next/server";
import { resetInstanceSessionMemory } from "@/lib/instance-service";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const result = await resetInstanceSessionMemory(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to clear session memory." },
      { status: 400 }
    );
  }
}
