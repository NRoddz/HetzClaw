import { NextResponse } from "next/server";
import { exportInstanceMemory } from "@/lib/instance-service";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const bundle = await exportInstanceMemory(id);
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to export memory bundle." },
      { status: 400 }
    );
  }
}
