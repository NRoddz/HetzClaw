import { auditEventRepository, instanceActionRepository, instanceRepository } from "@/lib/repository";
import type { InstanceActionType, InstanceRecord, RuntimeCommandLog, RuntimeOperationResult } from "@/lib/types";

function buildOutputExcerpt(commands: RuntimeCommandLog[]) {
  const excerpt = commands
    .flatMap((command) => [command.stderr.trim(), command.stdout.trim()].filter(Boolean))
    .join("\n\n")
    .trim();

  if (!excerpt) return null;
  if (excerpt.length <= 4000) return excerpt;
  return `...${excerpt.slice(-3997)}`;
}

export const actionService = {
  async runTrackedAction(
    instance: InstanceRecord,
    actionType: InstanceActionType,
    executor: () => Promise<RuntimeOperationResult>,
    actor = "system"
  ) {
    const startedAt = new Date().toISOString();
    const pendingAction = instanceActionRepository.create({
      instanceId: instance.id,
      actionType,
      status: "running",
      summary: "Action started.",
      outputExcerpt: null,
      commandLog: [],
      startedAt,
      finishedAt: startedAt,
      actor
    });

    try {
      const result = await executor();
      const finishedAt = new Date().toISOString();
      const action = instanceActionRepository.update(pendingAction.id, {
        status: result.ok ? "success" : "failed",
        summary: result.message,
        outputExcerpt: buildOutputExcerpt(result.commands),
        commandLog: result.commands,
        finishedAt,
      });

      auditEventRepository.create({
        eventType: actionType,
        instanceId: instance.id,
        actor,
        result: action.status,
        detailsJson: JSON.stringify({ summary: result.message })
      });

      return { action, result };
    } catch (error) {
      const finishedAt = new Date().toISOString();
      const message = error instanceof Error ? error.message : "Unexpected action failure.";
      const action = instanceActionRepository.update(pendingAction.id, {
        status: "failed",
        summary: message,
        outputExcerpt: message,
        commandLog: [],
        finishedAt,
      });

      auditEventRepository.create({
        eventType: actionType,
        instanceId: instance.id,
        actor,
        result: "failed",
        detailsJson: JSON.stringify({ summary: message })
      });

      instanceRepository.updateLifecycleState(instance.id, { status: "failed", lastError: message });
      throw error;
    }
  }
};
