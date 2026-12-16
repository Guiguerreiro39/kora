export type DraftChapterDiffMarker = "New" | "Rewired" | "Updated";

export interface DiffableDraftResource {
  title: string;
  url: string;
  kind: string;
}

export interface DiffableDraftStep {
  title: string;
  studyBriefMarkdown?: string;
  xp: number;
  completionMode?: string;
  resources: readonly DiffableDraftResource[];
}

export interface DiffableDraftChapter {
  key: string;
  title: string;
  description?: string;
  prerequisiteKeys?: readonly string[];
  steps: readonly DiffableDraftStep[];
}

export interface DiffableDraftPath {
  title: string;
  description: string;
  chapters: readonly DiffableDraftChapter[];
}

export interface ReplacedDraftPathDiff {
  kind: "replaced";
  chapterCount: number;
  summaryText: string;
  markersByKey: Record<string, DraftChapterDiffMarker>;
  notesByKey: Record<string, string>;
}

export interface IncrementalDraftPathDiff {
  kind: "incremental";
  addedKeys: string[];
  removedTitles: string[];
  rewiredKeys: string[];
  updatedKeys: string[];
  markersByKey: Record<string, DraftChapterDiffMarker>;
  notesByKey: Record<string, string>;
  hasChapterChanges: boolean;
  pathMetadataUpdated: boolean;
}

export type DraftPathDiff = ReplacedDraftPathDiff | IncrementalDraftPathDiff;

function sortedUnique(items: readonly string[]): string[] {
  return Array.from(new Set(items)).sort((a, b) => a.localeCompare(b));
}

function stringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((value, idx) => value === b[idx]);
}

function serializeStep(step: DiffableDraftStep): string {
  return JSON.stringify({
    title: step.title.trim(),
    studyBriefMarkdown: (step.studyBriefMarkdown ?? "").trim(),
    xp: step.xp,
    completionMode: step.completionMode ?? "",
    resources: step.resources.map((r) => ({
      title: r.title.trim(),
      url: r.url.trim(),
      kind: r.kind.trim(),
    })),
  });
}

function hasChapterContentChanged(prev: DiffableDraftChapter, next: DiffableDraftChapter): boolean {
  if (prev.title.trim() !== next.title.trim()) {
    return true;
  }
  if ((prev.description ?? "").trim() !== (next.description ?? "").trim()) {
    return true;
  }
  if (prev.steps.length !== next.steps.length) {
    return true;
  }
  return prev.steps.some((step, idx) => {
    const nextStep = next.steps[idx];
    return !nextStep || serializeStep(step) !== serializeStep(nextStep);
  });
}

function describePrereqChange(
  prereqKeys: readonly string[],
  nextTitleByKey: Map<string, string>,
): string {
  if (prereqKeys.length === 0) {
    return "Prerequisites cleared · Starts unlocked";
  }
  const titles = prereqKeys.map((k) => nextTitleByKey.get(k) ?? k);
  return `Prerequisites updated · Requires ${titles.join(", ")}`;
}

function describeContentChange(prev: DiffableDraftChapter, next: DiffableDraftChapter): string {
  if (prev.title.trim() !== next.title.trim() && prev.steps.length === next.steps.length) {
    return `Renamed from “${prev.title}”`;
  }
  if (prev.steps.length !== next.steps.length) {
    return `Steps updated (${prev.steps.length} → ${next.steps.length})`;
  }
  return "Chapter Steps or details updated";
}

export function computeDraftPathDiff(
  previous: DiffableDraftPath | null | undefined,
  next: DiffableDraftPath | null | undefined,
): DraftPathDiff | null {
  if (!previous || !next) {
    return null;
  }

  const prevByKey = new Map<string, DiffableDraftChapter>();
  for (const ch of previous.chapters) {
    prevByKey.set(ch.key, ch);
  }
  const nextByKey = new Map<string, DiffableDraftChapter>();
  const nextTitleByKey = new Map<string, string>();
  for (const ch of next.chapters) {
    nextByKey.set(ch.key, ch);
    nextTitleByKey.set(ch.key, ch.title);
  }

  const overlapCount = next.chapters.filter((ch) => prevByKey.has(ch.key)).length;
  if (overlapCount === 0) {
    const count = next.chapters.length;
    return {
      kind: "replaced",
      chapterCount: count,
      summaryText: `Draft Path replaced with ${count} ${count === 1 ? "Chapter" : "Chapters"}`,
      markersByKey: {},
      notesByKey: {},
    };
  }

  const addedKeys: string[] = [];
  const rewiredKeys: string[] = [];
  const updatedKeys: string[] = [];
  const markersByKey: Record<string, DraftChapterDiffMarker> = {};
  const notesByKey: Record<string, string> = {};

  for (const nextChapter of next.chapters) {
    const nextPrereqs = nextChapter.prerequisiteKeys ?? [];
    const prevChapter = prevByKey.get(nextChapter.key);
    if (!prevChapter) {
      addedKeys.push(nextChapter.key);
      markersByKey[nextChapter.key] = "New";
      const prereqTitles = nextPrereqs.map((key) => nextTitleByKey.get(key) ?? key);
      notesByKey[nextChapter.key] =
        prereqTitles.length > 0
          ? `Added in revision · Requires ${prereqTitles.join(", ")}`
          : "Added in revision · Starts unlocked";
      continue;
    }

    const prereqsChanged = !stringArraysEqual(
      sortedUnique(prevChapter.prerequisiteKeys ?? []),
      sortedUnique(nextPrereqs),
    );
    const contentChanged = hasChapterContentChanged(prevChapter, nextChapter);

    if (prereqsChanged) {
      rewiredKeys.push(nextChapter.key);
      markersByKey[nextChapter.key] = "Rewired";
      const prereqNote = describePrereqChange(nextPrereqs, nextTitleByKey);
      notesByKey[nextChapter.key] = contentChanged
        ? `${prereqNote} (and content updated)`
        : prereqNote;
    } else if (contentChanged) {
      updatedKeys.push(nextChapter.key);
      markersByKey[nextChapter.key] = "Updated";
      notesByKey[nextChapter.key] = describeContentChange(prevChapter, nextChapter);
    }
  }

  const removedTitles = previous.chapters
    .filter((ch) => !nextByKey.has(ch.key))
    .map((ch) => ch.title);

  const pathMetadataUpdated =
    previous.title.trim() !== next.title.trim() ||
    previous.description.trim() !== next.description.trim();
  const hasChapterChanges =
    addedKeys.length > 0 ||
    removedTitles.length > 0 ||
    rewiredKeys.length > 0 ||
    updatedKeys.length > 0;

  return {
    kind: "incremental",
    addedKeys,
    removedTitles,
    rewiredKeys,
    updatedKeys,
    markersByKey,
    notesByKey,
    hasChapterChanges,
    pathMetadataUpdated,
  };
}

export function resolveSelectedChapterKeyAfterRevision(
  previousKey: string | null | undefined,
  next: DiffableDraftPath | null | undefined,
  diff: DraftPathDiff | null | undefined,
): string | null {
  if (!next || next.chapters.length === 0) {
    return null;
  }

  const nextKeys = new Set(next.chapters.map((ch) => ch.key));
  if (previousKey && nextKeys.has(previousKey)) {
    return previousKey;
  }

  if (diff?.kind === "incremental") {
    const firstAdded = diff.addedKeys.find((key) => nextKeys.has(key));
    if (firstAdded) {
      return firstAdded;
    }
  }

  const firstRoot = next.chapters.find((ch) => (ch.prerequisiteKeys ?? []).length === 0);
  if (firstRoot) {
    return firstRoot.key;
  }

  return next.chapters[0]?.key ?? null;
}
