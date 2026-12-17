import { render, screen } from "@testing-library/react";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { describe, expect, it } from "vitest";
import { AccentRuleBar, DraftingFrame, RegistrationMark } from "@/shared/ui/drafting-frame";

describe("DraftingFrame shared architectural primitive", () => {
  it("renders a default paper box with 4 strictly decorative corner registration marks and no accent rule or grid", () => {
    const { container } = render(
      <DraftingFrame>
        <p>Focused workspace content</p>
      </DraftingFrame>,
    );

    const frame = container.querySelector('[data-slot="drafting-frame"]') as HTMLElement | null;
    expect(frame).not.toBeNull();
    expect(frame?.tagName).toBe("DIV");
    expect(frame).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");
    expect(screen.getByText("Focused workspace content")).toBeInTheDocument();

    const marks = frame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    expect(frame?.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();
    expect(frame?.querySelector('[data-slot="drafting-frame-grid"]')).toBeNull();
  });

  it("supports Tier 1 signature framing (semantic element, tone, 3-segment accent rule, clipped soft drafting grid, and custom data-slot)", () => {
    render(
      <DraftingFrame
        accentRule
        aria-label="Draft generation ledger"
        as="section"
        data-slot="draft-path-generating-card"
        draftingGrid
        tone="paper-2"
      >
        <h2>Building your Path</h2>
      </DraftingFrame>,
    );

    const section = screen.getByRole("region", { name: "Draft generation ledger" });
    expect(section).toHaveAttribute("data-slot", "draft-path-generating-card");
    expect(section).toHaveClass("bg-paper-2", "border-rule", "rounded-md", "border");
    expect(section).not.toHaveClass("overflow-hidden");

    const accentRule = section.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");
    expect(accentRule).toHaveClass("pointer-events-none");
    expect(accentRule?.children).toHaveLength(3);

    const gridBackdrop = section.querySelector('[data-slot="drafting-frame-grid"]');
    expect(gridBackdrop).not.toBeNull();
    expect(gridBackdrop).toHaveAttribute("aria-hidden", "true");
    expect(gridBackdrop).toHaveClass("pointer-events-none", "overflow-hidden");
    expect(gridBackdrop?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();
  });

  it("supports Tier 2 accent-wash framing without a 3-segment accent bar and Landing band framing without background fill", () => {
    const { container } = render(
      <>
        <DraftingFrame data-testid="tier2-focal" tone="accent-wash">
          <p>Next Step</p>
        </DraftingFrame>
        <DraftingFrame
          as="figure"
          borderVariant="band"
          data-testid="landing-band"
          tone="transparent"
        >
          <p>Hero diagram</p>
        </DraftingFrame>
        <DraftingFrame data-testid="unmarked" registrationMarks={false}>
          <p>Plain frame</p>
        </DraftingFrame>
      </>,
    );

    const tier2 = screen.getByTestId("tier2-focal");
    expect(tier2).toHaveClass("bg-accent-wash", "border-accent-border", "rounded-md", "border");
    expect(tier2.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(4);
    expect(tier2.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();

    const band = screen.getByTestId("landing-band");
    expect(band.tagName).toBe("FIGURE");
    expect(band).toHaveClass("border-rule", "border-y");
    expect(band).not.toHaveClass("bg-paper", "rounded-md");
    expect(band.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(4);

    const unmarked = screen.getByTestId("unmarked");
    expect(unmarked.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    expect(container.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(8);
  });

  it("renders animated milestone entrance safely under LazyMotion strict in normal and reduced-motion modes", () => {
    const { rerender } = render(
      <MotionConfig reducedMotion="never">
        <LazyMotion features={domMax} strict>
          <DraftingFrame accentRule animate as="section" aria-label="Path completion recap">
            <p>Path complete</p>
          </DraftingFrame>
        </LazyMotion>
      </MotionConfig>,
    );

    expect(screen.getByRole("region", { name: "Path completion recap" })).toBeInTheDocument();
    expect(screen.getByText("Path complete")).toBeVisible();

    rerender(
      <MotionConfig reducedMotion="always">
        <LazyMotion features={domMax} strict>
          <DraftingFrame accentRule animate as="section" aria-label="Path completion recap">
            <p>Path complete</p>
          </DraftingFrame>
        </LazyMotion>
      </MotionConfig>,
    );

    expect(screen.getByRole("region", { name: "Path completion recap" })).toBeInTheDocument();
    expect(screen.getByText("Path complete")).toBeVisible();
  });

  it("exports composable RegistrationMark and AccentRuleBar helpers with strict decorative attributes", () => {
    const { container } = render(
      <div className="relative">
        <RegistrationMark className="absolute top-1 left-1" />
        <AccentRuleBar className="inset-x-4" />
      </div>,
    );

    const mark = container.querySelector('svg[data-slot="registration-mark"]');
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveClass("pointer-events-none", "top-1", "left-1");

    const bar = container.querySelector('[data-slot="accent-rule-bar"]');
    expect(bar).not.toBeNull();
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar).toHaveClass("pointer-events-none", "inset-x-4");
  });
});
