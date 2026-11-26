
export type SeatStatus = "available" | "unavailable";

export type SeatLevel =
  | "Main Floor"
  | "First Balcony"
  | "Second Balcony"
  | "Ground Floor"
  | "Upper Balcony";

export type SectionName =
  | "Centre"
  | "Left Centre"
  | "Right Centre"
  | "Main Terrace Left"
  | "Main Terrace Right"
  | "First Balcony Terrace Left"
  | "First Balcony Terrace Right"
  | "Left"
  | "Right"
  | "Front"
  | "Middle"
  | "Back";

export type SeatBlock = "Left" | "Centre" | "Right" | "Terrace";

export type SeatInfo = {
  id: string;
  row: number;
  rowLabel: string;
  number: number;
  section: SectionName;
  level: SeatLevel;
  price: number;
  status: SeatStatus;
  position: [number, number, number];
  rotationY: number;
  block: SeatBlock;
  isAisleSeat: boolean;
  isFrontRow: boolean;
  isLastRow: boolean;
  viewingAngle: number;
  distanceFromStage: number;
  bookingSeatId?: number;
  zoneId?: number;
  zoneName?: string;
  priceTypeId?: number;
  priceTypeName?: string;
};

export const SECTIONS: SectionName[] = [
  "Centre",
  "Left Centre",
  "Right Centre",
  "Main Terrace Left",
  "Main Terrace Right",
  "First Balcony Terrace Left",
  "First Balcony Terrace Right",
  "Left",
  "Right",
];

export const LEVELS: SeatLevel[] = [
  "Main Floor",
  "First Balcony",
  "Second Balcony",
];

export const PUBLISHED_LEVEL_CAPACITY: Record<SeatLevel, number> = {
  "Main Floor": 1017,
  "First Balcony": 751,
  "Second Balcony": 598,
  "Ground Floor": 1017,
  "Upper Balcony": 751,
};

export const SECTION_PRICES: Record<SectionName, number> = {
  Centre: 1200,
  "Left Centre": 1050,
  "Right Centre": 1050,
  "Main Terrace Left": 800,
  "Main Terrace Right": 800,
  "First Balcony Terrace Left": 700,
  "First Balcony Terrace Right": 700,
  Left: 500,
  Right: 500,
  Front: 1200,
  Middle: 800,
  Back: 500,
};

type SectionLayout = {
  name: SectionName;
  block: SeatBlock;
  rows: number;
  capacity: number;
  xMin: number;
  xMax: number;
  startZ: number;
  rowSpacing: number;
  baseY: number;
  rowRise: number;
  curve: number;
  fanOut: number;
  rowAngle: number;
};

type LevelLayout = {
  level: SeatLevel;
  prefix: string;
  rowLabels: string[];
  sections: SectionLayout[];
};

const letters = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    String.fromCharCode(65 + index)
  );

const MAIN_ROWS = [...letters(26), "AA", "BB"];
const FIRST_ROWS = letters(15);
const SECOND_ROWS = letters(11);

const LEVEL_LAYOUTS: LevelLayout[] = [
  {
    level: "Main Floor",
    prefix: "MF",
    rowLabels: MAIN_ROWS,
    sections: [
      {
        name: "Main Terrace Left",
        block: "Terrace",
        rows: 12,
        capacity: 105,
        xMin: -14.5,
        xMax: -11.25,
        startZ: -6.8,
        rowSpacing: 0.94,
        baseY: 0.05,
        rowRise: 0.17,
        curve: 0.42,
        fanOut: 0.75,
        rowAngle: -0.20,
      },
      {
        name: "Left Centre",
        block: "Left",
        rows: 26,
        capacity: 220,
        xMin: -9.15,
        xMax: -4.35,
        startZ: -8.8,
        rowSpacing: 0.96,
        baseY: 0.05,
        rowRise: 0.17,
        curve: 0.48,
        fanOut: 0.85,
        rowAngle: -0.07,
      },
      {
        name: "Centre",
        block: "Centre",
        rows: 28,
        capacity: 367,
        xMin: -4.0,
        xMax: 4.0,
        startZ: -9.25,
        rowSpacing: 0.90,
        baseY: 0.05,
        rowRise: 0.17,
        curve: 0.52,
        fanOut: 0,
        rowAngle: 0,
      },
      {
        name: "Right Centre",
        block: "Right",
        rows: 26,
        capacity: 220,
        xMin: 4.35,
        xMax: 9.15,
        startZ: -8.8,
        rowSpacing: 0.96,
        baseY: 0.05,
        rowRise: 0.17,
        curve: 0.48,
        fanOut: 0.85,
        rowAngle: 0.07,
      },
      {
        name: "Main Terrace Right",
        block: "Terrace",
        rows: 12,
        capacity: 105,
        xMin: 11.25,
        xMax: 14.5,
        startZ: -6.8,
        rowSpacing: 0.94,
        baseY: 0.05,
        rowRise: 0.17,
        curve: 0.42,
        fanOut: 0.75,
        rowAngle: 0.20,
      },
    ],
  },
  {
    level: "First Balcony",
    prefix: "B1",
    rowLabels: FIRST_ROWS,
    sections: [
      {
        name: "First Balcony Terrace Left",
        block: "Terrace",
        rows: 11,
        capacity: 45,
        xMin: -14.25,
        xMax: -10.9,
        startZ: 1.0,
        rowSpacing: 1.02,
        baseY: 5.8,
        rowRise: 0.34,
        curve: 0.36,
        fanOut: 0.70,
        rowAngle: -0.27,
      },
      {
        name: "Left Centre",
        block: "Left",
        rows: 15,
        capacity: 190,
        xMin: -9.15,
        xMax: -4.35,
        startZ: 0.55,
        rowSpacing: 1.0,
        baseY: 5.8,
        rowRise: 0.34,
        curve: 0.38,
        fanOut: 0.65,
        rowAngle: -0.08,
      },
      {
        name: "Centre",
        block: "Centre",
        rows: 15,
        capacity: 281,
        xMin: -4.0,
        xMax: 4.0,
        startZ: 0.35,
        rowSpacing: 1.0,
        baseY: 5.8,
        rowRise: 0.34,
        curve: 0.40,
        fanOut: 0,
        rowAngle: 0,
      },
      {
        name: "Right Centre",
        block: "Right",
        rows: 15,
        capacity: 190,
        xMin: 4.35,
        xMax: 9.15,
        startZ: 0.55,
        rowSpacing: 1.0,
        baseY: 5.8,
        rowRise: 0.34,
        curve: 0.38,
        fanOut: 0.65,
        rowAngle: 0.08,
      },
      {
        name: "First Balcony Terrace Right",
        block: "Terrace",
        rows: 11,
        capacity: 45,
        xMin: 10.9,
        xMax: 14.25,
        startZ: 1.0,
        rowSpacing: 1.02,
        baseY: 5.8,
        rowRise: 0.34,
        curve: 0.36,
        fanOut: 0.70,
        rowAngle: 0.27,
      },
    ],
  },
  {
    level: "Second Balcony",
    prefix: "B2",
    rowLabels: SECOND_ROWS,
    sections: [
      {
        name: "Left",
        block: "Left",
        rows: 5,
        capacity: 59,
        xMin: -14.2,
        xMax: -10.2,
        startZ: 4.0,
        rowSpacing: 1.04,
        baseY: 10.95,
        rowRise: 0.58,
        curve: 0.28,
        fanOut: 0.45,
        rowAngle: -0.24,
      },
      {
        name: "Left Centre",
        block: "Left",
        rows: 11,
        capacity: 140,
        xMin: -9.15,
        xMax: -4.35,
        startZ: 3.6,
        rowSpacing: 1.04,
        baseY: 10.95,
        rowRise: 0.58,
        curve: 0.34,
        fanOut: 0.55,
        rowAngle: -0.08,
      },
      {
        name: "Centre",
        block: "Centre",
        rows: 11,
        capacity: 200,
        xMin: -4.0,
        xMax: 4.0,
        startZ: 3.35,
        rowSpacing: 1.04,
        baseY: 10.95,
        rowRise: 0.58,
        curve: 0.36,
        fanOut: 0,
        rowAngle: 0,
      },
      {
        name: "Right Centre",
        block: "Right",
        rows: 11,
        capacity: 140,
        xMin: 4.35,
        xMax: 9.15,
        startZ: 3.6,
        rowSpacing: 1.04,
        baseY: 10.95,
        rowRise: 0.58,
        curve: 0.34,
        fanOut: 0.55,
        rowAngle: 0.08,
      },
      {
        name: "Right",
        block: "Right",
        rows: 5,
        capacity: 59,
        xMin: 10.2,
        xMax: 14.2,
        startZ: 4.0,
        rowSpacing: 1.04,
        baseY: 10.95,
        rowRise: 0.58,
        curve: 0.28,
        fanOut: 0.45,
        rowAngle: 0.24,
      },
    ],
  },
];

const STAGE = { x: 0, z: -14 };

const normalizeLevel = (level?: SeatLevel): SeatLevel | undefined => {
  if (level === "Ground Floor") return "Main Floor";
  if (level === "Upper Balcony") return "First Balcony";
  return level;
};

const rowLabelFor = (layout: LevelLayout, index: number) =>
  layout.rowLabels[index] ?? `R${index + 1}`;

const allocateSeats = (capacity: number, rows: number) => {
  const base = Math.floor(capacity / rows);
  const remainder = capacity % rows;

  return Array.from({ length: rows }, (_, index) =>
    base + (index < remainder ? 1 : 0)
  );
};

function getPosition(
  section: SectionLayout,
  rowIndex: number,
  seatIndex: number,
  count: number,
  maxCount: number
): [number, number, number] {
  const sectionCenter = (section.xMin + section.xMax) / 2;
  const availableSpan = section.xMax - section.xMin;

  const naturalPitch =
    maxCount > 1 ? availableSpan / (maxCount - 1) : 0.58;

  const pitch = Math.max(0.48, naturalPitch);
  const centeredStart = (maxCount - count) / 2;
  const column = centeredStart + seatIndex;

  const stagger = rowIndex % 2 === 0 ? 0 : pitch * 0.12;

  const localX =
    (column - (maxCount - 1) / 2) * pitch + stagger;

  const rowProgress =
    section.rows > 1 ? rowIndex / (section.rows - 1) : 0;

  const sideDirection =
    sectionCenter < -0.5 ? -1 : sectionCenter > 0.5 ? 1 : 0;

  const rowCenterX =
    sectionCenter +
    sideDirection * section.fanOut * rowProgress;

  const angle = section.rowAngle;

  const rotatedX = localX * Math.cos(angle);
  const rotatedZ = -localX * Math.sin(angle);

  const normalizedAcross =
    availableSpan > 0
      ? Math.abs(localX) / (availableSpan / 2)
      : 0;

  const curvedRowOffset =
    section.curve * normalizedAcross * normalizedAcross;

  const x = rowCenterX + rotatedX;

  const z =
    section.startZ +
    rowIndex * section.rowSpacing +
    rotatedZ +
    curvedRowOffset;

  const y = section.baseY + rowIndex * section.rowRise;

  return [x, y, z];
}

function getSeatRotation(x: number, z: number) {
  const directionX = STAGE.x - x;
  const directionZ = STAGE.z - z;

  return Math.atan2(directionX, -directionZ);
}

function makeSeat(
  layout: LevelLayout,
  section: SectionLayout,
  rowIndex: number,
  seatIndex: number,
  count: number,
  maxCount: number
): SeatInfo {
  const position = getPosition(
    section,
    rowIndex,
    seatIndex,
    count,
    maxCount
  );

  const [x, , z] = position;

  const distance = Math.hypot(
    STAGE.x - x,
    STAGE.z - z
  );

  const rotationY = getSeatRotation(x, z);

  const viewingAngle = THREE_ANGLE_TO_DEGREES(rotationY);

  return {
    id: `${layout.prefix}-${section.name.replace(/[^A-Z]/gi, "").toUpperCase()}-${rowLabelFor(layout, rowIndex)}-${seatIndex + 1}`,
    row: rowIndex + 1,
    rowLabel: rowLabelFor(layout, rowIndex),
    number: seatIndex + 1,
    section: section.name,
    level: layout.level,
    price: SECTION_PRICES[section.name],
    status: "available",
    position,
    rotationY,
    block: section.block,
    isAisleSeat: seatIndex === 0 || seatIndex === count - 1,
    isFrontRow: rowIndex === 0,
    isLastRow: rowIndex === section.rows - 1,
    viewingAngle,
    distanceFromStage: distance,
  };
}

function THREE_ANGLE_TO_DEGREES(radians: number) {
  return (radians * 180) / Math.PI;
}

export function createSeats(): SeatInfo[] {
  const result: SeatInfo[] = [];

  LEVEL_LAYOUTS.forEach((layout) => {
    layout.sections.forEach((section) => {
      const counts = allocateSeats(section.capacity, section.rows);
      const maxCount = Math.max(...counts);

      counts.forEach((count, rowIndex) => {
        for (let seatIndex = 0; seatIndex < count; seatIndex += 1) {
          result.push(
            makeSeat(
              layout,
              section,
              rowIndex,
              seatIndex,
              count,
              maxCount
            )
          );
        }
      });
    });
  });

  return result;
}

export function getSeatById(seats: SeatInfo[], id: string) {
  return seats.find((seat) => seat.id === id);
}

export function getAvailableSeats(
  seats: SeatInfo[],
  level?: SeatLevel,
  section?: SectionName
) {
  const normalized = normalizeLevel(level);

  return seats.filter(
    (seat) =>
      seat.status === "available" &&
      (!normalized || seat.level === normalized) &&
      (!section || seat.section === section)
  );
}

export function getSectionSeatCount(
  seats: SeatInfo[],
  level: SeatLevel,
  section: SectionName
) {
  const normalized = normalizeLevel(level);

  return seats.filter(
    (seat) =>
      seat.level === normalized &&
      seat.section === section &&
      seat.status === "available"
  ).length;
}

export function getLevelSeatCount(
  seats: SeatInfo[],
  level: SeatLevel
) {
  const normalized = normalizeLevel(level);

  return seats.filter(
    (seat) => seat.level === normalized
  ).length;
}

export function getTotalAvailableSeats(seats: SeatInfo[]) {
  return seats.filter(
    (seat) => seat.status === "available"
  ).length;
}

export function getTotalUnavailableSeats(seats: SeatInfo[]) {
  return seats.filter(
    (seat) => seat.status === "unavailable"
  ).length;
}

export function getTotalSeatCount(seats: SeatInfo[]) {
  return seats.length;
}

export function getSeatPrice(section: SectionName) {
  return SECTION_PRICES[section];
}

export function getSeatsBySection(
  seats: SeatInfo[],
  section: SectionName,
  level?: SeatLevel
) {
  const normalized = normalizeLevel(level);

  return seats.filter(
    (seat) =>
      seat.section === section &&
      (!normalized || seat.level === normalized)
  );
}

export function getSeatsByLevel(
  seats: SeatInfo[],
  level: SeatLevel
) {
  const normalized = normalizeLevel(level);

  return seats.filter(
    (seat) => seat.level === normalized
  );
}

export function getLevelCapacity(level: SeatLevel) {
  return PUBLISHED_LEVEL_CAPACITY[level];
}

export function getSectionsByLevel(level: SeatLevel) {
  const normalized = normalizeLevel(level);

  const layout = LEVEL_LAYOUTS.find(
    (item) => item.level === normalized
  );

  return layout?.sections.map((section) => section.name) ?? [];
}

export function getSeatCameraPosition(
  seat: SeatInfo,
  eyeHeight = 1.32,
  rearOffset = 0.30
): [number, number, number] {
  const [x, y, z] = seat.position;

  return [
    x,
    y + eyeHeight,
    z + rearOffset,
  ];
}

export function getSeatCameraTarget(
  seat: SeatInfo
): [number, number, number] {
  const [x, , z] = seat.position;

  const target = {
    x: 0,
    y: 2.25,
    z: -14,
  };

  const distance = Math.hypot(
    target.x - x,
    target.z - z
  );

  const blend = Math.min(1, distance / 12);

  return [
    x + (target.x - x) * blend,
    target.y,
    z + (target.z - z) * blend,
  ];
}

export function getTierCameraHeight(
  seats: SeatInfo[],
  tier: SeatLevel,
  cameraZ = 12,
  eyeHeight = 1.72,
  cameraX = 0
): number {
  const normalized = normalizeLevel(tier);

  const tierSeats = seats.filter(
    (seat) => seat.level === normalized
  );

  if (!tierSeats.length) {
    const fallback =
      normalized === "Second Balcony"
        ? 10.95
        : normalized === "First Balcony"
          ? 5.8
          : 0.05;

    return fallback + eyeHeight;
  }

  const rows = new Map<
    string,
    { z: number; y: number; n: number }
  >();

  tierSeats.forEach((seat) => {
    const key = `${seat.section}|${seat.rowLabel}`;

    const item = rows.get(key) ?? {
      z: 0,
      y: 0,
      n: 0,
    };

    item.z += seat.position[2];
    item.y += seat.position[1];
    item.n += 1;

    rows.set(key, item);
  });

  const rowValues = Array.from(rows.values())
    .map((item) => ({
      z: item.z / item.n,
      y: item.y / item.n,
    }))
    .sort((a, b) => a.z - b.z);

  let deckY = rowValues[0].y;

  if (cameraZ >= rowValues[rowValues.length - 1].z) {
    deckY = rowValues[rowValues.length - 1].y;
  } else if (cameraZ > rowValues[0].z) {
    const upperIndex = rowValues.findIndex(
      (row) => row.z >= cameraZ
    );

    const lower = rowValues[Math.max(0, upperIndex - 1)];
    const upper = rowValues[upperIndex];

    const t =
      (cameraZ - lower.z) /
      Math.max(0.001, upper.z - lower.z);

    deckY = lower.y + (upper.y - lower.y) * t;
  }

  const nearest = tierSeats.reduce(
    (best, seat) => {
      const score =
        Math.abs(seat.position[2] - cameraZ) +
        Math.abs(seat.position[0] - cameraX) * 0.2;

      return score < best.score
        ? { seat, score }
        : best;
    },
    {
      seat: tierSeats[0],
      score: Number.POSITIVE_INFINITY,
    }
  );

  return (
    Math.max(deckY, nearest.seat.position[1] - 0.12) +
    eyeHeight
  );
}
