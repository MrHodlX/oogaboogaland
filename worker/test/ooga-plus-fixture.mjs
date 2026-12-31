// Synthetic accounts for docs/ooga-plus.md. Inject clock into the reader under test.
// "expected" describes the future enabled policy at the exact renewal boundary.
export const membershipFixture = () => {
  const march = Date.UTC(2027, 2, 1), april = Date.UTC(2027, 3, 1), may = Date.UTC(2027, 4, 1);
  const paid = { source: "payment", offer: "monthly-v1", start: march, end: april };
  const gift = { source: "gift", start: april, end: may };
  const accounts = [
    { id: 701, name: "free", expected: { library: "free", chat: "deny" } },
    { id: 702, name: "paid", grants: [paid, { ...paid, start: april, end: may }], show: true,
      expected: { library: "plus", chat: "allow", memberSince: "2027-03" } },
    { id: 703, name: "gift", grants: [gift], show: true,
      expected: { library: "plus", chat: "allow", memberSince: "2027-04" } },
    { id: 704, name: "team", team: true, show: true, expected: { library: "plus", chat: "allow" } },
    { id: 705, name: "exception", chatDecision: 1, expected: { library: "free", chat: "allow" } },
    { id: 706, name: "denied", chatDecision: 0, team: true, grants: [gift],
      expected: { library: "plus", chat: "deny" } },
    { id: 707, name: "expired", grants: [paid], show: true, expected: { library: "free", chat: "deny" } },
    { id: 708, name: "suspended", suspended: true, grants: [gift], expected: { chat: "deny" } },
    { id: 709, name: "deleted", deleted: true, expected: { chat: "deny" } },
    { id: 710, name: "unavailable", unavailable: true, expected: { chat: "retry" } },
    { id: 711, name: "private", grants: [gift], show: false, expected: { library: "plus", chat: "allow" } },
    { id: 712, name: "rejoined", grants: [{ ...paid, start: Date.UTC(2027, 1, 1), end: march }, gift], show: true,
      expected: { library: "plus", chat: "allow", memberSince: "2027-04" } },
  ].map(row => ({ ...row, login: "zz-plus-" + row.name, grants: (row.grants || []).map(grant => ({ ...grant })) }));
  return { accounts, clock: () => april };
};
