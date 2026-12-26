export const TABLE_CAPACITY = 10;
export const TABLE_NUMBERS = Array.from({ length: 15 }, (_, index) => index + 1);
export const SEAT_LETTERS = "abcdefghij";
export const VIP_TABLES = [1, 2, 3];

const SEAT_LABEL_PATTERN = /^(1[0-5]|[1-9])([a-j])$/;

export function allowedTablesFor(allocationType: "vip" | "regular") {
  return allocationType === "vip"
    ? VIP_TABLES
    : TABLE_NUMBERS.filter((tableNumber) => !VIP_TABLES.includes(tableNumber));
}

export function allocationForTable(tableNumber: number): "vip" | "regular" {
  return VIP_TABLES.includes(tableNumber) ? "vip" : "regular";
}

export function parseSeatLabel(label: string) {
  const match = SEAT_LABEL_PATTERN.exec(label);
  if (!match) return null;
  return { tableNumber: Number(match[1]), letter: match[2] };
}

export function readSeatCounts(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("The Firestore table allocator data is invalid.");
  }
  const record = value as Record<string, unknown>;
  const seatCounts: Record<string, number> = {};
  for (const tableNumber of TABLE_NUMBERS) {
    const count = record[String(tableNumber)];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > TABLE_CAPACITY) {
      throw new Error("The Firestore table allocator data is invalid.");
    }
    seatCounts[String(tableNumber)] = count;
  }
  return seatCounts;
}
