import { publishedPortfolio } from "./published-portfolio.mjs";
import assert from "node:assert/strict";
import { buildStatusTransition, resumeWriting } from "./status-engine.mjs";

const result = buildStatusTransition({
  timeline: [],
  previousStage: "writing",
  previousStatus: "research_question",
  previousStartedAt: "2026-08-01",
  nextStage: "writing",
  nextStatus: "data_processing",
  effectiveAt: "2026-08-04",
  previousLabel: "问题提出中"
});

assert.equal(result.changed, true);
assert.equal(result.currentStartedAt, "2026-08-04");
assert.deepEqual(
  { ...result.timeline[0], id: "stable-for-test" },
  {
    id: "stable-for-test",
    stage: "writing",
    status: "research_question",
    label: "问题提出中",
    startedAt: "2026-08-01",
    endedAt: "2026-08-04"
  }
);

console.log("Status transition archived 2026-08-01 — 2026-08-04 and started data processing on 2026-08-04.");

const base = {timeline:[],previousStage:'writing',previousStatus:'manuscript_writing',previousStartedAt:'2026-08-01',nextStage:'submission',nextStatus:'under_review',effectiveAt:'2026-08-04',projectStartedAt:'2026-01-01',today:'2026-10-08'};
const crossStage=buildStatusTransition(base);
assert.equal(crossStage.timeline.length,1);
const unchanged=buildStatusTransition({...base,timeline:crossStage.timeline,previousStage:'submission',previousStatus:'under_review',previousStartedAt:'2026-08-04'});
assert.equal(unchanged.changed,false);
assert.equal(unchanged.timeline.length,1,'Repeated save must not archive again');
assert.throws(()=>buildStatusTransition({...base,effectiveAt:'2026-07-01'}));
assert.throws(()=>buildStatusTransition({...base,effectiveAt:'2027-01-01'}));
assert.throws(()=>buildStatusTransition({...base,effectiveAt:'2026-02-30'}));
assert.throws(()=>buildStatusTransition({...base,timeline:[{startedAt:'2026-01-01',endedAt:''}]}));
assert.throws(()=>buildStatusTransition({...base,timeline:[{startedAt:'2026-01-01',endedAt:'2026-08-02'}]}));
assert.throws(()=>buildStatusTransition({...base,nextStage:'writing',nextStatus:'manuscript_writing',effectiveAt:'2025-12-01'}));
assert.equal(buildStatusTransition({...base,archivePrevious:false}).timeline.length,0,'New projects do not archive a placeholder state');
const {readFile}=await import('node:fs/promises');
const {validateStatusDates}=await import('./status-engine.mjs');
const original=JSON.parse(await readFile(new URL('../data/papers.json',import.meta.url),'utf8'));
const snapshot=structuredClone(original);
const portfolio=publishedPortfolio(original);
assert.deepEqual(original,snapshot);
assert.deepEqual(publishedPortfolio(portfolio),portfolio);
if (original.meta.version === 11) {
  const {release}=await import('../data/workflow-updates.mjs');
  const {mergePublishedFields}=await import('./draft-migration.mjs');
  assert.deepEqual(publishedPortfolio(mergePublishedFields(original,portfolio,original)),portfolio);
  for (const prior of original.papers) {
    const current=portfolio.papers.find(p=>p.id===prior.id);
    const event=release.updates.find(e=>e.id===prior.id);
    if(!event) { assert.deepEqual(current,resumeWriting(prior)); continue; }
    if (event.status === 'rejected') {
      assert.equal(current.focusStage,'writing');
      assert.equal(current.statusCode,'manuscript_writing');
      assert.equal(current.currentVenue,'');
      assert.equal(current.statusTimeline.at(-1).status,'rejected');
      assert.equal(current.statusTimeline.at(-1).journal,event.journal);
      assert.equal(current.submissions.at(-1).statusEndedAt,event.date);
    } else {
      assert.equal(current.statusCode,event.status);
      assert.ok(current.venueSummary.startsWith(event.journal));
    }
    assert.equal(current.statusStartedAt,event.date);
    assert.equal(current.statusTimeline.at(-1).endedAt,event.date);
    assert.equal(current.submissions.at(-1).status,event.status==='forthcoming'?'accepted':event.status);
    assert.equal(current.nextDue,'');
  }
}
assert.ok(portfolio.papers.every(p => p.statusCode !== 'rejected'));
for (const p of portfolio.papers) validateStatusDates({timeline:p.statusTimeline,currentStartedAt:p.statusStartedAt,projectStartedAt:p.startedAt,today:portfolio.meta.manualUpdatedAt});
console.log('Timeline: cross-stage, duplicate-save prevention, invalid/overlapping/future dates, new projects and real-data compatibility passed.');

import { syncSubmissionThreads } from "./status-engine.mjs";
const paper={focusStage:"submission",statusCode:"submitted",currentVenue:"Test",statusStartedAt:"2026-07-01"};
const threads=[{journal:"Test",status:"submitted",statusStartedAt:paper.statusStartedAt,custom:42}];
const submission={stage:"submission",status:"submitted",venue:"Test",date:"2026-08-06"};
const fixed=syncSubmissionThreads(paper,threads,submission);
assert.equal(fixed[0].statusStartedAt,submission.date);
const accepted=syncSubmissionThreads(paper,threads,{...submission,stage:"publication",status:"forthcoming"});
assert.equal(accepted.at(-1).status,"accepted");
assert.equal(accepted[0].statusEndedAt,submission.date);
const rejected=syncSubmissionThreads(paper,threads,{...submission,status:"rejected"});
assert.equal(rejected[0].status,"rejected");
assert.equal(rejected[0].custom,42);
assert.deepEqual(syncSubmissionThreads(paper,threads,{...submission,status:"rejected",edited:true}),threads);
assert.equal(syncSubmissionThreads(paper,rejected,{...submission,venue:"Other"}).length,2);
assert.equal(threads[0].status,"submitted");
const oldDraft = { id: "manuscript", ...paper, statusCode: "rejected", statusStartedAt: submission.date,
  nextAction: "客制修改", priority: "high", notes: "保留批注", progress: 52, nextDue: "2026-10-08",
  statusTimeline: [], submissions: rejected, writing: [{key:"draft",status:"done"},{key:"format",status:"done"}] };
const recovered = resumeWriting(oldDraft);
assert.equal(recovered.focusStage,"writing");
assert.equal(recovered.statusCode,"manuscript_writing");
assert.equal(recovered.currentVenue,"");
assert.equal(recovered.statusTimeline.at(-1).journal,"Test");
assert.equal(recovered.statusTimeline.at(-1).startedAt,submission.date);
assert.deepEqual(recovered.writing.map(step=>step.status),["in_progress","pending"]);
assert.deepEqual(recovered.submissions,rejected);
for (const key of ["nextAction","priority","notes","progress","nextDue"]) assert.equal(recovered[key],oldDraft[key]);
assert.deepEqual(resumeWriting(recovered),recovered);
assert.deepEqual(publishedPortfolio({meta:{version:12},papers:[oldDraft]}).papers,[recovered]);
assert.equal(oldDraft.statusTimeline.length,0);
const missingRecord=resumeWriting({...oldDraft,submissions:threads});
assert.equal(missingRecord.submissions[0].statusEndedAt,submission.date);
assert.equal(missingRecord.submissions[0].status,"rejected");
assert.deepEqual(resumeWriting({...oldDraft,submissions:threads},{edited:true}).submissions,threads);
const resubmission = syncSubmissionThreads(recovered,recovered.submissions,submission);
assert.deepEqual(resubmission.map(row=>row.status),["rejected","submitted"]);
assert.equal(resubmission[0].statusEndedAt,submission.date);
assert.equal(resubmission[1].statusEndedAt,"");
const {selectProjects} = await import("./project-order.mjs");
assert.equal(selectProjects([recovered],{query:"Test",stage:"writing"}).length,1);
assert.equal(selectProjects([recovered],{stage:"submission"}).length,0);
console.log("Rejection is a historical decision. Draft recovery, search and resubmission passed.");
await import("./test-draft-migration.mjs");
