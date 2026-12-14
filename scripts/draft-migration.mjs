// Replay each release only once. A cumulative list would undo later edits to
// unrelated projects and resurrect papers deliberately removed from a draft.
const releases = [
  { version: 7, added: ["curvilinear-mediation"], removed: ["mic2025-success"] },
  { version: 8, papers: ["ai-quality-quantity", "quantum-academic-entrepreneurship"] },
  { version: 9, added: ["when-to-let-go"], papers: ["ai-quality-quantity", "ai-transferability"], other: ["cto-general-ability"] },
  { version: 10, papers: ["shadow-to-spotlight"] },
  { version: 11, papers: ["when-to-let-go"] }
];

const workflowFields = [
  "focusStage", "statusCode", "stageLabel", "statusStartedAt",
  "statusTimeline", "submissions", "writing", "archived", "updatedAt", "manualUpdatedAt",
  "lastActionAt", "currentVenue", "venueSummary", "nextAction", "nextActionAuto", "nextDue"
];

// Preserve private annotations. The published note can extend an earlier
// entry. Compare with the previous public snapshot before merging.
function syncWorkflow(local, source, from, releaseDay, base) {
  const result = { ...local };
  for (const key of workflowFields) {
    if (key in source) result[key] = source[key];
    else delete result[key];
  }
  if (local.notes == null || local.notes === base?.notes || (local.notes && source.notes?.startsWith(local.notes))) {
    result.notes = source.notes;
  }
  const customAction = base ? local.nextAction !== base.nextAction : local.updatedAt > source.updatedAt;
  if (customAction && local.nextAction != null && (!local.nextActionAuto || local.nextAction !== local.nextActionAuto)) {
    result.nextAction = local.nextAction;
    delete result.nextActionAuto;
  }
  if (releaseDay && local.nextDue > releaseDay && !source.nextDue) result.nextDue = local.nextDue;
  if (from < 11 && local.id === "when-to-let-go") {
    result.title = source.title;
    result.shortCode = source.shortCode;
  }
  if (from < 11 || local.progress == null) result.progress = source.progress;
  return result;
}

export function mergePublishedFields(draft, published, previous) {
  const from = Number(draft.meta?.version || 0);
  const to = Number(published.meta.version);
  if (from >= to) return draft;
  const upgrades = releases.filter(({ version }) => from < version && version <= to);
  const papersToSync = new Set([...upgrades.flatMap(r => r.papers || []), ...(published.meta.statusSyncPaperIds || [])]);
  const otherToSync = new Set([...upgrades.flatMap(r => r.other || []), ...(published.meta.otherStatusSyncProjectIds || [])]);
  const added = new Set(upgrades.flatMap(r => r.added || []));
  const removed = new Set(upgrades.flatMap(r => r.removed || []));
  for (const id of published.meta.addedPaperIds || []) {
    if (!releases.some(r => r.added?.includes(id))) added.add(id);
  }
  for (const id of published.meta.removedPaperIds || []) {
    if (!releases.some(r => r.removed?.includes(id))) removed.add(id);
  }

  const baseline = new Map(previous?.meta.version === from ? previous.papers.map(p => [p.id, p]) : []);
  const sources = new Map(published.papers.map(p => [p.id, p]));
  const papers = draft.papers.filter(p => !removed.has(p.id)).map(local => {
    added.delete(local.id);
    const source = sources.get(local.id);
    if (!source) return local;
    if (from < 7 && source.archived) {
      return { ...local, title: source.title, authors: source.authors, archived: true, publication: source.publication,
        links: source.links, currentVenue: source.currentVenue, venueSummary: source.venueSummary, nextAction: "" };
    }
    return papersToSync.has(local.id) ? syncWorkflow(local, source, from, published.meta.manualUpdatedAt, baseline.get(local.id)) : local;
  });
  for (const id of added) {
    if (sources.has(id) && !removed.has(id)) papers.push(sources.get(id));
  }

  const collaborations = new Map((published.otherProjects || []).map(p => [p.id, p]));
  const otherProjects = (draft.otherProjects || []).map(local => {
    const source = collaborations.get(local.id);
    collaborations.delete(local.id);
    if (!source) return local;
    if (from < 7 && source.archived) return source;
    if (!otherToSync.has(local.id)) return local;
    return { ...source, ...local, status: source.status, venue: source.venue, citation: source.citation, updatedAt: source.updatedAt };
  });
  if (from < 7 || !draft.otherProjects) otherProjects.push(...collaborations.values());

  return structuredClone({ ...draft, meta: { ...draft.meta, ...published.meta }, papers, otherProjects });
}
