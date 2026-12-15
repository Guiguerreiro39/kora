const HERO_PLATE_ALT =
  "Architectural ink and burnt-orange schematic linking a short Intake to branching Chapters, verified Steps, and a weekly progress Streak.";

const STUDY_RECALL_ALT =
  "Architectural ink and burnt-orange diagram showing a Step reading spine beside an isolated Tutor column and recall checkpoints.";

const COMPASS_CADENCE_ALT =
  "Architectural drafting compass and geometric ring beside calibrated ruler ticks representing steady weekly Streak cadence.";

interface HeroZoneRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const HERO_ZONES: ReadonlyArray<HeroZoneRect> = [
  { id: "intake", x: 134, y: 352, width: 170, height: 160 },
  { id: "path", x: 252, y: 256, width: 292, height: 348 },
  { id: "steps", x: 634, y: 256, width: 388, height: 276 },
  { id: "streak", x: 634, y: 538, width: 388, height: 74 },
];

export interface HeroArchitecturePlateProps {
  activeZone?: number | null;
}

export function HeroArchitecturePlate({ activeZone = null }: HeroArchitecturePlateProps) {
  return (
    <div className="relative mx-auto aspect-[12/5] w-full max-w-[860px] overflow-hidden">
      <img
        alt={HERO_PLATE_ALT}
        className="kora-art-blend-dark block h-full w-full object-cover object-center"
        decoding="async"
        fetchPriority="high"
        height={864}
        src="/illustrations/ledger-architecture-dark.webp"
        width={1152}
      />

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 192 1152 480"
      >
        {HERO_ZONES.map((zone, index) => (
          <rect
            key={zone.id}
            className="transition-opacity duration-[var(--t-ui)] ease-out motion-reduce:transition-none"
            fill="var(--accent)"
            fillOpacity={0.05}
            height={zone.height}
            opacity={activeZone === index ? 1 : 0}
            rx={3}
            stroke="var(--accent)"
            strokeDasharray="5 4"
            strokeOpacity={0.6}
            strokeWidth={1.25}
            width={zone.width}
            x={zone.x}
            y={zone.y}
          />
        ))}

        <path
          className="kora-ill-signal"
          d="M 155 432 L 736 432"
          fill="none"
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={2}
        />

        <path
          className="kora-ill-branch"
          d="M 274 432 L 347 370 L 409 432"
          fill="none"
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.8}
        />

        <circle
          className="kora-ill-node-pulse"
          cx={274}
          cy={432}
          fill="none"
          r={9}
          stroke="var(--accent)"
          strokeWidth={1.4}
          style={{ animationDelay: "0s" }}
        />
        <circle
          className="kora-ill-node-pulse"
          cx={347}
          cy={370}
          fill="none"
          r={9}
          stroke="var(--accent)"
          strokeWidth={1.4}
          style={{ animationDelay: "1.1s" }}
        />
        <circle
          className="kora-ill-node-pulse"
          cx={409}
          cy={432}
          fill="none"
          r={9}
          stroke="var(--accent)"
          strokeWidth={1.4}
          style={{ animationDelay: "2.2s" }}
        />

        <rect
          className="kora-ill-bar-sweep"
          fill="var(--accent)"
          fillOpacity={0.14}
          height={14}
          rx={2}
          stroke="var(--accent)"
          strokeWidth={1.3}
          width={35}
          x={877}
          y={551}
        />
        <rect
          className="kora-ill-bar-sweep"
          fill="var(--accent)"
          fillOpacity={0.14}
          height={14}
          rx={2}
          stroke="var(--accent)"
          strokeWidth={1.3}
          style={{ animationDelay: "0.9s" }}
          width={36}
          x={838}
          y={584}
        />
      </svg>
    </div>
  );
}

export function StudyRecallIllustration() {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden">
      <img
        alt={STUDY_RECALL_ALT}
        className="kora-art-blend-dark block h-full w-full object-contain"
        decoding="async"
        height={864}
        loading="lazy"
        src="/illustrations/ledger-study-dark.webp"
        width={1152}
      />

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        viewBox="0 0 1152 864"
      >
        <rect
          className="kora-ill-sheet-scan"
          fill="var(--accent)"
          fillOpacity={0.08}
          height={14}
          width={224}
          x={204}
          y={246}
        />
        <line
          className="kora-ill-sheet-scan"
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.6}
          x1={204}
          x2={428}
          y1={260}
          y2={260}
        />

        <line
          className="kora-ill-barrier"
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.5}
          x1={569}
          x2={569}
          y1={214}
          y2={650}
        />

        <circle
          className="kora-ill-dial-orbit"
          cx={839.5}
          cy={432}
          fill="none"
          opacity={0.75}
          r={164}
          stroke="var(--accent)"
          strokeDasharray="36 995"
          strokeLinecap="round"
          strokeWidth={1.4}
        />
        <line
          className="kora-ill-dial-sway"
          opacity={0.85}
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.8}
          x1={839.5}
          x2={839.5}
          y1={276}
          y2={298}
        />
        <circle
          className="kora-ill-node-pulse"
          cx={951}
          cy={369}
          fill="none"
          r={9}
          stroke="var(--accent)"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
}

export function CompassCadenceIllustration() {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden">
      <img
        alt={COMPASS_CADENCE_ALT}
        className="kora-art-blend-dark block h-full w-full object-contain"
        decoding="async"
        height={864}
        loading="lazy"
        src="/illustrations/ledger-compass-dark.webp"
        width={1152}
      />

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        viewBox="0 0 1152 864"
      >
        <circle
          className="kora-ill-ring-sweep"
          cx={794.5}
          cy={310.5}
          fill="none"
          opacity={0.7}
          r={115}
          stroke="var(--ink)"
          strokeLinecap="round"
          strokeWidth={2.5}
        />
        <line
          className="kora-ill-compass-orbit"
          opacity={0.85}
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.5}
          x1={794.5}
          x2={794.5}
          y1={172.5}
          y2={184.5}
        />

        <circle
          className="kora-ill-node-pulse"
          cx={364}
          cy={324}
          fill="none"
          r={8}
          stroke="var(--accent)"
          strokeWidth={1.5}
        />

        <rect
          className="kora-ill-ruler-step"
          fill="var(--accent)"
          fillOpacity={0.12}
          height={22}
          rx={2}
          stroke="var(--accent)"
          strokeWidth={1.5}
          width={18}
          x={796}
          y={456}
        />
      </svg>
    </div>
  );
}
