
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export type BookingPerformance = {
  PerformanceId?: number | string;
  PerformanceCode?: string;
  PerformanceDate?: string;
  PerformanceDescription?: string;
  PerformanceShortName?: string;
  Description?: string;
  Name?: string;
  Title?: string;
  ProductionDescription?: string;
  ProductionTitle?: string;
  ProductionName?: string;
  StartDateTime?: string;
  EndDateTime?: string;
  Duration?: number | null;
  FacilityId?: number | string;
  FacilityDescription?: string;
  VenueName?: string;
  Venue?: string;
  Facility?: Record<string, unknown>;
  Production?: Record<string, unknown>;
  ZoneMapId?: number | string;
  ZoneMap?: Record<string, unknown>;
  [key: string]: unknown;
};

export type BookingZone = {
  id: number;
  name: string;
  availableCount: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  sectionName: string;
};

export type BookingPriceType = {
  priceTypeId: number;
  description: string;
  price: number;
  zoneId: number;
  enabled: boolean;
};

export type BookingSeat = {
  seatId: number;
  seatNumber: string;
  row: string;
  status: "Available" | "Unavailable";
  x: number;
  y: number;
  zoneId: number;
  price: number | null;
  sectionName: string;
};

export type BookingInitData = {
  performance: BookingPerformance | null;
  zones: BookingZone[];
  prices: BookingPriceType[];
  sessionKey: string;
};

export type CartSeatPayload = {
  seatId: number;
  priceTypeId: number;
  zoneId: number;
  section: string;
  row: string;
  seatNumber: string;
  unitPrice: number;
  priceTypeName: string;
  zoneName: string;
};

export type AddSeatsResponse = {
  success?: boolean;
  message?: string;
  cartId?: string | number;
  CartId?: string | number;
  cart?: {
    cartId?: string | number;
    CartId?: string | number;
    [key: string]: unknown;
  };
  data?: Record<string, unknown>;
  [key: string]: unknown;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function firstValue(item: UnknownRecord | null | undefined, keys: string[]): unknown {
  if (!item) return undefined;

  for (const key of keys) {
    const value = item[key];

    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }

  return undefined;
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveId(value: unknown): number | null {
  const parsed = numberValue(value);
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function nullablePrice(value: unknown): number | null {
  const parsed = numberValue(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
}

function readText(item: UnknownRecord | null | undefined, keys: string[]): string {
  const value = firstValue(item, keys);

  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }

  return "";
}

function unwrap(response: unknown): UnknownRecord {
  let data: unknown = response;

  if (isRecord(data) && "data" in data) {
    data = data.data;
  }

  for (let index = 0; index < 5; index += 1) {
    if (
      isRecord(data) &&
      "data" in data &&
      !("performance" in data) &&
      !("performanceDetails" in data) &&
      !("performances" in data) &&
      !("zoneAvailability" in data) &&
      !("zones" in data) &&
      !("pricing" in data) &&
      !("prices" in data) &&
      !("seats" in data)
    ) {
      data = data.data;
    } else {
      break;
    }
  }

  return isRecord(data) ? data : {};
}

function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  if (isRecord(value)) {
    for (const key of [
      "Items",
      "Results",
      "items",
      "results",
      "Zones",
      "Performances",
      "Seats",
      "Prices",
    ]) {
      if (Array.isArray(value[key])) return value[key] as T[];
    }
  }

  return [];
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The booking request failed. Please try again.";
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;

  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const contentType = response.headers.get("content-type") || "";
  const responseData = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      isRecord(responseData)
        ? String(responseData.message || responseData.msg || responseData.error || "")
        : typeof responseData === "string"
          ? responseData
          : "";

    throw new Error(message || `Booking request failed (${response.status}).`);
  }

  return responseData as T;
}

function getZoneId(zone: UnknownRecord): number | null {
  const value =
    firstValue(zone, [
      "ZoneId",
      "ZoneID",
      "ZoneNo",
      "ZoneNumber",
      "zoneId",
      "zoneNo",
      "id",
    ]) ??
    firstValue(isRecord(zone.Zone) ? zone.Zone : null, [
      "Id",
      "ID",
      "ZoneId",
      "ZoneID",
    ]) ??
    firstValue(
      isRecord(zone.PerformanceZone) ? zone.PerformanceZone : null,
      ["Id", "ID"]
    );

  return positiveId(value);
}

function getZoneName(zone: UnknownRecord, index: number): string {
  const value =
    firstValue(zone, [
      "ZoneDescription",
      "Description",
      "ZoneName",
      "Name",
      "AliasDescription",
      "description",
      "name",
    ]) ??
    firstValue(isRecord(zone.Zone) ? zone.Zone : null, [
      "Description",
      "ShortDescription",
      "Name",
      "AliasDescription",
    ]) ??
    firstValue(
      isRecord(zone.PerformanceZone) ? zone.PerformanceZone : null,
      ["Description", "Name"]
    );

  return value ? String(value).trim() : `Seating zone ${index + 1}`;
}

function getZoneAvailableCount(zone: UnknownRecord): number | null {
  const value = firstValue(zone, [
    "AvailableSeats",
    "AvailableCount",
    "SeatsAvailable",
    "Availability",
    "AvailableSeatCount",
    "Available",
    "availableSeats",
    "availableCount",
    "seatsAvailable",
  ]);

  if (typeof value === "boolean") return value ? null : 0;

  const count = numberValue(value);
  return count !== null && count >= 0 ? count : null;
}

function getPriceZoneId(price: UnknownRecord): number | null {
  return positiveId(
    firstValue(price, [
      "ZoneId",
      "ZoneID",
      "ZoneNo",
      "ZoneNumber",
      "zoneId",
      "zoneNo",
    ])
  );
}

function getPriceTypeId(price: UnknownRecord): number | null {
  return positiveId(
    firstValue(price, [
      "PriceTypeId",
      "PriceTypeID",
      "PriceType",
      "priceTypeId",
      "priceType",
      "Id",
      "ID",
    ])
  );
}

function getPriceAmount(item: UnknownRecord): number | null {
  return nullablePrice(
    firstValue(item, [
      "Price",
      "Amount",
      "Value",
      "price",
      "amount",
      "UnitPrice",
    ])
  );
}

function isEnabledPrice(item: UnknownRecord): boolean {
  const value = firstValue(item, [
    "Enabled",
    "IsEnabled",
    "IsActive",
    "Active",
    "enabled",
    "isEnabled",
  ]);

  if (value === false || value === 0 || value === "false") return false;
  if (value === true || value === 1 || value === "true") return true;

  return true;
}

function normalizeZone(zone: unknown, index: number): BookingZone | null {
  if (!isRecord(zone)) return null;

  const id = getZoneId(zone);
  if (id === null) return null;

  const name = getZoneName(zone, index);

  return {
    id,
    name,
    sectionName: name,
    availableCount: getZoneAvailableCount(zone),
    minPrice: nullablePrice(
      firstValue(zone, ["MinPrice", "MinimumPrice", "minPrice", "minimumPrice"])
    ),
    maxPrice: nullablePrice(
      firstValue(zone, ["MaxPrice", "MaximumPrice", "maxPrice", "maximumPrice"])
    ),
  };
}

function normalizePriceType(item: unknown): BookingPriceType | null {
  if (!isRecord(item)) return null;

  const priceTypeId = getPriceTypeId(item);
  const zoneId = getPriceZoneId(item);
  const price = getPriceAmount(item);

  if (
    !isEnabledPrice(item) ||
    priceTypeId === null ||
    zoneId === null ||
    price === null ||
    price <= 0
  ) {
    return null;
  }

  return {
    priceTypeId,
    description:
      readText(item, [
        "PriceTypeDescription",
        "Description",
        "Name",
        "PriceDescription",
        "description",
      ]) || `Price type ${priceTypeId}`,
    price,
    zoneId,
    enabled: true,
  };
}

function normalizeSeatStatus(item: UnknownRecord): "Available" | "Unavailable" {
  const statusId = numberValue(
    firstValue(item, [
      "SeatStatusId",
      "seatStatusId",
      "StatusId",
      "statusId",
    ])
  );

  if (statusId !== null) {
    return statusId === 0 ? "Available" : "Unavailable";
  }

  const availability = firstValue(item, [
    "IsAvailable",
    "isAvailable",
    "Available",
    "available",
  ]);

  if (availability === true || availability === 1 || availability === "true") {
    return "Available";
  }

  if (availability === false || availability === 0 || availability === "false") {
    return "Unavailable";
  }

  const status = String(
    firstValue(item, [
      "Status",
      "status",
      "SeatStatus",
      "seatStatus",
      "Availability",
      "availability",
    ]) ?? ""
  )
    .trim()
    .toLowerCase();

  if (["available", "open", "free"].includes(status)) {
    return "Available";
  }

  return "Unavailable";
}

function normalizeSeat(item: unknown, fallbackZoneId: number): BookingSeat | null {
  if (!isRecord(item)) return null;

  const seatId = positiveId(
    firstValue(item, ["SeatId", "SeatID", "seatId", "Id", "ID"])
  );

  const x = numberValue(
    firstValue(item, [
      "XPosition",
      "xPosition",
      "x",
      "X",
      "ScreenX",
      "screenX",
      "SeatX",
      "seatX",
    ])
  );

  const y = numberValue(
    firstValue(item, [
      "YPosition",
      "yPosition",
      "y",
      "Y",
      "ScreenY",
      "screenY",
      "SeatY",
      "seatY",
    ])
  );

  const seatNumber = firstValue(item, [
    "SeatNumber",
    "seatNumber",
    "LogicalSeatNumber",
    "Number",
    "number",
    "SeatLabel",
    "Label",
  ]);

  if (
    seatId === null ||
    x === null ||
    y === null ||
    seatNumber === undefined
  ) {
    return null;
  }

  const row = firstValue(item, [
    "SeatRow",
    "Row",
    "row",
    "RowName",
    "rowName",
    "RowLabel",
    "LogicalSeatRow",
  ]);

  const zoneId =
    getZoneId(item) ??
    fallbackZoneId;

  const section =
    readText(item, [
      "SectionDescription",
      "sectionDescription",
      "SectionName",
      "sectionName",
    ]) ||
    readText(isRecord(item.Section) ? item.Section : null, [
      "Description",
      "Name",
    ]) ||
    readText(isRecord(item.SeatSection) ? item.SeatSection : null, [
      "Description",
      "Name",
    ]) ||
    readText(isRecord(item.SubSection) ? item.SubSection : null, [
      "Description",
      "Name",
    ]);

  return {
    seatId,
    seatNumber: String(seatNumber),
    row: row === undefined ? "" : String(row),
    status: normalizeSeatStatus(item),
    x,
    y,
    zoneId,
    price: getPriceAmount(item),
    sectionName: section,
  };
}

function getSectionForZoneName(name: string): string {
  if (/\bmff\b|main\s*floor.*front|front.*main\s*floor|main\s*floor\s*(?:1|one)\b/i.test(name)) {
    return "Main Floor Front";
  }

  if (/\bmfb\b|main\s*floor.*back|back.*main\s*floor|main\s*floor\s*(?:2|two)\b/i.test(name)) {
    return "Main Floor Back";
  }

  if (/\b1st\b|first\s*balcony|first\s*balc|upper\s*balcony\s*1/i.test(name)) {
    return "First Balcony";
  }

  if (/\b2nd\b|second\s*balcony|second\s*balc|upper\s*balcony\s*2/i.test(name)) {
    return "Second Balcony";
  }

  return name;
}

export async function getPerformanceBooking(
  performanceId: string | number
): Promise<BookingInitData> {
  const id = String(performanceId).trim();

  if (!id) {
    throw new Error("Please enter a performance ID.");
  }

  const response = await request<unknown>(
    `/api/shop-booking/init?performanceId=${encodeURIComponent(id)}`
  );

  const data = unwrap(response);

  if (data.success === false) {
    throw new Error(
      String(data.message || data.msg || data.error || "Could not load performance.")
    );
  }

  let performance =
    (isRecord(data.performance) ? data.performance : null) ??
    (isRecord(data.performanceDetails) ? data.performanceDetails : null);

  if (!performance) {
    const performances = toArray<UnknownRecord>(data.performances);
    performance =
      performances.find(
        (item) => String(item.PerformanceId ?? item.performanceId ?? "") === id
      ) ?? null;
  }

  if (!performance) {
    try {
      const fallbackResponse = await request<unknown>(
        `/api/shop-booking/performances/${encodeURIComponent(id)}`
      );
      const fallbackData = unwrap(fallbackResponse);

      performance =
        (isRecord(fallbackData.performance) ? fallbackData.performance : null) ??
        (isRecord(fallbackData.performanceDetails)
          ? fallbackData.performanceDetails
          : null) ??
        (isRecord(fallbackData.data) ? fallbackData.data : null) ??
        (Object.keys(fallbackData).length ? fallbackData : null);
    } catch {
      performance = null;
    }
  }

  const rawZones = toArray<unknown>(
    data.zoneAvailability ??
      data.zones ??
      data.ZoneAvailabilities ??
      data.zoneAvailabilities
  );

  const rawPrices = toArray<unknown>(
    data.pricing ??
      data.prices ??
      data.Pricing ??
      data.Prices
  );

  const zones = rawZones
    .map(normalizeZone)
    .filter((zone): zone is BookingZone => zone !== null)
    .map((zone) => ({
      ...zone,
      sectionName: getSectionForZoneName(zone.name),
    }));

  const priceMap = new Map<string, BookingPriceType>();

  rawPrices.forEach((item) => {
    const price = normalizePriceType(item);
    if (!price) return;

    const key = `${price.zoneId}-${price.priceTypeId}`;
    if (!priceMap.has(key)) {
      priceMap.set(key, price);
    }
  });

  return {
    performance,
    zones,
    prices: Array.from(priceMap.values()),
    sessionKey: String(data.sessionKey ?? data.SessionKey ?? ""),
  };
}

export async function getPerformanceSeats(
  performanceId: string | number,
  zoneId: number
): Promise<BookingSeat[]> {
  if (!performanceId) {
    throw new Error("The performance ID is missing.");
  }

  if (!Number.isInteger(zoneId) || zoneId <= 0) {
    throw new Error("A valid seating zone is required.");
  }

  const params = new URLSearchParams({
    performanceId: String(performanceId),
    zoneIds: String(zoneId),
    zoneId: String(zoneId),
    priceTypeIds: "",
    returnNonSeats: "false",
  });

  const response = await request<unknown>(
    `/api/shop-booking/seats?${params.toString()}`
  );

  const data = unwrap(response);

  if (data.success === false) {
    throw new Error(
      String(data.message || data.msg || "Could not load seats.")
    );
  }

  const rawSeats = toArray<unknown>(
    data.seats ?? data.Seats ?? data.data ?? data
  );

  const normalized = rawSeats
    .map((item) => normalizeSeat(item, zoneId))
    .filter((seat): seat is BookingSeat => seat !== null)
    .filter((seat) => seat.zoneId === zoneId);

  if (rawSeats.length > 0 && normalized.length === 0) {
    throw new Error(
      `Tessitura returned no usable seat coordinates for zone ${zoneId}.`
    );
  }

  return Array.from(
    new Map(normalized.map((seat) => [seat.seatId, seat])).values()
  );
}

export async function addSeatsToCart(
  performanceId: string | number,
  seats: CartSeatPayload[],
  token?: string | null
): Promise<AddSeatsResponse> {
  if (!performanceId) {
    throw new Error("The performance ID is missing.");
  }

  if (!seats.length) {
    throw new Error("Select at least one seat before continuing.");
  }

  const headers: Record<string, string> = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await request<AddSeatsResponse>("/api/cart/add-seats", {
    method: "POST",
    headers,
    body: JSON.stringify({
      performanceId: Number(performanceId),
      seats: seats.map((seat) => ({
        seatId: seat.seatId,
        priceTypeId: seat.priceTypeId,
        zoneId: seat.zoneId,
        section: seat.section,
        row: seat.row,
        seatNumber: seat.seatNumber,
        unitPrice: seat.unitPrice,
        priceTypeName: seat.priceTypeName,
        zoneName: seat.zoneName,
      })),
      currency: "CAD",
    }),
  });

  if (response.success === false) {
    throw new Error(response.message || "Could not add seats to your cart.");
  }

  return response;
}

export function getCartId(response: AddSeatsResponse): string | null {
  const value =
    response.cartId ??
    response.CartId ??
    response.cart?.cartId ??
    response.cart?.CartId ??
    response.data?.cartId ??
    response.data?.CartId;

  return value === undefined || value === null ? null : String(value);
}

export function getPerformanceTitle(
  performance: BookingPerformance | null
): string {
  if (!performance) return "Selected performance";

  const production = isRecord(performance.Production)
    ? performance.Production
    : null;

  return (
    readText(performance, [
      "ProductionTitle",
      "ProductionName",
      "PerformanceDescription",
      "PerformanceShortName",
      "Title",
      "Name",
      "Description",
    ]) ||
    readText(production, ["Title", "Name", "Description"]) ||
    "Selected performance"
  );
}

export function getPerformanceVenue(
  performance: BookingPerformance | null
): string {
  if (!performance) return "";

  const facility = isRecord(performance.Facility)
    ? performance.Facility
    : null;

  return (
    readText(facility, [
      "AliasDescription",
      "Description",
      "Name",
      "FacilityName",
    ]) ||
    readText(performance, [
      "FacilityDescription",
      "VenueName",
      "Venue",
    ])
  );
}

export function getPerformanceDate(
  performance: BookingPerformance | null
): string {
  if (!performance) return "";

  return readText(performance, [
    "StartDateTime",
    "PerformanceStartDateTime",
    "PerformanceDate",
    "DateTime",
    "Date",
    "performanceDate",
    "startDateTime",
  ]);
}

export function getZonePriceTypes(
  prices: BookingPriceType[],
  zoneId: number
): BookingPriceType[] {
  return prices.filter(
    (price) => price.zoneId === zoneId && price.enabled
  );
}

export function getApiErrorMessage(error: unknown): string {
  return getErrorMessage(error);
}
