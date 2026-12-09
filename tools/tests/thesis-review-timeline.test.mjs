import assert from "node:assert/strict";
import test from "node:test";
import { buildThesisReviewTimeline } from "../../packages/ui/src/components/Thesis/reviewTimeline.ts";

const thesis = {
  groupId: "example-research-group",
  submittedAt: "2026-12-09T03:00:00Z",
};

test("Scheduled is current even when the response has no scheduled date", () => {
  const timeline = buildThesisReviewTimeline({ ...thesis, status: "Scheduled" });

  assert.deepEqual(timeline.map(({ label }) => label), ["Pending", "Under Review", "Scheduled", "Approved", "Published"]);
  assert.deepEqual(timeline.map(({ state }) => state), ["completed", "completed", "current", "upcoming", "upcoming"]);
  assert.equal(timeline[2].date, undefined);
});

test("the Scheduled milestone carries the actual defense booking", () => {
  const scheduledAt = "2026-12-10T09:30:00";
  const timeline = buildThesisReviewTimeline({ ...thesis, status: "Scheduled", scheduledAt, scheduledVenue: "Room 201" });
  assert.deepEqual(timeline.find((step) => step.state === "current"), {
    status: "Scheduled", label: "Scheduled", state: "current", date: scheduledAt, venue: "Room 201",
  });
});

test("legacy status aliases preserve review and publication progress", () => {
  const inReview = buildThesisReviewTimeline({ ...thesis, status: "UnderReview" });
  assert.equal(inReview.find((step) => step.state === "current")?.label, "Under Review");

  const published = buildThesisReviewTimeline({ ...thesis, groupId: "", status: "Published" });
  assert.equal(published.find((step) => step.state === "current")?.label, "Published");
  assert.equal(published.find((step) => step.status === "Scheduled")?.state, "skipped");
});

test("revision or rejection does not show a stale approval as reached", () => {
  const revised = buildThesisReviewTimeline({ ...thesis, status: "For Revision", approvedAt: "2026-12-09T08:00:00Z" });
  assert.equal(revised.find((step) => step.state === "current")?.label, "Revision requested");
  const approval = revised.find((step) => step.status === "Approved");
  assert.equal(approval?.state, "upcoming");
  assert.equal(approval?.date, undefined);

  const rejected = buildThesisReviewTimeline({ ...thesis, status: "Rejected", scheduledAt: "2026-12-10T09:30:00" });
  assert.deepEqual(rejected.map(({ label }) => label), ["Pending", "Under Review", "Scheduled", "Rejected"]);
  assert.equal(rejected.at(-1)?.state, "current");
});
