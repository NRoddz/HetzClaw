import { NextResponse } from "next/server";
import { auditEventRepository, configRevisionRepository, instanceActionRepository, instanceRepository } from "@/lib/repository";
import { reconcileService } from "@/lib/reconcile-service";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = await reconcileService.reconcileById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    instance,
    history: {
      actions: instanceActionRepository.listByInstanceId(id, 100),
      audits: auditEventRepository.listByInstanceId(id, 100),
      revisions: configRevisionRepository.listByInstanceId(id, 100)
    }
  });
}
