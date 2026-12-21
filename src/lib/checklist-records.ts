import type { UserRole } from "@/types/domain";

type Field = { stringValue?: string; booleanValue?: boolean; arrayValue?: { values?: Field[] } };
type Result = { found?: { name: string; fields?: Record<string, Field> } };

// Use the caller's Firebase token so Firestore enforces the same rules as the board.
export async function checklistRecords(projectId: string, token: string, uid: string, id: string) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const profile = root + "/users/" + uid;
  const chip = root + "/vehiclesFlow/" + id;
  const response = await fetch("https://firestore.googleapis.com/v1/" + root + ":batchGet", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      documents: [profile, chip],
      mask: { fieldPaths: ["active", "role", "allowedPaths", "status", "plate", "model", "clientName", "chassi", "consultantName"] },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) return { user: null, vehicle: null };
  if (!response.ok) throw Error("Firestore unavailable");
  // batchGet can return the documents in either order.
  const results: Result[] = await response.json();
  const fields = (name: string) => results.find(row => row.found?.name === name)?.found?.fields;
  const u = fields(profile);
  const v = fields(chip);
  return {
    user: u && {
      active: u.active?.booleanValue === true,
      role: u.role?.stringValue as UserRole | undefined,
      allowedPaths: u.allowedPaths ? (u.allowedPaths.arrayValue?.values ?? []).map(path => path.stringValue ?? "") : undefined,
    },
    vehicle: v && {
      status: v.status?.stringValue, plate: v.plate?.stringValue, model: v.model?.stringValue,
      clientName: v.clientName?.stringValue, chassi: v.chassi?.stringValue, consultantName: v.consultantName?.stringValue,
    },
  };
}
