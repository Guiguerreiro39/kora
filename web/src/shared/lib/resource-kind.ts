const RESOURCE_KIND_LABELS: Record<string, string> = {
  video: "Video",
  lab: "Lab",
  docs: "Docs",
  article: "Article",
  book: "Book",
  course: "Course",
};

export function formatResourceKind(kind: string | null | undefined): string | null {
  const normalized = kind?.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const mapped = RESOURCE_KIND_LABELS[normalized];
  if (mapped) {
    return mapped;
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}
