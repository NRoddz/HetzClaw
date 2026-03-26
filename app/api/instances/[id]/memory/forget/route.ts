import { NextResponse } from "next/server";
import { forgetInstanceMemory } from "@/lib/instance-service";
import { forgetMemorySchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const parsed = forgetMemorySchema.parse(await request.json());
    const result = await forgetInstanceMemory(id, parsed);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to forget memory." },
      { status: 400 }
    );
  }
}
