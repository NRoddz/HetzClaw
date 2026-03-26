import { NextResponse } from "next/server";
import { saveInstanceConfig } from "@/lib/instance-service";
import { configService } from "@/lib/config-service";
import { instanceRepository } from "@/lib/repository";
import { saveConfigSchema } from "@/lib/validation";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = instanceRepository.findById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ config: configService.read(instance) });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const parsed = saveConfigSchema.parse(await request.json());
    const config = await saveInstanceConfig(id, parsed);
    return NextResponse.json({ ok: true, config });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save config." },
      { status: 400 }
    );
  }
}
