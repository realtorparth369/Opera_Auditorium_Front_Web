
import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { BookingZone } from "../services/bookingApi";

type SectionOption = {
    key: string;
    name: string;
    zones: BookingZone[];
    availableCount: number;
    minPrice: number | null;
    maxPrice: number | null;
};

type Props = {
    zones: BookingZone[];
    selectedSectionKey?: string | null;
    onSelectSection: (section: SectionOption) => void;
    onBack: () => void;
    performanceTitle?: string;
    performanceVenue?: string;
};

function getJubileeSection(zone: BookingZone): string | null {
    const id = Number(zone.id);

    if (id >= 858 && id <= 862) return "Main Floor Front";
    if (id >= 863 && id <= 867) return "Main Floor Back";
    if (id >= 868 && id <= 872) return "First Balcony";
    if (id >= 874 && id <= 877) return "Second Balcony";

    return null;
}

function getSectionName(zone: BookingZone): string {
    const jubileeSection = getJubileeSection(zone);

    if (jubileeSection) return jubileeSection;

    const sourceName = `${zone.sectionName || ""} ${zone.name || ""}`.trim();

    if (/\bsecond\s*balcony\b|\bupper\s*balcony\b|\bsb\b/i.test(sourceName)) {
        return "Second Balcony";
    }

    if (/\bfirst\s*balcony\b|\bfb\b/i.test(sourceName)) {
        return "First Balcony";
    }

    if (
        /\bmain\s*floor\b.*\bfront\b|\bfront\b.*\bmain\s*floor\b|\bmff\b/i.test(
            sourceName
        )
    ) {
        return "Main Floor Front";
    }

    if (
        /\bmain\s*floor\b.*\bback\b|\bback\b.*\bmain\s*floor\b|\bmfb\b/i.test(
            sourceName
        )
    ) {
        return "Main Floor Back";
    }

    return (
        zone.sectionName?.trim() ||
        zone.name?.trim() ||
        `Zone ${zone.id}`
    );
}

function getValidPrice(value: unknown): number | null {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    const price = Number(value);

    return Number.isFinite(price) && price >= 0 ? price : null;
}

function formatPrice(value: number | null): string {
    if (value === null) return "Price unavailable";

    return new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
        maximumFractionDigits: 2,
    }).format(value);
}

function getAvailableCount(value: unknown): number {
    const count = Number(value);

    if (!Number.isFinite(count)) return 0;

    return Math.max(0, Math.floor(count));
}

function getSectionOrder(name: string): number {
    const order = [
        "Main Floor Front",
        "Main Floor Back",
        "First Balcony",
        "Second Balcony",
    ];

    const index = order.indexOf(name);

    return index === -1 ? order.length : index;
}

export default function SectionSelector({
    zones,
    selectedSectionKey = null,
    onSelectSection,
    onBack,
    performanceTitle,
    performanceVenue,
}: Props) {
    const sections = useMemo<SectionOption[]>(() => {
        const uniqueZones = Array.from(
            new Map(
                zones
                    .filter((zone) => {
                        const id = Number(zone.id);
                        return Number.isSafeInteger(id) && id > 0;
                    })
                    .map((zone) => [Number(zone.id), zone])
            ).values()
        );

        const grouped = new Map<string, BookingZone[]>();

        uniqueZones.forEach((zone) => {
            const name = getSectionName(zone);
            const existing = grouped.get(name) ?? [];

            existing.push(zone);
            grouped.set(name, existing);
        });

        return Array.from(grouped.entries())
            .map(([name, sectionZones]) => {
                const prices = sectionZones
                    .flatMap((zone) => [
                        getValidPrice(zone.minPrice),
                        getValidPrice(zone.maxPrice),
                    ])
                    .filter(
                        (price): price is number => price !== null
                    );

                const availableCount = sectionZones.reduce(
                    (total, zone) =>
                        total + getAvailableCount(zone.availableCount),
                    0
                );

                const sortedZones = [...sectionZones].sort(
                    (a, b) => Number(a.id) - Number(b.id)
                );

                return {
                    key: sortedZones
                        .map((zone) => Number(zone.id))
                        .join("-"),
                    name,
                    zones: sortedZones,
                    availableCount,
                    minPrice: prices.length
                        ? Math.min(...prices)
                        : null,
                    maxPrice: prices.length
                        ? Math.max(...prices)
                        : null,
                };
            })
            .sort((a, b) => {
                const aOrder = getSectionOrder(a.name);
                const bOrder = getSectionOrder(b.name);

                if (aOrder !== bOrder) {
                    return aOrder - bOrder;
                }

                return a.name.localeCompare(b.name);
            });
    }, [zones]);

    const styles: Record<string, CSSProperties> = {
        page: {
            minHeight: "100%",
            width: "100%",
            boxSizing: "border-box",
            padding: "28px",
            color: "#f8f1e8",
            background:
                "radial-gradient(circle at 50% 0%, rgba(130, 83, 57, 0.2), transparent 42%), #100d12",
            fontFamily: "Inter, system-ui, sans-serif",
        },
        container: {
            width: "100%",
            maxWidth: "1080px",
            margin: "0 auto",
        },
        topBar: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "16px",
            marginBottom: "30px",
        },
        backButton: {
            border: "1px solid rgba(213, 173, 107, 0.45)",
            borderRadius: "10px",
            background: "rgba(255,255,255,0.04)",
            color: "#f5d49a",
            padding: "11px 16px",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: 600,
        },
        step: {
            color: "#c9a875",
            fontSize: "12px",
            letterSpacing: "2px",
            textTransform: "uppercase",
        },
        heading: {
            fontSize: "clamp(25px, 4vw, 38px)",
            lineHeight: 1.15,
            margin: "0 0 10px",
            fontWeight: 750,
            letterSpacing: "-0.8px",
        },
        subtitle: {
            color: "#b8aeb2",
            fontSize: "14px",
            lineHeight: 1.6,
            margin: 0,
        },
        venue: {
            color: "#d5ad6b",
            fontSize: "13px",
            marginTop: "8px",
        },
        grid: {
            display: "grid",
            gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, 230px), 1fr))",
            gap: "16px",
            marginTop: "30px",
        },
        card: {
            minHeight: "190px",
            padding: "22px",
            boxSizing: "border-box",
            borderRadius: "16px",
            border: "1px solid rgba(213, 173, 107, 0.25)",
            background:
                "linear-gradient(145deg, rgba(255,255,255,0.075), rgba(255,255,255,0.025))",
            color: "#f8f1e8",
            textAlign: "left",
            cursor: "pointer",
            transition:
                "border-color 160ms ease, transform 160ms ease, background 160ms ease",
        },
        cardSelected: {
            border: "1px solid #d5ad6b",
            background:
                "linear-gradient(145deg, rgba(150, 103, 54, 0.25), rgba(255,255,255,0.04))",
            boxShadow: "0 0 0 1px rgba(213,173,107,0.16)",
        },
        cardDisabled: {
            opacity: 0.5,
            cursor: "not-allowed",
        },
        cardTop: {
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "10px",
        },
        sectionName: {
            fontSize: "19px",
            fontWeight: 700,
            lineHeight: 1.3,
        },
        arrow: {
            color: "#d5ad6b",
            fontSize: "22px",
            lineHeight: 1,
        },
        count: {
            color: "#c7bdc0",
            fontSize: "13px",
            marginTop: "20px",
        },
        price: {
            color: "#f5d49a",
            fontSize: "15px",
            fontWeight: 650,
            marginTop: "8px",
        },
        zoneInfo: {
            color: "#8f858a",
            fontSize: "11px",
            marginTop: "12px",
        },
        empty: {
            padding: "28px",
            borderRadius: "14px",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#c7bdc0",
            background: "rgba(255,255,255,0.035)",
            marginTop: "25px",
            lineHeight: 1.6,
        },
        emptyTitle: {
            color: "#f5d49a",
            fontSize: "17px",
            fontWeight: 700,
            marginBottom: "8px",
        },
        availableLabel: {
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            color: "#8bd5a5",
            fontSize: "10px",
            fontWeight: 700,
            marginTop: "12px",
            letterSpacing: "0.7px",
        },
        unavailableLabel: {
            display: "inline-flex",
            alignItems: "center",
            color: "#a99da4",
            fontSize: "10px",
            fontWeight: 700,
            marginTop: "12px",
            letterSpacing: "0.7px",
        },
    };

    return (
        <main style={styles.page}>
            <div style={styles.container}>
                <div style={styles.topBar}>
                    <button
                        type="button"
                        style={styles.backButton}
                        onClick={onBack}
                    >
                        ← Back
                    </button>

                    <span style={styles.step}>
                        Step 2 of 3 · Select section
                    </span>
                </div>

                <header>
                    <h1 style={styles.heading}>
                        Choose your section
                    </h1>

                    <p style={styles.subtitle}>
                        Select an auditorium section to view its available
                        seats and ticket prices.
                    </p>

                    {performanceTitle && (
                        <p style={styles.venue}>
                            {performanceTitle}
                        </p>
                    )}

                    {performanceVenue && (
                        <p style={styles.venue}>
                            Venue: {performanceVenue}
                        </p>
                    )}
                </header>

                {sections.length === 0 ? (
                    <div style={styles.empty}>
                        <div style={styles.emptyTitle}>
                            No seating sections available
                        </div>
                        No sections were returned for this performance.
                        Please go back and check the performance details
                        or try again.
                    </div>
                ) : (
                    <div style={styles.grid}>
                        {sections.map((section) => {
                            const selected =
                                selectedSectionKey === section.key;

                            const unavailable =
                                section.availableCount <= 0;

                            const priceText =
                                section.minPrice === null
                                    ? "Price unavailable"
                                    : section.maxPrice !== null &&
                                        section.maxPrice > section.minPrice
                                        ? `${formatPrice(section.minPrice)} – ${formatPrice(section.maxPrice)}`
                                        : formatPrice(section.minPrice);

                            return (
                                <button
                                    key={section.key}
                                    type="button"
                                    disabled={unavailable}
                                    onClick={() =>
                                        onSelectSection(section)
                                    }
                                    style={{
                                        ...styles.card,
                                        ...(selected
                                            ? styles.cardSelected
                                            : {}),
                                        ...(unavailable
                                            ? styles.cardDisabled
                                            : {}),
                                    }}
                                    aria-pressed={selected}
                                    aria-label={`${section.name}, ${section.availableCount} seats available`}
                                >
                                    <div style={styles.cardTop}>
                                        <span style={styles.sectionName}>
                                            {section.name}
                                        </span>

                                        <span style={styles.arrow}>
                                            {unavailable ? "—" : "↗"}
                                        </span>
                                    </div>

                                    <div style={styles.count}>
                                        {section.availableCount.toLocaleString(
                                            "en-CA"
                                        )}{" "}
                                        seats available
                                    </div>

                                    <div style={styles.price}>
                                        {priceText}
                                    </div>

                                    <div style={styles.zoneInfo}>
                                        {section.zones.length}{" "}
                                        {section.zones.length === 1
                                            ? "zone"
                                            : "zones"}
                                    </div>

                                    {unavailable ? (
                                        <div style={styles.unavailableLabel}>
                                            Currently unavailable
                                        </div>
                                    ) : (
                                        <div style={styles.availableLabel}>
                                            ● Available to select
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </main>
    );
}

export type { SectionOption };
