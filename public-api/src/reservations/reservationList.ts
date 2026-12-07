export type ReservationOrderBy = Array<{ createdAt: "desc" } | { id: "asc" }>;

type ReservationPageQuery<W> = {
  where: W;
  orderBy: ReservationOrderBy;
  skip: number;
  take: number;
  select?: unknown;
};

export const reservationListOrderBy = (): ReservationOrderBy => [
  { createdAt: "desc" },
  { id: "asc" },
];

export const fetchReservationPage = async <T, W>(
  client: {
    count: (args: { where: W }) => Promise<number>;
    findMany: (args: ReservationPageQuery<W>) => Promise<T[]>;
  },
  args: {
    where: W;
    skip: number;
    take: number;
    select?: unknown;
  },
): Promise<{ totalCount: number; reservations: T[] }> => {
  const [totalCount, reservations] = await Promise.all([
    client.count({ where: args.where }),
    client.findMany({
      where: args.where,
      orderBy: reservationListOrderBy(),
      skip: args.skip,
      take: args.take,
      ...(args.select !== undefined ? { select: args.select } : {}),
    }),
  ]);
  return { totalCount, reservations };
};
