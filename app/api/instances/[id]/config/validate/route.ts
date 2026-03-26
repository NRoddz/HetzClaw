import { NextResponse } from "next/server";
import { configService } from "@/lib/config-service";
import { instanceRepository } from "@/lib/repository";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = instanceRepository.findById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const body = (await request.json()) as { content?: string };
    const validation = configService.validate(instance, String(body.content ?? ""));
    return NextResponse.json({ validation }, { status: validation.ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to validate config." },
      { status: 400 }
    );
  }
}
