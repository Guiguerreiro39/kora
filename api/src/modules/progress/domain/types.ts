import type { BadgeDef, BadgeId, BadgeRule, PhaseId, Resource, StepId } from "./roadmap";

export interface Completion {
  stepId: StepId;
  completedAt: Date;
}

export type ResourceView = Resource & { domain: string };

export interface StepView {
  id: StepId;
  number: number;
  title: string;
  xp: number;
  resources: ResourceView[];
  completedAt: string | null;
}

export interface PhaseView {
  id: PhaseId;
  number: number;
  title: string;
  months: string;
  xpTotal: number;
  done: number;
  total: number;
  isCurrent: boolean;
  steps: StepView[];
}

export interface ProgressTotals {
  xp: number;
  done: number;
  total: number;
}

export interface CurrentStep {
  phaseId: PhaseId;
  stepId: StepId;
}

export interface StreakWeek {
  weekStart: string;
  counted: boolean;
}

export interface StreakView {
  current: number;
  longest: number;
  thisWeekCounted: boolean;
  weekClosesAt: string;
  weeks: StreakWeek[];
}

export interface BadgeProgress {
  done: number;
  total: number;
}

export interface BadgeView {
  id: BadgeId;
  name: string;
  description: string;
  glyph: BadgeDef["glyph"];
  rule: BadgeRule;
  ruleLabel: string;
  earnedAt: string | null;
  progress: BadgeProgress | null;
}

export interface ProgressView {
  phases: PhaseView[];
  totals: ProgressTotals;
  current: CurrentStep | null;
  streak: StreakView;
  badges: BadgeView[];
}
