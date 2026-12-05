import { useCompletionActions } from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { Hud } from "@/shared/ui/hud";

export function CompletionHud() {
  const { hud, dismissHud, undoHud } = useSessionFeedback();
  const { undo } = useCompletionActions();

  const onUndo = hud?.undo ? (hud.undo.action === "custom" ? undoHud : undo) : undefined;

  return <Hud item={hud} onDismiss={dismissHud} onUndo={onUndo} />;
}
