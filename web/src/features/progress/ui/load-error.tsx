import { Button } from "@/shared/ui/button";

export interface LoadErrorProps {
  onReload: () => void;
  title?: string;
}

export function LoadError({ onReload, title = "Couldn’t load your Path" }: LoadErrorProps) {
  return (
    <div className="border-rule border-b py-6">
      <h1 className="text-ink text-base font-semibold">{title}</h1>
      <p className="text-graphite mt-1 max-w-[44ch] text-sm text-pretty">
        Your Completions are saved. Check the connection, then reload.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={onReload} type="button" variant="line">
          Reload
        </Button>
      </div>
    </div>
  );
}
