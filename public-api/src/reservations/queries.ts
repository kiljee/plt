import type { Prisma } from "@prisma/client";
import { type Reservation } from "wasp/entities";
import { HttpError } from "wasp/server";
import {
  type GetReservationsForEvent,
  type GetReservationsAdmin,
  type GetReservationById,
} from "wasp/server/operations";
import {
  StatusFilter,
  type StatusFilterType,
  ReservationStatus,
  ActiveReservationStatuses,
} from "./types";
import {
  fetchReservationPage,
  reservationListOrderBy,
} from "./reservationList";

const FILTER_TO_STATUS: Record<Exclude<StatusFilterType, "ACTIVE">, string> = {
  [StatusFilter.PENDING]: ReservationStatus.PENDING,
  [StatusFilter.CONFIRMED]: ReservationStatus.CONFIRMED,
  [StatusFilter.CANCELLED]: ReservationStatus.CANCELLED,
};

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

const RESERVATION_SELECT = {
  id: true,
  status: true,
  seats: true,
  optionSelections: true,
  expectedAmount: true,
  createdAt: true,
  email: true,
  name: true,
  phone: true,
  amountPaid: true,
  followUpDueAt: true,
  followUpSentAt: true,
  extendedAt: true,
  event: {
    select: {
      id: true,
      title: true,
      date: true,
      startTime: true,
      endTime: true,
      price: true,
      currency: true,
      location: true,
    },
  },
} as const;

const checkAdmin = async (context: {
  user?: { id: string };
  entities: {
    User: {
      findUnique: (args: {
        where: { id: string };
        select: { isAdmin: true };
      }) => Promise<{ isAdmin: boolean } | null>;
    };
  };
}) => {
  if (!context.user) throw new HttpError(401);
  const user = await context.entities.User.findUnique({
    where: { id: context.user.id },
    select: { isAdmin: true },
  });
  if (!user?.isAdmin)
    throw new HttpError(403, "Samo admin može videti rezervacije.");
};

const buildStatusWhere = (
  filter: StatusFilterType,
): Prisma.ReservationWhereInput["status"] => {
  if (filter === StatusFilter.ACTIVE)
    return { in: [...ActiveReservationStatuses] };
  const status = FILTER_TO_STATUS[filter];
  return status ?? { in: [...ActiveReservationStatuses] };
};

const buildWhere = (
  args: GetReservationsAdminInput,
): Prisma.ReservationWhereInput => {
  const filter =
    (args?.statusFilter as StatusFilterType) ?? StatusFilter.ACTIVE;
  const search = (typeof args?.search === "string" ? args.search : "").trim();
  const codePrefix = search.replace(/-/g, "").toLowerCase().slice(0, 8);

  return {
    status: buildStatusWhere(filter),
    ...(args?.eventId ? { eventId: args.eventId } : {}),
    ...(search
      ? {
          OR: [
            ...(codePrefix.length >= 4
              ? [{ id: { startsWith: codePrefix } }]
              : []),
            { id: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { name: { contains: search, mode: "insensitive" as const } },
            { phone: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
};

export const getReservationsForEvent: GetReservationsForEvent<
  { eventId: string },
  Reservation[]
> = async ({ eventId }, context) => {
  await checkAdmin(context);
  return context.entities.Reservation.findMany({
    where: { eventId },
    orderBy: reservationListOrderBy(),
  });
};

export type GetReservationsAdminInput = {
  page?: number;
  pageSize?: number;
  search?: string;
  statusFilter?: StatusFilterType;
  eventId?: string;
};

export type ReservationWithEvent = {
  id: string;
  status: string;
  seats: number;
  optionSelections: string;
  expectedAmount: number | null;
  amountPaid: number | null;
  followUpDueAt: Date | null;
  followUpSentAt: Date | null;
  extendedAt: Date | null;
  createdAt: Date;
  email: string;
  name: string | null;
  phone: string | null;
  event: {
    id: string;
    title: string;
    date: Date;
    startTime: string;
    endTime: string;
    price: number;
    currency: string;
    location: string;
  };
};

export type GetReservationsAdminResult = {
  reservations: ReservationWithEvent[];
  totalCount: number;
};

export const getReservationsAdmin: GetReservationsAdmin<
  GetReservationsAdminInput,
  GetReservationsAdminResult
> = async (args, context) => {
  await checkAdmin(context);

  const page = Math.max(DEFAULT_PAGE, args?.page ?? DEFAULT_PAGE);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, args?.pageSize ?? DEFAULT_PAGE_SIZE),
  );
  const skip = (page - 1) * pageSize;
  const where = buildWhere(args);

  const { reservations, totalCount } = await fetchReservationPage<
    ReservationWithEvent,
    Prisma.ReservationWhereInput
  >(
    {
      count: (query) => context.entities.Reservation.count(query),
      findMany: (query) =>
        context.entities.Reservation.findMany({
          ...query,
          select: RESERVATION_SELECT,
        }) as Promise<ReservationWithEvent[]>,
    },
    {
      where,
      skip,
      take: pageSize,
      select: RESERVATION_SELECT,
    },
  );

  return { reservations, totalCount };
};

export const getReservationById: GetReservationById<
  { id: string },
  | (Reservation & {
      event: {
        id: string;
        title: string;
        date: Date;
        startTime: string;
        endTime: string;
        price: number;
        currency: string;
        location: string;
      };
    })
  | null
> = async ({ id }, context) => {
  await checkAdmin(context);
  const reservation = await context.entities.Reservation.findUnique({
    where: { id },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          date: true,
          startTime: true,
          endTime: true,
          price: true,
          currency: true,
          location: true,
        },
      },
    },
  });
  return reservation;
};
