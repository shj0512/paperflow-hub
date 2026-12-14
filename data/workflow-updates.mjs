// Versioned decisions are applied to the previous published snapshot only.
// A later export already includes these changes and must never replay them.
export const release = {
  from: 11, version: 12, date: "2026-12-14",
  updates: [
    { id: "ai-quality-quantity", journal: "JAIS", status: "submitted", date: "2026-12-14" },
    { id: "learning-pathways", journal: "JOM", status: "rejected", date: "2026-12-13" },
    { id: "ai-human-capital", journal: "IJOPM", status: "forthcoming", date: "2026-12-08" }
  ]
};
