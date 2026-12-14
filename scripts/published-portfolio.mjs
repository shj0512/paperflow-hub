import { release } from "../data/workflow-updates.mjs";
import { recommendNextAction } from "./action-rules.mjs";
import { buildStatusTransition, syncSubmissionThreads, resumeWriting } from "./status-engine.mjs?v=20261214-writing";

const labels = { submitted: "已投稿", rejected: "拒稿", forthcoming: "已录用（待发表）" };

function applyDecision(paper, { journal, status, date }) {
  const stage = status === "forthcoming" ? "publication" : "submission";
  const venue = stage === "publication" && paper.currentVenue ? paper.currentVenue : journal;
  const change = buildStatusTransition({
    timeline: paper.statusTimeline, previousStage: paper.focusStage, previousStatus: paper.statusCode,
    previousStartedAt: paper.statusStartedAt, previousLabel: paper.stageLabel,
    nextStage: stage, nextStatus: status, effectiveAt: date, projectStartedAt: paper.startedAt, today: release.date
  });
  if (change.changed) change.timeline.at(-1).id = `${paper.id}-${paper.statusCode}-v${release.version}`;
  const threads = structuredClone(paper.submissions || []);
  // A prior revision may have been tracked only in the status timeline.
  // Reconcile that one open thread without rewriting other journals.
  const active = threads.findLast(row => row.journal === venue && !row.statusEndedAt);
  if (stage === "publication" && active && active.status !== paper.statusCode) {
    const start = change.timeline.findIndex(row =>
      row.status === active.status && row.startedAt === active.statusStartedAt);
    if (start >= 0) {
      active.statusEndedAt = change.timeline[start].endedAt;
      for (const row of change.timeline.slice(start + 1)) {
        if (row.stage === "submission") threads.push({ journal: venue, status: row.status,
          statusStartedAt: row.startedAt, statusEndedAt: row.endedAt });
      }
    }
  }
  const nextAction = recommendNextAction(stage, status);
  const submissions = syncSubmissionThreads(paper, threads, { stage, status, venue, date });
  if (status === "rejected" && !active && paper.statusCode === "under_review") {
    submissions.at(-1).statusStartedAt = paper.statusStartedAt;
  }
  return { ...paper, focusStage: stage, statusCode: status, stageLabel: labels[status],
    statusStartedAt: date, statusTimeline: change.timeline, submissions,
    currentVenue: venue, venueSummary: `${journal} · ${labels[status]}`,
    nextAction, nextActionAuto: nextAction, nextDue: "", archived: false,
    updatedAt: date, manualUpdatedAt: date, lastActionAt: date,
    writing: paper.writing.map(step => ({ ...step, status: "done" })),
    notes: [paper.notes, `${date} ${journal} · ${labels[status]}`].filter(Boolean).join("\n")
  };
}

function applyRelease(snapshot) {
  if (Number(snapshot.meta.version) !== release.from) return snapshot;
  const updates = new Map(release.updates.map(item => [item.id, item]));
  const papers = snapshot.papers.map(paper => {
    const update = updates.get(paper.id);
    return update ? applyDecision(paper, update) : paper;
  });
  return { ...snapshot, papers, meta: { ...snapshot.meta, version: release.version,
    manualUpdatedAt: release.date, lastUpdated: release.date, statusSyncPaperIds: [...updates.keys()],
    otherStatusSyncProjectIds: [] } };
}

export function publishedPortfolio(snapshot) {
  const published = applyRelease(snapshot);
  return { ...published, papers: published.papers.map(paper => resumeWriting(paper)) };
}
