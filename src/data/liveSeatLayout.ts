import type { BookingPriceType, BookingSeat, BookingZone } from "../services/bookingApi";
import type { SeatInfo, SeatLevel, SectionName, SeatBlock } from "./seats";

type LiveSeatRecord = {
  seat: BookingSeat;
  zone: BookingZone;
};

function getLevel(zone: BookingZone): SeatLevel | null {
  const id = Number(zone.id);
  if (id >= 858 && id <= 867) return "Main Floor";
  if (id >= 868 && id <= 872) return "First Balcony";
  if (id >= 874 && id <= 877) return "Second Balcony";

  const text = `${zone.name} ${zone.sectionName}`.toLowerCase();
  if (text.includes("second") || /\b2nd\b/.test(text)) return "Second Balcony";
  if (text.includes("first") || /\b1st\b/.test(text)) return "First Balcony";
  if (text.includes("main") || text.includes("terrace")) return "Main Floor";
  return null;
}

function getSection(x: number, minX: number, maxX: number, level: SeatLevel): SectionName {
  const span = Math.max(1, maxX - minX);
  const normalized = (x - minX) / span;

  if (normalized < 0.17) {
    return level === "First Balcony" ? "First Balcony Terrace Left" : level === "Second Balcony" ? "Left" : "Main Terrace Left";
  }
  if (normalized < 0.37) return "Left Centre";
  if (normalized <= 0.63) return "Centre";
  if (normalized <= 0.83) return "Right Centre";
  return level === "First Balcony" ? "First Balcony Terrace Right" : level === "Second Balcony" ? "Right" : "Main Terrace Right";
}

function getBlock(section: SectionName): SeatBlock {
  if (section.includes("Terrace")) return "Terrace";
  if (section === "Centre") return "Centre";
  if (section.includes("Left")) return "Left";
  return "Right";
}

function rowIndex(row: string): number {
  const normalized = row.trim().toUpperCase();
  if (/^\d+$/.test(normalized)) return Math.max(0, Number(normalized) - 1);
  if (/^[A-Z]+$/.test(normalized)) {
    let value = 0;
    for (const char of normalized) value = value * 26 + char.charCodeAt(0) - 64;
    return Math.max(0, value - 1);
  }
  return 0;
}

export function buildLiveSeatLayout(
  records: LiveSeatRecord[],
  prices: BookingPriceType[],
): SeatInfo[] {
  const uniqueRecords = Array.from(
    new Map(records.map((record) => [record.seat.seatId, record])).values(),
  );
  const byLevel = new Map<SeatLevel, LiveSeatRecord[]>();

  for (const record of uniqueRecords) {
    const level = getLevel(record.zone);
    if (!level) continue;
    const list = byLevel.get(level) ?? [];
    list.push(record);
    byLevel.set(level, list);
  }

  const result: SeatInfo[] = [];

  for (const [level, levelRecords] of byLevel) {
    if (!levelRecords.length) continue;

    const xs = levelRecords.map(({ seat }) => seat.x);
    const ys = levelRecords.map(({ seat }) => seat.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const rangeX = Math.max(1, maxX - minX);
    const rangeY = Math.max(1, maxY - minY);

    const levelBase = 0.08;
    const tierBackOffset = level === "Main Floor" ? 0 : level === "First Balcony" ? 9.0 : 18.0;
    const tierRise = level === "Main Floor" ? 7.2 : level === "First Balcony" ? 7.8 : 8.6;

    const rows = new Map<string, LiveSeatRecord[]>();
    for (const record of levelRecords) {
      const section = getSection(record.seat.x, minX, maxX, level);
      const key = `${section}|${record.seat.row}`;
      const row = rows.get(key) ?? [];
      row.push(record);
      rows.set(key, row);
    }

    const rowStats = new Map<string, { min: number; max: number }>();
    const seatXById = new Map<number, number>();

    rows.forEach((row, key) => {
      const numbers = row
        .map(({ seat }) => Number(seat.seatNumber))
        .filter(Number.isFinite);
      rowStats.set(key, {
        min: numbers.length ? Math.min(...numbers) : 0,
        max: numbers.length ? Math.max(...numbers) : 0,
      });

      const sorted = [...row].sort((a, b) => a.seat.x - b.seat.x);
      const raw = sorted.map(({ seat }) => ((seat.x - minX) / rangeX) * 41.4 - 20.7);
      const adjusted = [...raw];
      const minimumSeatPitch = 0.62;

      for (let index = 1; index < adjusted.length; index += 1) {
        adjusted[index] = Math.max(adjusted[index], adjusted[index - 1] + minimumSeatPitch);
      }

      if (adjusted.length > 1) {
        const rawCenter = (raw[0] + raw[raw.length - 1]) / 2;
        const adjustedCenter = (adjusted[0] + adjusted[adjusted.length - 1]) / 2;
        const correction = rawCenter - adjustedCenter;
        adjusted.forEach((x, index) => seatXById.set(sorted[index].seat.seatId, x + correction));
      } else if (adjusted.length === 1) {
        seatXById.set(sorted[0].seat.seatId, adjusted[0]);
      }
    });

    for (const { seat, zone } of levelRecords) {
      const section = getSection(seat.x, minX, maxX, level);
      const rowKey = `${section}|${seat.row}`;
      const rowSeats = rows.get(rowKey) ?? [];
      const stats = rowStats.get(rowKey) ?? { min: 0, max: 0 };
      const rowPosition = (maxY - seat.y) / rangeY;
      const baseX = seatXById.get(seat.seatId) ?? ((seat.x - minX) / rangeX) * 41.4 - 20.7;
      const zOnTier = rowPosition * 24.0 - 4.2;
      const trapezoidScale = 0.78 + rowPosition * 0.52;
      const x = baseX * trapezoidScale;
      const curvedZ = zOnTier + tierBackOffset + 0.48 * Math.pow(Math.abs(baseX) / 20.7, 2);
      const y = levelBase + rowPosition * tierRise;
      const number = Number.parseInt(seat.seatNumber, 10);
      const rowSeatIndex = rowSeats.findIndex((item) => item.seat.seatId === seat.seatId);
      const safeNumber = Number.isFinite(number) ? number : rowSeatIndex + 1;
      const rotationY = 0;
      const distance = Math.hypot(x, curvedZ + 15);
      const zonePriceTypes = prices.filter((price) => price.zoneId === seat.zoneId && price.enabled);
      const priceType = zonePriceTypes[0];
      const price = seat.price ?? priceType?.price ?? zone.minPrice ?? 0;

      result.push({
        id: String(seat.seatId),
        bookingSeatId: seat.seatId,
        zoneId: seat.zoneId,
        zoneName: zone.name,
        priceTypeId: priceType?.priceTypeId,
        priceTypeName: priceType?.description,
        row: rowIndex(seat.row) + 1,
        rowLabel: seat.row || "—",
        number: safeNumber,
        section,
        level,
        price,
        status: seat.status === "Available" ? "available" : "unavailable",
        position: [x, y, curvedZ],
        rotationY,
        block: getBlock(section),
        isAisleSeat: Number(seat.seatNumber) === stats.min || Number(seat.seatNumber) === stats.max,
        isFrontRow: rowPosition < 0.04,
        isLastRow: rowPosition > 0.96,
        viewingAngle: (rotationY * 180) / Math.PI,
        distanceFromStage: distance,
      });
    }
  }

  return result.sort((a, b) => {
    const order = ["Main Floor", "First Balcony", "Second Balcony"];
    return order.indexOf(a.level) - order.indexOf(b.level) ||
      a.position[2] - b.position[2] ||
      a.position[0] - b.position[0];
  });
}
