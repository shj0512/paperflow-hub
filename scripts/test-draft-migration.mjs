import assert from "node:assert/strict";
import { mergePublishedFields } from "./draft-migration.mjs";

const targetIds = ["sample-a", "sample-b", "sample-c"];
const published = {
  meta: {
    version: 12, manualUpdatedAt: "2026-10-10",
    statusSyncPaperIds: targetIds, otherStatusSyncProjectIds: [],
    addedPaperIds: ["curvilinear-mediation", "when-to-let-go"],
    removedPaperIds: ["mic2025-success"]
  },
  papers: [
    { id: targetIds[0], focusStage: "submission", statusCode: "submitted", currentVenue: "Venue A",
      statusStartedAt: "2026-10-10", nextAction: "跟踪初审", nextActionAuto: "跟踪初审" },
    { id: targetIds[1], focusStage: "submission", statusCode: "rejected", currentVenue: "Venue B",
      statusStartedAt: "2026-10-09", nextAction: "准备转投", notes: "旧稿。补记。" },
    { id: targetIds[2], focusStage: "publication", statusCode: "forthcoming", currentVenue: "Venue C",
      statusStartedAt: "2026-10-08", nextAction: "跟踪校样", archived: false, progress: 95 }
  ].map(p => ({ ...p, updatedAt: p.statusStartedAt, nextDue: "", submissions: [{ journal: p.currentVenue }], statusTimeline: [{ label: "旧状态" }] })),
  otherProjects: [{ id: "cto-general-ability", status: "major_revision" }]
};
published.papers.push(
  { id: "when-to-let-go", title: "Updated title", shortCode: "Updated code", statusCode: "submitted" },
  { id: "ai-transferability", statusCode: "rejected" },
  { id: "curvilinear-mediation" },
  { id: "quantum-academic-entrepreneurship", statusCode: "forthcoming" },
  { id: "archived", archived: true, title: "Published title" }
);

const draft = {
  meta: { version: 11, localOption: true },
  papers: [
    { id: "custom", title: "Local project" },
    { id: targetIds[2], pinned: true, priority: "high", progress: 89, nextDue: "2026-10-07", nextAction: "小修", nextActionAuto: "旧行动", notes: "" },
    { id: targetIds[0], shortCode: "Local name", progress: 64, notes: "个人记录", showInAttention: false },
    { id: targetIds[1], notes: "旧稿。" },
    { id: "ai-transferability", statusCode: "under_review" },
    { id: "when-to-let-go", title: "My own title" },
    { id: "archived", title: "Edited citation", archived: true }
  ],
  otherProjects: [{ id: "cto-general-ability", status: "minor_revision" }]
};
const before = structuredClone(draft);
const migrated = mergePublishedFields(draft, published);
assert.deepEqual(draft, before);
assert.equal(migrated.meta.version, 12);
assert.equal(migrated.meta.localOption, true);
assert.deepEqual(migrated.papers.map(p => p.id), draft.papers.map(p => p.id), "Preserve order and intentional deletions");
assert.deepEqual(migrated.otherProjects, draft.otherProjects);
assert.deepEqual(migrated.papers.slice(4), draft.papers.slice(4), "Do not replay earlier releases");
const [, accepted, submitted, rejected] = migrated.papers;
for (const record of [submitted, rejected, accepted]) {
  const official = published.papers.find(p => p.id === record.id);
  for (const key of ["focusStage", "statusCode", "currentVenue", "statusStartedAt",
    "submissions", "statusTimeline", "nextAction", "nextActionAuto", "nextDue", "archived"]) {
    assert.deepEqual(record[key], official[key], record.id + " " + key);
  }
}
assert.equal(accepted.pinned, true);
assert.equal(accepted.progress, 89);
assert.equal(accepted.priority, "high");
assert.equal(accepted.notes, "");
assert.equal(submitted.shortCode, "Local name");
assert.equal(submitted.showInAttention, false);
assert.equal(submitted.progress, 64);
assert.equal(submitted.notes, "个人记录");
assert.equal(rejected.notes, "旧稿。补记。");
submitted.submissions[0].journal = "Local edit";
assert.equal(published.papers[0].submissions[0].journal, "Venue A");
assert.deepEqual(mergePublishedFields(migrated, published), migrated, "Same-version drafts are authoritative");
const custom = structuredClone(draft);
Object.assign(custom.papers[2], { nextAction: "整理文件", updatedAt:"2026-10-12", nextDue: "2026-12-18" });
const customProject = mergePublishedFields(custom, published).papers[2];
assert.equal(customProject.statusCode, "submitted");
assert.equal(customProject.nextAction, "整理文件");
assert.equal(customProject.nextDue, "2026-12-18");
assert.equal(customProject.nextActionAuto, undefined);

const old = structuredClone(draft);
old.meta.version = 6;
old.papers.push({ id: "mic2025-success" }, { id: "quantum-academic-entrepreneurship" });
const legacy = mergePublishedFields(old, published);
const byId = new Map(legacy.papers.map(p => [p.id, p]));
assert.equal(byId.size, legacy.papers.length);
assert.equal(byId.has("mic2025-success"), false);
assert.equal(byId.has("curvilinear-mediation"), true);
assert.equal(byId.get("archived").title, "Published title");
assert.equal(byId.get("quantum-academic-entrepreneurship").statusCode, "forthcoming");
assert.equal(byId.get("ai-transferability").statusCode, "rejected");
assert.equal(byId.get("when-to-let-go").title, "Updated title");
assert.equal(legacy.otherProjects[0].status, "major_revision");
console.log("Draft migration passed for legacy and v11 drafts, local settings, metadata, status dates and idempotency.");
