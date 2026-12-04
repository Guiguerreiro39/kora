import { useCompletionActions } from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { Hud } from "@/shared/ui/hud";

export function CompletionHud() {
  const { hud, dismissHud } = useSessionFeedback();
  const { undo } = useCompletionActions();

  return <Hud item={hud} onDismiss={dismissHud} onUndo={hud?.undo ? undo : undefined} />;
}
