export type SortDirection = "asc" | "desc";

export type EventOrderBy = Array<
  { date: SortDirection } | { startTime: SortDirection } | { id: SortDirection }
>;

export type PublicEventWhere = {
  status: string;
  location?: string;
  date: { gte: Date; lt?: Date };
};

type EventPageQuery<W> = {
  where: W;
  orderBy: EventOrderBy;
  skip: number;
  take: number;
  select?: object;
};

export const eventListOrderBy = (direction: SortDirection): EventOrderBy => [
  { date: direction },
  { startTime: direction },
  { id: direction },
];

export const buildPublicEventWhere = (input: {
  status: string;
  location?: string;
  rangeStart: Date;
  rangeEndExclusive?: Date;
}): PublicEventWhere => ({
  status: input.status,
  ...(input.location ? { location: input.location } : {}),
  date: input.rangeEndExclusive
    ? { gte: input.rangeStart, lt: input.rangeEndExclusive }
    : { gte: input.rangeStart },
});

export const fetchOrderedEventPage = async <T, W>(
  client: {
    count: (args: { where: W }) => Promise<number>;
    findMany: (args: EventPageQuery<W>) => Promise<T[]>;
  },
  args: {
    where: W;
    direction: SortDirection;
    skip: number;
    take: number;
    select?: object;
  },
): Promise<{ totalCount: number; events: T[] }> => {
  const [totalCount, events] = await Promise.all([
    client.count({ where: args.where }),
    client.findMany({
      where: args.where,
      orderBy: eventListOrderBy(args.direction),
      skip: args.skip,
      take: args.take,
      ...(args.select ? { select: args.select } : {}),
    }),
  ]);
  return { totalCount, events };
};
