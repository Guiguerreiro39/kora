import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

function CornerRegistrationMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("text-rule-strong pointer-events-none size-[11px]", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="square"
      strokeWidth={1.25}
      viewBox="0 0 11 11"
    >
      <path d="M5.5 0.5v10M0.5 5.5h10" />
    </svg>
  );
}

export function LandingStarterTopics() {
  const headingId = React.useId();
  const navigate = useNavigate();
  const [topic, setTopic] = React.useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = topic.trim();
    if (trimmed) {
      void navigate({
        to: "/signup",
        search: { redirect: `/new?topic=${encodeURIComponent(trimmed)}` },
      });
      return;
    }
    void navigate({ to: "/signup" });
  };

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule bg-paper border-t"
      data-slot="landing-starter-topics"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="border-rule relative border-y py-12 md:py-16">
          <div
            aria-hidden="true"
            className="kora-drafting-grid-soft pointer-events-none absolute inset-0"
          />
          <CornerRegistrationMark className="absolute -top-[6px] left-0" />
          <CornerRegistrationMark className="absolute -top-[6px] right-0" />
          <CornerRegistrationMark className="absolute -bottom-[6px] left-0" />
          <CornerRegistrationMark className="absolute right-0 -bottom-[6px]" />

          <div className="relative mx-auto max-w-[640px] px-2 text-center">
            <h2
              className="text-ink mx-auto max-w-[20ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
              id={headingId}
            >
              What do you want to master next?
            </h2>
            <p className="text-graphite mx-auto mt-4 max-w-[48ch] text-[16px] leading-[26px] font-normal text-pretty">
              Bring any subject, big or small. Kora prefills your Intake the moment you create your
              account.
            </p>

            <form
              className="bg-paper border-rule-strong focus-within:border-accent mx-auto mt-8 flex max-w-[540px] flex-col gap-2 rounded-md border p-1.5 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none sm:flex-row sm:items-center"
              onSubmit={handleSubmit}
            >
              <input
                aria-label="Topic to start with"
                autoComplete="off"
                className="text-ink placeholder:text-pencil min-h-[var(--hit)] flex-1 bg-transparent px-3 text-[16px] leading-[22px] focus:outline-none md:min-h-9"
                name="topic"
                onChange={(event) => {
                  setTopic(event.target.value);
                }}
                placeholder="Enter any subject you want to learn…"
                type="text"
                value={topic}
              />
              <Button className="w-full shrink-0 sm:w-auto sm:px-5" type="submit" variant="go">
                Create account
              </Button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
