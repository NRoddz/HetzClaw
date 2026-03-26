import { NextResponse } from "next/server";
import { updateOnboarding } from "@/lib/instance-service";
import { reconcileService } from "@/lib/reconcile-service";
import { onboardingUpdateSchema } from "@/lib/validation";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = await reconcileService.reconcileById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    onboarding: {
      status: instance.onboardingStatus,
      note: instance.onboardingNote,
      updatedAt: instance.onboardingUpdatedAt
    }
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  try {
    const parsed = onboardingUpdateSchema.parse(await request.json());
    const instance = await updateOnboarding(id, parsed);
    return NextResponse.json({ ok: true, instance });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to update onboarding." },
      { status: 400 }
    );
  }
}
