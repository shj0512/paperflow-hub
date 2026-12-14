function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function validateStatusDates({ timeline = [], currentStartedAt, projectStartedAt, today }) {
  if (!validDate(currentStartedAt)) throw new Error("请填写有效的状态开始日");
  if (projectStartedAt && (!validDate(projectStartedAt) || currentStartedAt < projectStartedAt)) throw new Error("状态开始日不能早于项目起始日");
  if (today && currentStartedAt > today) throw new Error("状态生效日期不能晚于今天；计划日期请填写在 Deadline");
  let previousEnd = projectStartedAt || "";
  for (const item of timeline) {
    if (!validDate(item.startedAt) || !validDate(item.endedAt)) throw new Error("历史记录需填写有效的开始日和结束日，请修正或明确删除该记录");
    if (item.startedAt > item.endedAt || item.startedAt < previousEnd || item.endedAt > currentStartedAt) throw new Error("时间线日期必须按顺序排列，且不能重叠或晚于当前状态开始日");
    previousEnd = item.endedAt;
  }
}

export function buildStatusTransition({
  timeline = [],
  previousStage,
  previousStatus,
  previousStartedAt,
  nextStage,
  nextStatus,
  effectiveAt,
  previousLabel,
  projectStartedAt,
  today,
  archivePrevious = true
}) {
  const changed = previousStage !== nextStage || previousStatus !== nextStatus;
  const currentStartedAt = effectiveAt || previousStartedAt;
  if (changed && archivePrevious && (!validDate(previousStartedAt) || currentStartedAt < previousStartedAt)) {
    throw new Error("新状态开始日不能早于当前状态开始日");
  }
  const nextTimeline = [...timeline];
  if (changed && archivePrevious) {
    nextTimeline.push({
        id: `timeline-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        stage: previousStage,
        status: previousStatus,
        label: previousLabel,
        startedAt: previousStartedAt,
        endedAt: currentStartedAt
      });
  }
  validateStatusDates({ timeline: nextTimeline, currentStartedAt, projectStartedAt, today });
  return { changed, currentStartedAt, timeline: nextTimeline };
}

// A decision can be entered from the main editor without retyping it in the
// submission history. Respect manual thread edits and closed submission cycles.
export function syncSubmissionThreads(paper, threads, { stage, status, venue, date, edited }) {
  const result = threads.map(item => ({ ...item }));
  const journal = venue.trim();
  const matches = item => item.journal.trim().toLowerCase() === journal.toLowerCase();
  const decision = stage === "publication" && status === "forthcoming";
  const next = decision ? "accepted" : status;
  if (edited || !journal || (!decision && stage !== "submission")) return result;
  const changed = stage !== paper.focusStage || status !== paper.statusCode;
  const current = result.findLast(item => matches(item) && !item.statusEndedAt);
  if (!changed && paper.currentVenue === venue) {
    if (date && date !== paper.statusStartedAt) {
      const last = result.findLast(matches);
      if (last?.status === next) {
        if (next === "rejected" && last.statusEndedAt === paper.statusStartedAt) last.statusEndedAt = date;
        else if (last.statusStartedAt === paper.statusStartedAt) {
          last.statusStartedAt = date;
        }
      }
    }
    return result;
  }
  if (current && current.status === next) return result;
  if (current && current.status !== "accepted" && current.status !== "rejected") {
    current.statusEndedAt = date;
    if (next === "rejected") {
      current.status = next;
      return result;
    }
  }
  const priorStart = paper.focusStage === "submission" && paper.currentVenue === venue && paper.statusStartedAt;
  result.push({ journal, status: next, statusStartedAt: next === "rejected" && priorStart ? priorStart : date,
    statusEndedAt: next === "rejected" ? date : "" });
  return result;
}

// Rejection closes a submission on the decision date. It never occupies an
// ongoing stage, and the former venue should not carry over to a new submission.
export function resumeWriting(paper, { edited = false } = {}) {
  if (paper.focusStage !== "submission" || paper.statusCode !== "rejected") return paper;
  const date = paper.statusStartedAt;
  const timeline = [...(paper.statusTimeline || [])];
  const submissions = (paper.submissions || []).map(row => ({ ...row }));
  const journal = (paper.currentVenue || "").trim();
  const last = timeline.at(-1);
  if (last?.status !== "rejected" || last.endedAt !== date) {
    timeline.push({ id: `${paper.id}-decision-${date}-${timeline.length}`,
      stage: "submission", status: "rejected", label: "拒稿", journal,
      startedAt: date, endedAt: date });
  }
  // Some older drafts stored only the current status. Complete an open
  // journal record without overwriting any previous closed submission.
  if (journal && !edited) {
    const row = submissions.findLast(item => item.journal?.trim().toLowerCase() === journal.toLowerCase());
    if (row && !row.statusEndedAt && row.status !== "accepted") {
      row.status = "rejected";
      row.statusEndedAt = date;
    } else if (row?.status !== "rejected" || row.statusEndedAt !== date) {
      submissions.push({ journal, status: "rejected", statusStartedAt: date, statusEndedAt: date });
    }
  }
  return { ...paper, focusStage: "writing", statusCode: "manuscript_writing", stageLabel: "文本撰写中",
    currentVenue: "", venueSummary: "", archived: false, submissions, statusTimeline: timeline,
    writing: (paper.writing || []).map(step => ({ ...step,
      status: step.key === "draft" ? "in_progress" : step.key === "format" ? "pending" : "done" }))
  };
}
