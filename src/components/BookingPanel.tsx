
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
    addSeatsToCart,
    getPerformanceSeats,
    getPerformanceBooking,
    getZonePriceTypes,
    getApiErrorMessage,
} from "../services/bookingApi";
import type {
    BookingSeat,
    BookingPriceType,
    CartSeatPayload,
} from "../services/bookingApi";
import type { SectionOption } from "./SectionSelector";

type Props = {
    performanceId: string;
    section: SectionOption;
    onBack: () => void;
    onCartAdded: (cartId: string, seats: BookingSeat[]) => void;
    token?: string;
};

type ZoneData = {
    zoneId: number;
    zoneName: string;
    seats: BookingSeat[];
    prices: BookingPriceType[];
    error?: string;
};

function formatPrice(price: number): string {
    return new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
        maximumFractionDigits: 2,
    }).format(price);
}

function isValidPrice(price: BookingPriceType): boolean {
    const amount = Number(price.price);

    return (
        price.enabled === true &&
        Number.isFinite(amount) &&
        amount >= 0 &&
        Number.isFinite(Number(price.priceTypeId))
    );
}

export default function BookingPanel({
    performanceId,
    section,
    onBack,
    onCartAdded,
    token,
}: Props) {
    const [zoneData, setZoneData] = useState<ZoneData[]>([]);
    const [selectedSeatIds, setSelectedSeatIds] = useState<number[]>([]);
    const [selectedPriceTypes, setSelectedPriceTypes] = useState<
        Record<number, number>
    >({});
    const [loading, setLoading] = useState(true);
    const [addingToCart, setAddingToCart] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const requestIdRef = useRef(0);

    const loadSection = useCallback(async () => {
        const requestId = ++requestIdRef.current;

        setLoading(true);
        setError("");
        setNotice("");
        setZoneData([]);
        setSelectedSeatIds([]);
        setSelectedPriceTypes({});

        if (!performanceId) {
            setError("The selected performance is missing. Please select a performance again.");
            setLoading(false);
            return;
        }

        if (!section.zones?.length) {
            setError("No seating zones are configured for this section.");
            setLoading(false);
            return;
        }

        try {
            const bookingData = await getPerformanceBooking(performanceId);

            if (requestId !== requestIdRef.current) return;

            const results = await Promise.all(
                section.zones.map(async (zone): Promise<ZoneData> => {
                    try {
                        const [seatsResult] = await Promise.all([
                            getPerformanceSeats(performanceId, zone.id),
                        ]);

                        const prices = getZonePriceTypes(
                            bookingData.prices,
                            zone.id,
                        ).filter(
                            (price) =>
                                isValidPrice(price) &&
                                Number(price.zoneId) === Number(zone.id),
                        );

                        const uniqueSeats = Array.from(
                            new Map(
                                seatsResult
                                    .filter((seat) => {
                                        const seatId = Number(seat.seatId);
                                        return (
                                            Number.isSafeInteger(seatId) &&
                                            seatId > 0
                                        );
                                    })
                                    .map((seat) => [
                                        Number(seat.seatId),
                                        seat,
                                    ]),
                            ).values(),
                        );

                        return {
                            zoneId: Number(zone.id),
                            zoneName: zone.name,
                            seats: uniqueSeats,
                            prices,
                        };
                    } catch (zoneError) {
                        return {
                            zoneId: Number(zone.id),
                            zoneName: zone.name,
                            seats: [],
                            prices: [],
                            error: getApiErrorMessage(zoneError),
                        };
                    }
                }),
            );

            if (requestId !== requestIdRef.current) return;

            setZoneData(results);

            const initialPriceTypes: Record<number, number> = {};

            results.forEach((zone) => {
                if (zone.prices.length > 0) {
                    initialPriceTypes[zone.zoneId] =
                        Number(zone.prices[0].priceTypeId);
                }
            });

            setSelectedPriceTypes(initialPriceTypes);

            const failedZones = results.filter((zone) => zone.error);

            if (failedZones.length > 0) {
                setNotice(
                    failedZones.length === results.length
                        ? "Seat availability could not be loaded for this section. Please try again."
                        : `Seat availability could not be loaded for ${failedZones.length} zone(s). Other zones are still available.`,
                );
            } else if (
                results.every((zone) => zone.seats.length === 0)
            ) {
                setNotice(
                    "No seat records were returned for this section.",
                );
            }
        } catch (err) {
            if (requestId !== requestIdRef.current) return;
            setError(getApiErrorMessage(err));
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    }, [performanceId, section]);

    useEffect(() => {
        void loadSection();

        return () => {
            requestIdRef.current += 1;
        };
    }, [loadSection]);

    const availableSeats = useMemo(() => {
        const uniqueSeats = new Map<number, BookingSeat>();

        zoneData.forEach((zone) => {
            zone.seats.forEach((seat) => {
                if (seat.status !== "Available") return;

                const seatId = Number(seat.seatId);

                if (!uniqueSeats.has(seatId)) {
                    uniqueSeats.set(seatId, seat);
                }
            });
        });

        return Array.from(uniqueSeats.values());
    }, [zoneData]);

    const unavailableCount = useMemo(
        () =>
            zoneData.reduce(
                (total, zone) =>
                    total +
                    zone.seats.filter(
                        (seat) => seat.status !== "Available",
                    ).length,
                0,
            ),
        [zoneData],
    );

    const selectedSeats = useMemo(
        () =>
            availableSeats.filter((seat) =>
                selectedSeatIds.includes(Number(seat.seatId)),
            ),
        [availableSeats, selectedSeatIds],
    );

    const selectedTotal = useMemo(() => {
        return selectedSeats.reduce((total, seat) => {
            const zoneId = Number(seat.zoneId);
            const priceTypeId = selectedPriceTypes[zoneId];

            const zone = zoneData.find(
                (item) => item.zoneId === zoneId,
            );

            const priceType = zone?.prices.find(
                (price) =>
                    Number(price.priceTypeId) === Number(priceTypeId),
            );

            return total + (priceType ? Number(priceType.price) : 0);
        }, 0);
    }, [selectedSeats, selectedPriceTypes, zoneData]);

    const missingPriceCount = useMemo(
        () =>
            selectedSeats.filter((seat) => {
                const zoneId = Number(seat.zoneId);
                const zone = zoneData.find(
                    (item) => item.zoneId === zoneId,
                );

                const priceTypeId = selectedPriceTypes[zoneId];

                return !zone?.prices.some(
                    (price) =>
                        Number(price.priceTypeId) ===
                        Number(priceTypeId),
                );
            }).length,
        [selectedSeats, selectedPriceTypes, zoneData],
    );

    const toggleSeat = useCallback((seatId: number) => {
        if (!selectedSeatIds.includes(seatId) && selectedSeatIds.length >= 8) {
            setError("You can select a maximum of 8 seats per booking.");
            return;
        }

        setError("");
        setSelectedSeatIds((current) =>
            current.includes(seatId)
                ? current.filter((id) => id !== seatId)
                : [...current, seatId],
        );
    }, [selectedSeatIds]);

    const selectAllAvailable = useCallback(() => {
        setError("");

        setSelectedSeatIds(
            Array.from(
                new Set(
                    availableSeats.slice(0, 8).map((seat) =>
                        Number(seat.seatId),
                    ),
                ),
            ),
        );
    }, [availableSeats]);

    const clearSelectedSeats = useCallback(() => {
        setSelectedSeatIds([]);
        setError("");
    }, []);

    const changePriceType = useCallback(
        (zoneId: number, priceTypeId: number) => {
            setSelectedPriceTypes((current) => ({
                ...current,
                [zoneId]: priceTypeId,
            }));
            setError("");
        },
        [],
    );

    const handleAddToCart = async () => {
        if (addingToCart) return;

        if (selectedSeats.length === 0) {
            setError("Please select at least one available seat.");
            return;
        }

        if (missingPriceCount > 0) {
            setError(
                "Please select a valid price type for every selected seat.",
            );
            return;
        }

        setAddingToCart(true);
        setError("");
        setNotice("");

        try {
            const payload: CartSeatPayload[] = selectedSeats.map(
                (seat) => {
                    const zoneId = Number(seat.zoneId);

                    const zone = zoneData.find(
                        (item) => item.zoneId === zoneId,
                    );

                    if (!zone) {
                        throw new Error(
                            `Zone information is missing for seat ${seat.seatNumber}.`,
                        );
                    }

                    const priceTypeId =
                        selectedPriceTypes[zoneId];

                    const priceType = zone.prices.find(
                        (price) =>
                            Number(price.priceTypeId) ===
                            Number(priceTypeId),
                    );

                    if (!priceType) {
                        throw new Error(
                            `Price type is missing for seat ${seat.seatNumber}.`,
                        );
                    }

                    const seatId = Number(seat.seatId);
                    const unitPrice = Number(priceType.price);

                    if (
                        !Number.isSafeInteger(seatId) ||
                        seatId <= 0 ||
                        !Number.isFinite(unitPrice) ||
                        unitPrice < 0
                    ) {
                        throw new Error(
                            `Invalid seat or price information for seat ${seat.seatNumber}.`,
                        );
                    }

                    return {
                        seatId,
                        priceTypeId: Number(priceType.priceTypeId),
                        zoneId,
                        section: section.name,
                        row: seat.row,
                        seatNumber: seat.seatNumber,
                        unitPrice,
                        priceTypeName: priceType.description,
                        zoneName: zone.zoneName,
                    };
                },
            );

            const response = await addSeatsToCart(
                performanceId,
                payload,
                token,
            );

            const cartId =
                response.cartId ||
                response.cart?.cartId ||
                response.CartId;

            if (
                cartId === null ||
                cartId === undefined ||
                String(cartId).trim() === ""
            ) {
                throw new Error(
                    "The seats were submitted, but the API did not return a cart ID. Please check your cart before trying again.",
                );
            }

            onCartAdded(String(cartId), selectedSeats);
        } catch (err) {
            setError(getApiErrorMessage(err));
        } finally {
            setAddingToCart(false);
        }
    };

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
            maxWidth: "1150px",
            width: "100%",
            margin: "0 auto",
        },
        header: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
            marginBottom: "24px",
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
        heading: {
            fontSize: "clamp(24px, 4vw, 36px)",
            fontWeight: 750,
            letterSpacing: "-0.7px",
            margin: "0 0 8px",
        },
        subtitle: {
            color: "#b8aeb2",
            fontSize: "14px",
            lineHeight: 1.6,
            margin: 0,
        },
        summary: {
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: "12px",
            margin: "24px 0",
        },
        summaryCard: {
            padding: "16px",
            border: "1px solid rgba(213,173,107,0.2)",
            borderRadius: "12px",
            background: "rgba(255,255,255,0.035)",
        },
        summaryLabel: {
            color: "#a99da2",
            fontSize: "12px",
            marginBottom: "7px",
        },
        summaryValue: {
            color: "#f5d49a",
            fontSize: "21px",
            fontWeight: 750,
        },
        zone: {
            border: "1px solid rgba(213,173,107,0.22)",
            borderRadius: "15px",
            padding: "20px",
            background: "rgba(255,255,255,0.035)",
            marginBottom: "18px",
        },
        zoneHeader: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
            marginBottom: "18px",
        },
        zoneTitle: {
            fontSize: "18px",
            fontWeight: 700,
            margin: 0,
        },
        priceSelect: {
            minWidth: "210px",
            maxWidth: "100%",
            padding: "10px 12px",
            borderRadius: "9px",
            border: "1px solid rgba(213,173,107,0.4)",
            background: "#211a20",
            color: "#f8f1e8",
            fontSize: "13px",
        },
        seatGrid: {
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(62px, 1fr))",
            gap: "9px",
        },
        seat: {
            minHeight: "49px",
            borderRadius: "9px",
            border: "1px solid rgba(213,173,107,0.25)",
            background: "rgba(255,255,255,0.045)",
            color: "#eee4d9",
            cursor: "pointer",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "3px",
            padding: "5px",
            transition: "background 160ms ease, border-color 160ms ease",
        },
        seatSelected: {
            border: "1px solid #f5d49a",
            background: "rgba(213,173,107,0.25)",
            color: "#fff3d9",
            boxShadow: "0 0 0 1px rgba(213,173,107,0.18)",
        },
        seatUnavailable: {
            border: "1px solid rgba(255,255,255,0.06)",
            background: "rgba(255,255,255,0.025)",
            color: "#716970",
            cursor: "not-allowed",
            opacity: 0.55,
        },
        seatNumber: {
            fontSize: "13px",
            fontWeight: 700,
        },
        seatRow: {
            fontSize: "10px",
            opacity: 0.75,
        },
        sectionLabel: {
            color: "#c9a875",
            fontSize: "12px",
            letterSpacing: "1px",
            textTransform: "uppercase",
            marginBottom: "12px",
        },
        tools: {
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "14px",
        },
        smallButton: {
            border: "1px solid rgba(213,173,107,0.3)",
            background: "rgba(255,255,255,0.04)",
            color: "#e9d5b5",
            borderRadius: "8px",
            padding: "8px 12px",
            cursor: "pointer",
            fontSize: "12px",
        },
        footer: {
            position: "sticky",
            bottom: "12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
            padding: "17px 20px",
            marginTop: "24px",
            border: "1px solid rgba(213,173,107,0.35)",
            borderRadius: "14px",
            background: "rgba(26,20,26,0.96)",
            backdropFilter: "blur(12px)",
            boxShadow: "0 12px 35px rgba(0,0,0,0.3)",
            zIndex: 5,
        },
        totalLabel: {
            color: "#b8aeb2",
            fontSize: "12px",
            marginBottom: "5px",
        },
        total: {
            color: "#f5d49a",
            fontSize: "23px",
            fontWeight: 800,
        },
        addButton: {
            border: 0,
            borderRadius: "10px",
            padding: "14px 22px",
            background: "linear-gradient(135deg, #d5ad6b, #a8753f)",
            color: "#1b1310",
            fontWeight: 800,
            fontSize: "14px",
            cursor: "pointer",
            minWidth: "190px",
        },
        disabledButton: {
            opacity: 0.45,
            cursor: "not-allowed",
        },
        message: {
            padding: "14px 16px",
            borderRadius: "10px",
            margin: "15px 0",
            background: "rgba(255,255,255,0.045)",
            color: "#d8c9b7",
            fontSize: "13px",
            lineHeight: 1.6,
        },
        error: {
            border: "1px solid rgba(255,100,100,0.35)",
            background: "rgba(150,35,35,0.14)",
            color: "#ffb9b9",
        },
        empty: {
            padding: "24px",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#c7bdc0",
            background: "rgba(255,255,255,0.035)",
            lineHeight: 1.6,
        },
        retryButton: {
            marginTop: "14px",
            border: "1px solid rgba(213,173,107,0.4)",
            borderRadius: "9px",
            background: "rgba(213,173,107,0.12)",
            color: "#f5d49a",
            padding: "10px 15px",
            fontWeight: 650,
            cursor: "pointer",
        },
    };

    return (
        <main style={styles.page}>
            <div style={styles.container}>
                <div style={styles.header}>
                    <button
                        type="button"
                        style={styles.backButton}
                        onClick={onBack}
                        disabled={addingToCart}
                    >
                        ← Back to sections
                    </button>

                    <div>
                        <h1 style={styles.heading}>{section.name}</h1>
                        <p style={styles.subtitle}>
                            Select your seats and choose a ticket type for each zone.
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div style={styles.empty}>
                        Loading live seat availability…
                    </div>
                ) : error && zoneData.length === 0 ? (
                    <div style={{ ...styles.message, ...styles.error }}>
                        {error}
                        <div>
                            <button
                                type="button"
                                style={styles.retryButton}
                                onClick={() => void loadSection()}
                            >
                                Try again
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div style={styles.summary}>
                            <div style={styles.summaryCard}>
                                <div style={styles.summaryLabel}>
                                    Available seats
                                </div>
                                <div style={styles.summaryValue}>
                                    {availableSeats.length}
                                </div>
                            </div>

                            <div style={styles.summaryCard}>
                                <div style={styles.summaryLabel}>
                                    Unavailable seats
                                </div>
                                <div style={styles.summaryValue}>
                                    {unavailableCount}
                                </div>
                            </div>

                            <div style={styles.summaryCard}>
                                <div style={styles.summaryLabel}>
                                    Selected seats
                                </div>
                                <div style={styles.summaryValue}>
                                    {selectedSeats.length}
                                </div>
                            </div>
                        </div>

                        <div style={styles.tools}>
                            <button
                                type="button"
                                style={styles.smallButton}
                                onClick={selectAllAvailable}
                                disabled={availableSeats.length === 0}
                            >
                                Select all available
                            </button>

                            <button
                                type="button"
                                style={styles.smallButton}
                                onClick={clearSelectedSeats}
                                disabled={selectedSeats.length === 0}
                            >
                                Clear selection
                            </button>
                        </div>

                        {notice && (
                            <div style={styles.message}>{notice}</div>
                        )}

                        {error && (
                            <div style={{ ...styles.message, ...styles.error }}>
                                {error}
                            </div>
                        )}

                        {zoneData.map((zone) => {
                            const zoneAvailable = zone.seats.filter(
                                (seat) => seat.status === "Available",
                            );

                            return (
                                <section
                                    key={zone.zoneId}
                                    style={styles.zone}
                                >
                                    <div style={styles.zoneHeader}>
                                        <h2 style={styles.zoneTitle}>
                                            {zone.zoneName}
                                        </h2>

                                        <select
                                            aria-label={`Price type for ${zone.zoneName}`}
                                            style={styles.priceSelect}
                                            value={
                                                selectedPriceTypes[zone.zoneId] ?? ""
                                            }
                                            onChange={(event) =>
                                                changePriceType(
                                                    zone.zoneId,
                                                    Number(event.target.value),
                                                )
                                            }
                                            disabled={zone.prices.length === 0}
                                        >
                                            {zone.prices.length === 0 ? (
                                                <option value="">
                                                    No price types available
                                                </option>
                                            ) : (
                                                zone.prices.map((price) => (
                                                    <option
                                                        key={price.priceTypeId}
                                                        value={price.priceTypeId}
                                                    >
                                                        {price.description} ·{" "}
                                                        {formatPrice(Number(price.price))}
                                                    </option>
                                                ))
                                            )}
                                        </select>
                                    </div>

                                    <div style={styles.sectionLabel}>
                                        {zoneAvailable.length} available in this zone
                                    </div>

                                    {zone.error ? (
                                        <div
                                            style={{
                                                ...styles.message,
                                                ...styles.error,
                                            }}
                                        >
                                            {zone.error}
                                        </div>
                                    ) : zone.seats.length === 0 ? (
                                        <div style={styles.empty}>
                                            No seat records were returned for this zone.
                                        </div>
                                    ) : (
                                        <div style={styles.seatGrid}>
                                            {zone.seats.map((seat) => {
                                                const seatId = Number(seat.seatId);
                                                const isAvailable =
                                                    seat.status === "Available";
                                                const isSelected =
                                                    selectedSeatIds.includes(seatId);

                                                return (
                                                    <button
                                                        key={`${zone.zoneId}-${seatId}`}
                                                        type="button"
                                                        disabled={!isAvailable}
                                                        onClick={() => toggleSeat(seatId)}
                                                        aria-pressed={isSelected}
                                                        aria-label={`Row ${seat.row}, seat ${seat.seatNumber}, ${isAvailable
                                                                ? isSelected
                                                                    ? "selected"
                                                                    : "available"
                                                                : "unavailable"
                                                            }`}
                                                        style={{
                                                            ...styles.seat,
                                                            ...(isSelected
                                                                ? styles.seatSelected
                                                                : {}),
                                                            ...(!isAvailable
                                                                ? styles.seatUnavailable
                                                                : {}),
                                                        }}
                                                    >
                                                        <span style={styles.seatNumber}>
                                                            {seat.seatNumber}
                                                        </span>
                                                        <span style={styles.seatRow}>
                                                            Row {seat.row}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {zone.seats.length > 0 &&
                                        zone.prices.length === 0 && (
                                            <div style={styles.message}>
                                                Ticket pricing is unavailable for this zone.
                                                Seats from this zone cannot be added until a
                                                valid price type is returned.
                                            </div>
                                        )}
                                </section>
                            );
                        })}

                        {availableSeats.length === 0 && (
                            <div style={styles.empty}>
                                No available seats were returned by the booking API for this section.
                            </div>
                        )}

                        <div style={styles.footer}>
                            <div>
                                <div style={styles.totalLabel}>
                                    {selectedSeats.length} selected · Estimated total
                                </div>
                                <div style={styles.total}>
                                    {formatPrice(selectedTotal)}
                                </div>
                            </div>

                            <button
                                type="button"
                                style={{
                                    ...styles.addButton,
                                    ...(addingToCart ||
                                        selectedSeats.length === 0 ||
                                        missingPriceCount > 0
                                        ? styles.disabledButton
                                        : {}),
                                }}
                                disabled={
                                    addingToCart ||
                                    selectedSeats.length === 0 ||
                                    missingPriceCount > 0
                                }
                                onClick={handleAddToCart}
                            >
                                {addingToCart
                                    ? "Adding to cart…"
                                    : "Add seats to cart"}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}
