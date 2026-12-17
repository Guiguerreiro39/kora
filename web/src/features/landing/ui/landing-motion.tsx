import { m, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { KORA_EASE_OUT } from "@/shared/ui/drafting-frame";

export { KORA_EASE_OUT };

export interface RevealBlockProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

export function RevealBlock({ children, className, delay = 0, y = 24 }: RevealBlockProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const isInView = useInView(ref, { once: true, amount: 0.14 });
  const [armed, setArmed] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);

  React.useEffect(() => {
    if (shouldReduceMotion) {
      setArmed(false);
      return;
    }

    const element = ref.current;
    if (!element) {
      return;
    }

    if (element.getBoundingClientRect().top > window.innerHeight * 0.92) {
      setArmed(true);
    }
  }, [shouldReduceMotion]);

  React.useEffect(() => {
    if (isInView) {
      setRevealed(true);
    }
  }, [isInView]);

  React.useEffect(() => {
    if (!armed || revealed || shouldReduceMotion) {
      return;
    }

    const checkPosition = () => {
      const element = ref.current;
      if (!element) {
        return;
      }
      if (element.getBoundingClientRect().top <= window.innerHeight * 0.95) {
        setRevealed(true);
      }
    };

    checkPosition();
    window.addEventListener("scroll", checkPosition, { passive: true });
    window.addEventListener("resize", checkPosition, { passive: true });
    return () => {
      window.removeEventListener("scroll", checkPosition);
      window.removeEventListener("resize", checkPosition);
    };
  }, [armed, revealed, shouldReduceMotion]);

  const hidden = armed && !revealed && !shouldReduceMotion;

  return (
    <m.div
      ref={ref}
      animate={hidden ? { opacity: 0, y } : { opacity: 1, y: 0 }}
      className={className}
      initial={false}
      transition={
        shouldReduceMotion || hidden
          ? { duration: 0 }
          : { duration: 0.56, delay, ease: KORA_EASE_OUT }
      }
    >
      {children}
    </m.div>
  );
}

export interface ParallaxLayerProps {
  children: React.ReactNode;
  className?: string;
  offset?: number;
}

function ParallaxLayerActive({
  children,
  className,
  offset,
}: {
  children: React.ReactNode;
  className?: string;
  offset: number;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [offset, -offset]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <m.div className="relative h-full w-full will-change-transform" style={{ y }}>
        {children}
      </m.div>
    </div>
  );
}

export function ParallaxLayer({ children, className, offset = 32 }: ParallaxLayerProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  if (shouldReduceMotion) {
    return <div className={cn("relative", className)}>{children}</div>;
  }

  return (
    <ParallaxLayerActive className={className} offset={offset}>
      {children}
    </ParallaxLayerActive>
  );
}

function HeroParallaxBackdropActive() {
  const { scrollY } = useScroll();
  const glowY = useTransform(scrollY, [0, 900], [0, 60]);
  const gridY = useTransform(scrollY, [0, 900], [0, 110]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[920px] overflow-hidden"
    >
      <m.div
        className="kora-landing-hero-bg absolute -inset-y-16 inset-x-0 will-change-transform"
        style={{ y: glowY }}
      />
      <m.div
        className="kora-drafting-grid absolute -inset-y-36 inset-x-0 will-change-transform"
        style={{ y: gridY }}
      />
    </div>
  );
}

export function HeroParallaxBackdrop() {
  const shouldReduceMotion = Boolean(useReducedMotion());

  if (shouldReduceMotion) {
    return (
      <div
        aria-hidden="true"
        className="kora-landing-hero-bg pointer-events-none absolute inset-x-0 top-0 z-0 h-[920px] overflow-hidden"
      >
        <div className="kora-drafting-grid absolute inset-0" />
      </div>
    );
  }

  return <HeroParallaxBackdropActive />;
}
