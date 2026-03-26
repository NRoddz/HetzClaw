import { NextResponse } from "next/server";
import { restoreInstanceConfig } from "@/lib/instance-service";
import { restoreConfigSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const parsed = restoreConfigSchema.parse(await request.json());
    const config = await restoreInstanceConfig(id, parsed);
    return NextResponse.json({ ok: true, config });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to restore config revision." },
      { status: 400 }
    );
  }
}
