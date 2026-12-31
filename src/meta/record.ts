/** The records there are for the player at home. What is on each of them is in ui/records.ts. */
export const RECORD_IDS = ['nightShift'] as const;
export type RecordId = (typeof RECORD_IDS)[number];

/** Null for whatever is none of them. */
export const toRecord = (value: unknown): RecordId | null => RECORD_IDS.find((id) => id === value) ?? null;
