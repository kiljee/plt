import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPublicEventWhere,
  eventListOrderBy,
  fetchOrderedEventPage,
  type SortDirection,
} from "../src/events/eventList.ts";
import {
  fetchReservationPage,
  reservationListOrderBy,
} from "../src/reservations/reservationList.ts";

const PAGE_SIZE = 12;
const ACTIVE = "ACTIVE";
const TODAY = new Date("2026-12-01T00:00:00.000Z");

type OrderItem = Record<string, "asc" | "desc">;

type ListRow = {
  id: string;
  date: Date;
  startTime: string;
  status: string;
  location: string;
};

type ReservationRow = {
  id: string;
  createdAt: Date;
};

const sortable = (value: unknown): number | string => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return String(value);
};

const createUnstableClient = <T extends { id: string }, W>(
  rows: T[],
  matches: (row: T, where: W) => boolean,
) => {
  const tieOf = new Map(rows.map((row, index) => [row.id, index]));
  const orders: OrderItem[][] = [];
  const wherePairs: Array<{ count: W; list?: W }> = [];
  let queryIndex = 0;

  const compare = (
    left: T,
    right: T,
    orderBy: OrderItem[],
    tieSign: number,
  ) => {
    for (const item of orderBy) {
      const field = Object.keys(item)[0];
      if (!field) continue;
      const direction = item[field] === "desc" ? -1 : 1;
      const leftValue = sortable((left as Record<string, unknown>)[field]);
      const rightValue = sortable((right as Record<string, unknown>)[field]);
      if (leftValue < rightValue) return -1 * direction;
      if (leftValue > rightValue) return 1 * direction;
    }
    const leftTie = tieOf.get(left.id) ?? 0;
    const rightTie = tieOf.get(right.id) ?? 0;
    if (leftTie < rightTie) return tieSign;
    if (leftTie > rightTie) return -tieSign;
    return 0;
  };

  return {
    orders,
    wherePairs,
    count: async ({ where }: { where: W }) => {
      wherePairs.push({ count: where });
      return rows.filter((row) => matches(row, where)).length;
    },
    findMany: async (args: {
      where: W;
      orderBy: OrderItem[];
      skip: number;
      take: number;
    }) => {
      const pair = wherePairs[wherePairs.length - 1];
      if (pair) pair.list = args.where;
      orders.push(args.orderBy);
      queryIndex += 1;
      const tieSign = queryIndex % 2 === 0 ? 1 : -1;
      return rows
        .filter((row) => matches(row, args.where))
        .slice()
        .sort((left, right) => compare(left, right, args.orderBy, tieSign))
        .slice(args.skip, args.skip + args.take);
    },
    compare,
  };
};

const matchesPublic = (
  row: ListRow,
  where: { status: string; location?: string; date: { gte: Date; lt?: Date } },
) => {
  if (row.status !== where.status) return false;
  if (where.location && row.location !== where.location) return false;
  if (row.date.getTime() < where.date.gte.getTime()) return false;
  if (where.date.lt && row.date.getTime() >= where.date.lt.getTime())
    return false;
  return true;
};

const buildBoundaryEvents = (): ListRow[] => {
  const rows: ListRow[] = [];
  for (let hour = 1; hour <= 11; hour += 1) {
    rows.push({
      id: `early-${String(hour).padStart(2, "0")}`,
      date: TODAY,
      startTime: `${String(hour).padStart(2, "0")}:00`,
      status: ACTIVE,
      location: "BELGRADE",
    });
  }
  rows.push(
    {
      id: "tie-b",
      date: new Date("2026-12-27T00:00:00.000Z"),
      startTime: "12:00",
      status: ACTIVE,
      location: "BELGRADE",
    },
    {
      id: "tie-a",
      date: new Date("2026-12-27T00:00:00.000Z"),
      startTime: "12:00",
      status: ACTIVE,
      location: "BELGRADE",
    },
    {
      id: "later",
      date: new Date("2026-12-28T00:00:00.000Z"),
      startTime: "09:00",
      status: ACTIVE,
      location: "BELGRADE",
    },
    {
      id: "inactive-same-start",
      date: new Date("2026-12-27T00:00:00.000Z"),
      startTime: "12:00",
      status: "INACTIVE",
      location: "BELGRADE",
    },
    {
      id: "past",
      date: new Date("2025-01-01T00:00:00.000Z"),
      startTime: "12:00",
      status: ACTIVE,
      location: "BELGRADE",
    },
    {
      id: "novi-sad-same-start",
      date: new Date("2026-12-27T00:00:00.000Z"),
      startTime: "12:00",
      status: ACTIVE,
      location: "NOVI_SAD",
    },
  );
  return rows;
};

const walkEventPages = async (
  client: ReturnType<
    typeof createUnstableClient<
      ListRow,
      ReturnType<typeof buildPublicEventWhere>
    >
  >,
  where: ReturnType<typeof buildPublicEventWhere>,
  direction: SortDirection,
) => {
  const ids: string[] = [];
  let totalCount = 0;
  for (let page = 1; page < 10; page += 1) {
    const result = await fetchOrderedEventPage(client, {
      where,
      direction,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    totalCount = result.totalCount;
    ids.push(...result.events.map((event) => event.id));
    if (ids.length >= totalCount) break;
  }
  return { ids, totalCount };
};

test("public event pages keep every id once when two workshops share a start time on the page boundary", async () => {
  const rows = buildBoundaryEvents();
  const client = createUnstableClient(rows, matchesPublic);
  const where = buildPublicEventWhere({
    status: ACTIVE,
    location: "BELGRADE",
    rangeStart: TODAY,
  });

  const { ids, totalCount } = await walkEventPages(client, where, "asc");
  const expected = rows
    .filter((row) => matchesPublic(row, where))
    .slice()
    .sort((left, right) =>
      client.compare(left, right, eventListOrderBy("asc"), 0),
    )
    .map((row) => row.id);

  assert.equal(totalCount, expected.length);
  assert.ok(expected.length > PAGE_SIZE);
  assert.deepEqual(ids, expected);
  assert.equal(new Set(ids).size, totalCount);
  assert.equal(ids.length, totalCount);
  assert.equal(expected[PAGE_SIZE - 1], "tie-a");
  assert.equal(expected[PAGE_SIZE], "tie-b");
  assert.equal(client.orders.length >= 2, true);
  for (const orderBy of client.orders) {
    assert.deepEqual(orderBy, eventListOrderBy("asc"));
  }
  for (const pair of client.wherePairs) {
    assert.equal(pair.list, pair.count);
    assert.equal(pair.count.status, ACTIVE);
    assert.equal(pair.count.location, "BELGRADE");
    assert.equal(pair.count.date.gte.getTime(), TODAY.getTime());
    assert.equal(pair.count.date.lt, undefined);
  }
  assert.equal(ids.includes("novi-sad-same-start"), false);
  assert.equal(ids.includes("inactive-same-start"), false);
  assert.equal(ids.includes("past"), false);
});

test("public list without a location filter uses the same where for count and pages", async () => {
  const rows = buildBoundaryEvents();
  const client = createUnstableClient(rows, matchesPublic);
  const where = buildPublicEventWhere({
    status: ACTIVE,
    rangeStart: TODAY,
  });

  const { ids, totalCount } = await walkEventPages(client, where, "asc");
  const expectedCount = rows.filter((row) => matchesPublic(row, where)).length;

  assert.equal(totalCount, expectedCount);
  assert.equal(ids.length, totalCount);
  assert.equal(new Set(ids).size, totalCount);
  assert.equal(ids.includes("novi-sad-same-start"), true);
  for (const pair of client.wherePairs) {
    assert.equal(pair.list, pair.count);
    assert.equal(pair.count.location, undefined);
  }
});

test("admin event pages stay stable for both date directions", async () => {
  const rows = buildBoundaryEvents();
  for (const direction of ["asc", "desc"] as const) {
    const client = createUnstableClient(
      rows,
      (row, where: { status?: string }) => {
        if (where.status && row.status !== where.status) return false;
        return true;
      },
    );
    const where = { status: ACTIVE };
    const ids: string[] = [];
    let totalCount = 0;
    for (let page = 1; page < 10; page += 1) {
      const result = await fetchOrderedEventPage(client, {
        where,
        direction,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      });
      totalCount = result.totalCount;
      ids.push(...result.events.map((event) => event.id));
      if (ids.length >= totalCount) break;
    }
    const expected = rows
      .filter((row) => row.status === ACTIVE)
      .slice()
      .sort((left, right) =>
        client.compare(left, right, eventListOrderBy(direction), 0),
      )
      .map((row) => row.id);

    assert.deepEqual(ids, expected);
    assert.equal(ids.length, totalCount);
    assert.equal(new Set(ids).size, totalCount);
    for (const orderBy of client.orders) {
      assert.deepEqual(orderBy, eventListOrderBy(direction));
    }
  }
});

test("reservation pages keep every id once when createdAt ties fall on the page boundary", async () => {
  const base = new Date("2026-12-01T12:00:00.000Z").getTime();
  const rows: ReservationRow[] = [];
  for (let index = 0; index < 11; index += 1) {
    rows.push({
      id: `new-${String(index).padStart(2, "0")}`,
      createdAt: new Date(base + (20 - index) * 60_000),
    });
  }
  rows.push(
    { id: "res-b", createdAt: new Date(base) },
    { id: "res-a", createdAt: new Date(base) },
    { id: "old", createdAt: new Date(base - 60_000) },
  );

  const where = { status: { in: ["PENDING", "CONFIRMED"] } };
  const client = createUnstableClient(rows, () => true);
  const ids: string[] = [];
  let totalCount = 0;
  for (let page = 1; page < 10; page += 1) {
    const result = await fetchReservationPage(client, {
      where,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    totalCount = result.totalCount;
    ids.push(...result.reservations.map((reservation) => reservation.id));
    if (ids.length >= totalCount) break;
  }

  const expected = rows
    .slice()
    .sort((left, right) =>
      client.compare(left, right, reservationListOrderBy(), 0),
    )
    .map((row) => row.id);

  assert.equal(totalCount, rows.length);
  assert.ok(rows.length > PAGE_SIZE);
  assert.deepEqual(ids, expected);
  assert.equal(new Set(ids).size, totalCount);
  assert.equal(expected[PAGE_SIZE - 1], "res-a");
  assert.equal(expected[PAGE_SIZE], "res-b");
  for (const orderBy of client.orders) {
    assert.deepEqual(orderBy, reservationListOrderBy());
  }
  for (const pair of client.wherePairs) {
    assert.equal(pair.list, pair.count);
    assert.equal(pair.count, where);
  }
});
