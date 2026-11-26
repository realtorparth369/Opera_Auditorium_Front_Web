
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
    getApiErrorMessage,
    getPerformanceBooking,
} from "../services/bookingApi";
import type { BookingInitData } from "../services/bookingApi";

type Props = {
    onPerformanceLoaded: (
        performanceId: string,
        bookingData: BookingInitData
    ) => void;
    initialPerformanceId?: string;
};

type RawRecord = Record<string, unknown>;

type EventPerformance = {
    performanceId: string;
    date: Date;
    raw: RawRecord;
};

type EventGroup = {
    key: string;
    title: string;
    venue: string;
    description: string;
    image: string;
    performances: EventPerformance[];
};

function isObject(value: unknown): value is RawRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstValue(
    object: RawRecord | null | undefined,
    keys: string[]
): unknown {
    if (!object) return undefined;

    for (const key of keys) {
        const value = object[key];

        if (value !== undefined && value !== null && value !== "") {
            return value;
        }
    }

    return undefined;
}

function textValue(value: unknown): string {
    if (typeof value === "string" || typeof value === "number") {
        return String(value).trim();
    }

    if (isObject(value)) {
        const nested = firstValue(value, [
            "Description",
            "description",
            "Name",
            "name",
            "Title",
            "title",
        ]);

        return nested === undefined ? "" : textValue(nested);
    }

    return "";
}

function getNestedPerformance(item: RawRecord): RawRecord {
    const nested =
        item.perf ??
        item.performance ??
        item.Performance;

    return isObject(nested) ? nested : item;
}

function getPerformanceId(item: RawRecord): string {
    const performance = getNestedPerformance(item);

    const value =
        firstValue(item, [
            "performanceId",
            "PerformanceId",
            "PerformanceID",
            "perfNo",
            "PerfNo",
            "performanceNo",
            "PerformanceNo",
        ]) ??
        firstValue(performance, [
            "performanceId",
            "PerformanceId",
            "PerformanceID",
            "PerfNo",
            "PerformanceNo",
            "Id",
            "ID",
            "id",
        ]);

    return value === undefined ? "" : String(value).trim();
}

function getPerformanceDateValue(item: RawRecord): string {
    const performance = getNestedPerformance(item);

    const dateValue =
        firstValue(performance, [
            "StartDateTime",
            "PerformanceStartDateTime",
            "PerformanceDate",
            "DateTime",
            "Date",
            "performanceDate",
            "startDateTime",
            "dateTime",
            "date",
        ]) ??
        firstValue(item, [
            "StartDateTime",
            "PerformanceStartDateTime",
            "PerformanceDate",
            "DateTime",
            "Date",
            "performanceDate",
            "startDateTime",
            "dateTime",
            "date",
        ]);

    if (dateValue) return textValue(dateValue);

    const datePart = firstValue(performance, [
        "PerformanceDate",
        "Date",
        "date",
    ]);

    const timePart = firstValue(performance, [
        "PerformanceTime",
        "StartTime",
        "Time",
        "time",
    ]);

    if (datePart) {
        return `${textValue(datePart)}${timePart ? `T${textValue(timePart)}` : ""}`;
    }

    return "";
}

function parsePerformanceDate(item: RawRecord): Date | null {
    const value = getPerformanceDateValue(item);

    if (!value) return null;

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
}

function getProductionTitle(item: RawRecord): string {
    const performance = getNestedPerformance(item);
    const production = isObject(performance.Production)
        ? performance.Production
        : isObject(item.Production)
            ? item.Production
            : {};

    return (
        textValue(
            firstValue(item, [
                "productionTitle",
                "ProductionTitle",
                "productionName",
                "ProductionName",
                "title",
                "Title",
                "name",
                "Name",
            ])
        ) ||
        textValue(
            firstValue(performance, [
                "ProductionTitle",
                "ProductionName",
                "PerformanceDescription",
                "PerformanceShortName",
                "Title",
                "Name",
                "Description",
            ])
        ) ||
        textValue(
            firstValue(production, [
                "Title",
                "Name",
                "Description",
                "ProductionTitle",
            ])
        ) ||
        "Untitled performance"
    );
}

function getVenue(item: RawRecord): string {
    const performance = getNestedPerformance(item);
    const facility = isObject(performance.Facility)
        ? performance.Facility
        : isObject(item.Facility)
            ? item.Facility
            : {};

    return (
        textValue(
            firstValue(facility, [
                "AliasDescription",
                "Description",
                "Name",
                "FacilityName",
            ])
        ) ||
        textValue(
            firstValue(performance, [
                "FacilityDescription",
                "VenueName",
                "Venue",
            ])
        ) ||
        textValue(
            firstValue(item, [
                "FacilityDescription",
                "VenueName",
                "Venue",
            ])
        )
    );
}

function getDescription(item: RawRecord): string {
    const performance = getNestedPerformance(item);
    const production = isObject(performance.Production)
        ? performance.Production
        : isObject(item.Production)
            ? item.Production
            : {};

    return (
        textValue(
            firstValue(item, [
                "ProductionDescription",
                "Description",
                "LongDescription",
                "Synopsis",
            ])
        ) ||
        textValue(
            firstValue(performance, [
                "ProductionDescription",
                "LongDescription",
                "Synopsis",
                "Description",
                "SalesNotes",
            ])
        ) ||
        textValue(
            firstValue(production, [
                "Description",
                "LongDescription",
                "Synopsis",
                "ProductionDescription",
            ])
        )
    );
}

function getImage(item: RawRecord): string {
    const performance = getNestedPerformance(item);
    const production = isObject(performance.Production)
        ? performance.Production
        : isObject(item.Production)
            ? item.Production
            : {};

    const value =
        firstValue(item, [
            "imageUrl",
            "ImageUrl",
            "imageURL",
            "ImageURL",
            "posterUrl",
            "PosterUrl",
            "productionImage",
            "ProductionImage",
        ]) ??
        firstValue(production, [
            "ImageUrl",
            "ImageURL",
            "imageUrl",
            "PosterUrl",
            "PosterURL",
            "Image",
        ]);

    const url = textValue(value);

    if (
        url.startsWith("https://") ||
        url.startsWith("http://")
    ) {
        return url;
    }

    return "";
}

function getResponseItems(value: unknown): RawRecord[] {
    if (Array.isArray(value)) {
        return value.filter(isObject);
    }

    if (!isObject(value)) return [];

    for (const key of [
        "productions",
        "Productions",
        "performances",
        "Performances",
        "productionSeasons",
        "ProductionSeasons",
        "items",
        "Items",
        "results",
        "Results",
        "data",
        "Data",
    ]) {
        const nested = value[key];

        if (Array.isArray(nested)) {
            return nested.filter(isObject);
        }

        if (isObject(nested)) {
            const nestedItems = getResponseItems(nested);

            if (nestedItems.length > 0) return nestedItems;
        }
    }

    return [value];
}

function getChildPerformances(item: RawRecord): RawRecord[] {
    for (const key of [
        "performances",
        "Performances",
        "performanceList",
        "PerformanceList",
        "performanceDates",
        "PerformanceDates",
    ]) {
        const value = item[key];

        if (Array.isArray(value)) {
            return value.filter(isObject);
        }
    }

    return [];
}

function formatDate(date: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
    }).format(date);
}

function formatTime(date: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    }).format(date);
}

function formatMonth(date: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        month: "short",
    }).format(date);
}

function formatDay(date: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        day: "2-digit",
    }).format(date);
}

function buildEventGroups(
    records: RawRecord[],
    fromDate: Date,
    toDate: Date
): EventGroup[] {
    const grouped = new Map<string, EventGroup>();

    records.forEach((item, index) => {
        const childPerformances = getChildPerformances(item);
        const candidates = childPerformances.length > 0
            ? childPerformances.map((child) => ({
                ...item,
                ...child,
            }))
            : [item];

        candidates.forEach((candidate) => {
            const performanceId = getPerformanceId(candidate);
            const date = parsePerformanceDate(candidate);

            if (!performanceId || !date) return;

            if (date < fromDate || date > toDate) return;

            const venue = getVenue(candidate);
            if (!/jubilee\s+auditorium/i.test(venue)) return;

            const title = getProductionTitle(candidate);
            const description = getDescription(candidate);
            const image = getImage(candidate);

            const productionId = textValue(
                firstValue(item, [
                    "productionId",
                    "ProductionId",
                    "ProductionID",
                    "productionNo",
                    "ProductionNo",
                    "Id",
                    "ID",
                    "id",
                ])
            );

            const key = productionId
                ? `production-${productionId}`
                : `${title.toLowerCase()}-${venue.toLowerCase()}`;

            if (!grouped.has(key)) {
                grouped.set(key, {
                    key: key || `event-${index}`,
                    title,
                    venue,
                    description,
                    image,
                    performances: [],
                });
            }

            const group = grouped.get(key)!;

            if (!group.description && description) {
                group.description = description;
            }

            if (!group.image && image) {
                group.image = image;
            }

            if (!group.venue && venue) {
                group.venue = venue;
            }

            if (
                !group.performances.some(
                    (performance) =>
                        performance.performanceId === performanceId
                )
            ) {
                group.performances.push({
                    performanceId,
                    date,
                    raw: candidate,
                });
            }
        });
    });

    return Array.from(grouped.values())
        .map((group) => ({
            ...group,
            performances: group.performances.sort(
                (a, b) => a.date.getTime() - b.date.getTime()
            ),
        }))
        .filter((group) => group.performances.length > 0)
        .sort(
            (a, b) =>
                a.performances[0].date.getTime() -
                b.performances[0].date.getTime()
        );
}

function getApiBaseUrl(): string {
    const configured = import.meta.env.VITE_API_BASE_URL;

    return typeof configured === "string"
        ? configured.replace(/\/+$/, "")
        : "";
}

export default function PerformanceSelector({
    onPerformanceLoaded,
    initialPerformanceId = "",
}: Props) {
    const [events, setEvents] = useState<EventGroup[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingPerformanceId, setLoadingPerformanceId] = useState("");
    const [error, setError] = useState("");
    const [selectedEventKey, setSelectedEventKey] = useState("");
    const [selectedDateKey, setSelectedDateKey] = useState("");
    const [search, setSearch] = useState("");

    const requestIdRef = useRef(0);

    const loadEvents = useCallback(async () => {
        const requestId = ++requestIdRef.current;

        setLoading(true);
        setError("");
        setEvents([]);

        try {
            const now = new Date();
            const fromDate = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate(),
                0,
                0,
                0
            );
            const toDate = new Date(fromDate);
            toDate.setFullYear(toDate.getFullYear() + 1);
            toDate.setHours(23, 59, 59, 999);

            const formatApiDate = (date: Date, endOfDay = false) => {
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, "0");
                const day = String(date.getDate()).padStart(2, "0");

                return `${year}-${month}-${day}T${endOfDay ? "23:59:59" : "00:00:00"}`;
            };

            const baseUrl = getApiBaseUrl();
            const endpoint = `${baseUrl}/api/shop-booking/productions`;

            const response = await fetch(endpoint, {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    productionSeasonIdFilter: [],
                    keywordIds: null,
                    startDate: formatApiDate(fromDate),
                    endDate: formatApiDate(toDate, true),
                    keywords: [],
                }),
            });

            const responseData: unknown = await response.json();

            if (!response.ok) {
                const message = isObject(responseData)
                    ? textValue(
                        firstValue(responseData, [
                            "message",
                            "msg",
                            "error",
                        ])
                    )
                    : "";

                throw new Error(
                    message ||
                    `Could not load performances. Server returned ${response.status}.`
                );
            }

            if (
                isObject(responseData) &&
                responseData.success === false
            ) {
                throw new Error(
                    textValue(
                        firstValue(responseData, [
                            "message",
                            "msg",
                            "error",
                        ])
                    ) || "The performance service could not load events."
                );
            }

            const records = getResponseItems(responseData);
            const groups = buildEventGroups(
                records,
                fromDate,
                toDate
            );

            if (requestId !== requestIdRef.current) return;

            setEvents(groups);

            if (groups.length === 0) {
                setNoticeMessage(
                    "There are currently no upcoming performances available."
                );
            } else {
                setNoticeMessage("");
            }
        } catch (requestError) {
            if (requestId !== requestIdRef.current) return;
            setError(getApiErrorMessage(requestError));
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    }, []);

    const [noticeMessage, setNoticeMessage] = useState("");

    useEffect(() => {
        void loadEvents();

        return () => {
            requestIdRef.current += 1;
        };
    }, [loadEvents]);

    const filteredEvents = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return events;

        return events.filter((event) =>
            [
                event.title,
                event.venue,
                event.description,
            ]
                .join(" ")
                .toLowerCase()
                .includes(query)
        );
    }, [events, search]);

    const selectedEvent = useMemo(
        () =>
            events.find(
                (event) => event.key === selectedEventKey
            ) ?? null,
        [events, selectedEventKey]
    );

    const selectedDates = useMemo(() => {
        if (!selectedEvent) return [];

        const dates = new Map<string, EventPerformance[]>();

        selectedEvent.performances.forEach((performance) => {
            const key = [
                performance.date.getFullYear(),
                performance.date.getMonth(),
                performance.date.getDate(),
            ].join("-");

            const current = dates.get(key) ?? [];
            current.push(performance);
            dates.set(key, current);
        });

        return Array.from(dates.entries()).map(([key, performances]) => ({
            key,
            date: performances[0].date,
            performances,
        }));
    }, [selectedEvent]);

    const selectedDate = useMemo(
        () =>
            selectedDates.find(
                (date) => date.key === selectedDateKey
            ) ?? null,
        [selectedDates, selectedDateKey]
    );

    const handleSelectEvent = (event: EventGroup) => {
        setSelectedEventKey(event.key);
        setSelectedDateKey("");
        setError("");
    };

    const handleSelectPerformance = async (
        performance: EventPerformance
    ) => {
        if (loadingPerformanceId) return;

        setLoadingPerformanceId(performance.performanceId);
        setError("");

        try {
            const bookingData = await getPerformanceBooking(
                performance.performanceId
            );

            if (
                !bookingData.performance &&
                bookingData.zones.length === 0
            ) {
                throw new Error(
                    "Booking information could not be loaded for this performance. Please select another time or try again."
                );
            }

            onPerformanceLoaded(
                performance.performanceId,
                bookingData
            );
        } catch (requestError) {
            setError(getApiErrorMessage(requestError));
        } finally {
            setLoadingPerformanceId("");
        }
    };

    const handleBackToEvents = () => {
        setSelectedEventKey("");
        setSelectedDateKey("");
        setError("");
    };

    const styles: Record<string, CSSProperties> = {
        page: {
            minHeight: "100vh",
            width: "100%",
            boxSizing: "border-box",
            padding: "34px 22px 50px",
            color: "#fffaf5",
            background:
                "radial-gradient(ellipse at 50% 0%, #49313c 0%, #211820 42%, #100d12 100%)",
            fontFamily:
                "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        },
        container: {
            width: "100%",
            maxWidth: "1180px",
            margin: "0 auto",
        },
        brand: {
            display: "flex",
            alignItems: "center",
            gap: "13px",
            marginBottom: "65px",
        },
        brandMark: {
            width: "43px",
            height: "43px",
            border: "1px solid rgba(213,173,107,0.75)",
            borderRadius: "12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: "rotate(45deg)",
        },
        brandMarkInner: {
            color: "#e2c28b",
            fontSize: "22px",
            fontWeight: 800,
            transform: "rotate(-45deg)",
        },
        brandName: {
            color: "#f8e9d0",
            fontSize: "15px",
            fontWeight: 800,
            letterSpacing: "3px",
        },
        brandSubtitle: {
            color: "#a99ba2",
            fontSize: "9px",
            letterSpacing: "2px",
            marginTop: "4px",
        },
        intro: {
            marginBottom: "34px",
        },
        kicker: {
            display: "flex",
            alignItems: "center",
            gap: "10px",
            color: "#d5ad6b",
            fontSize: "10px",
            fontWeight: 700,
            letterSpacing: "2.5px",
            marginBottom: "20px",
        },
        kickerLine: {
            display: "inline-block",
            width: "28px",
            height: "1px",
            background: "#d5ad6b",
        },
        heading: {
            margin: 0,
            fontSize: "clamp(40px, 7vw, 65px)",
            lineHeight: 1.04,
            letterSpacing: "-2.7px",
            fontWeight: 800,
            color: "#fffaf5",
        },
        headingAccent: {
            color: "#d5ad6b",
        },
        description: {
            color: "#b8aeb4",
            fontSize: "14px",
            lineHeight: 1.8,
            maxWidth: "560px",
            marginTop: "19px",
            marginBottom: 0,
        },
        toolbar: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
            margin: "30px 0 24px",
        },
        searchInput: {
            width: "100%",
            maxWidth: "360px",
            height: "46px",
            boxSizing: "border-box",
            border: "1px solid rgba(213,173,107,0.3)",
            borderRadius: "9px",
            background: "rgba(255,255,255,0.055)",
            color: "#fff",
            outline: "none",
            padding: "0 15px",
            fontSize: "13px",
        },
        count: {
            color: "#a99da4",
            fontSize: "12px",
        },
        grid: {
            display: "grid",
            gridTemplateColumns:
                "repeat(auto-fill, minmax(min(100%, 310px), 1fr))",
            gap: "20px",
            maxHeight: "min(68vh, 900px)",
            overflowY: "auto",
            overscrollBehavior: "contain",
            padding: "2px 10px 14px 2px",
            scrollbarWidth: "thin",
            scrollbarColor: "#9b7448 #211820",
        },
        card: {
            overflow: "hidden",
            border: "1px solid rgba(213,173,107,0.22)",
            borderRadius: "14px",
            background: "rgba(255,255,255,0.045)",
            transition: "border-color 180ms ease, transform 180ms ease",
        },
        poster: {
            height: "205px",
            width: "100%",
            position: "relative",
            overflow: "hidden",
            background:
                "linear-gradient(145deg, #49313c, #211820 65%, #100d12)",
        },
        posterImage: {
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
        },
        posterPlaceholder: {
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px",
            color: "#d5ad6b",
            background:
                "radial-gradient(circle at 50% 30%, rgba(213,173,107,0.16), transparent 55%), linear-gradient(145deg, #49313c, #211820)",
        },
        posterSymbol: {
            fontSize: "42px",
            lineHeight: 1,
        },
        posterLabel: {
            fontSize: "9px",
            letterSpacing: "3px",
            fontWeight: 800,
        },
        cardContent: {
            padding: "20px",
        },
        eventTitle: {
            color: "#fffaf5",
            fontSize: "20px",
            fontWeight: 750,
            lineHeight: 1.35,
            margin: "0 0 11px",
        },
        venue: {
            color: "#d5ad6b",
            fontSize: "12px",
            lineHeight: 1.5,
            marginBottom: "12px",
        },
        eventDescription: {
            color: "#a99da4",
            fontSize: "12px",
            lineHeight: 1.7,
            margin: "0 0 18px",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            minHeight: "61px",
        },
        cardMeta: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            borderTop: "1px solid rgba(255,255,255,0.09)",
            paddingTop: "15px",
        },
        dateCount: {
            color: "#b8aeb4",
            fontSize: "11px",
        },
        chooseButton: {
            border: "1px solid rgba(213,173,107,0.6)",
            borderRadius: "8px",
            background: "rgba(213,173,107,0.12)",
            color: "#f5d49a",
            padding: "10px 13px",
            fontSize: "11px",
            fontWeight: 750,
            cursor: "pointer",
        },
        backButton: {
            border: "1px solid rgba(213,173,107,0.4)",
            borderRadius: "8px",
            background: "rgba(255,255,255,0.04)",
            color: "#f5d49a",
            padding: "10px 14px",
            fontSize: "12px",
            fontWeight: 650,
            cursor: "pointer",
            marginBottom: "25px",
        },
        selectedTitle: {
            color: "#fffaf5",
            fontSize: "clamp(27px, 4vw, 38px)",
            fontWeight: 800,
            letterSpacing: "-1px",
            margin: "0 0 10px",
        },
        selectedVenue: {
            color: "#d5ad6b",
            fontSize: "13px",
            margin: "0 0 27px",
        },
        dateList: {
            display: "grid",
            gridTemplateColumns:
                "repeat(auto-fill, minmax(105px, 1fr))",
            gap: "10px",
            marginBottom: "28px",
        },
        dateButton: {
            border: "1px solid rgba(213,173,107,0.25)",
            borderRadius: "10px",
            background: "rgba(255,255,255,0.04)",
            color: "#e9d5b5",
            padding: "13px 8px",
            cursor: "pointer",
            textAlign: "center",
        },
        dateButtonActive: {
            border: "1px solid #d5ad6b",
            background: "rgba(213,173,107,0.18)",
            color: "#fff3d9",
            boxShadow: "0 0 0 1px rgba(213,173,107,0.12)",
        },
        dateMonth: {
            display: "block",
            color: "#d5ad6b",
            fontSize: "10px",
            fontWeight: 800,
            letterSpacing: "1.5px",
            textTransform: "uppercase",
            marginBottom: "5px",
        },
        dateDay: {
            display: "block",
            fontSize: "23px",
            fontWeight: 800,
        },
        dateWeekday: {
            display: "block",
            color: "#a99da4",
            fontSize: "10px",
            marginTop: "4px",
        },
        timeHeading: {
            color: "#fffaf5",
            fontSize: "16px",
            fontWeight: 750,
            margin: "0 0 14px",
        },
        timeGrid: {
            display: "grid",
            gridTemplateColumns:
                "repeat(auto-fill, minmax(130px, 1fr))",
            gap: "12px",
        },
        timeButton: {
            minHeight: "54px",
            border: "1px solid rgba(213,173,107,0.35)",
            borderRadius: "9px",
            background: "rgba(255,255,255,0.045)",
            color: "#f5d49a",
            fontSize: "14px",
            fontWeight: 750,
            cursor: "pointer",
            padding: "12px",
        },
        timeButtonLoading: {
            opacity: 0.55,
            cursor: "wait",
        },
        error: {
            padding: "14px 16px",
            borderRadius: "9px",
            border: "1px solid rgba(255,120,110,0.3)",
            background: "rgba(160,45,45,0.12)",
            color: "#ffb0aa",
            fontSize: "12px",
            lineHeight: 1.6,
            margin: "18px 0",
        },
        empty: {
            padding: "32px 22px",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(255,255,255,0.035)",
            color: "#c7bdc0",
            textAlign: "center",
            lineHeight: 1.7,
            fontSize: "13px",
        },
        retryButton: {
            marginTop: "15px",
            border: "1px solid rgba(213,173,107,0.45)",
            borderRadius: "8px",
            background: "rgba(213,173,107,0.12)",
            color: "#f5d49a",
            padding: "10px 15px",
            fontWeight: 700,
            cursor: "pointer",
        },
        footer: {
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
            color: "#80747c",
            fontSize: "9px",
            letterSpacing: "1.3px",
            marginTop: "65px",
        },
        footerDot: {
            color: "#d5ad6b",
            fontSize: "7px",
        },
    };

    return (
        <main style={styles.page}>
            <div style={styles.container}>
                <div style={styles.brand}>
                    <div style={styles.brandMark}>
                        <span style={styles.brandMarkInner}>A</span>
                    </div>

                    <div>
                        <div style={styles.brandName}>AUDITORIUM</div>
                        <div style={styles.brandSubtitle}>
                            IMMERSIVE SEAT EXPERIENCE
                        </div>
                    </div>
                </div>

                {!selectedEvent ? (
                    <>
                        <section style={styles.intro}>
                            <div style={styles.kicker}>
                                <span style={styles.kickerLine} />
                                YOUR NEXT LIVE EXPERIENCE
                            </div>

                            <h1 style={styles.heading}>
                                Discover your
                                <br />
                                <span style={styles.headingAccent}>
                                    next experience.
                                </span>
                            </h1>

                            <p style={styles.description}>
                                Explore upcoming performances, choose the date
                                and time that works for you, and find your
                                perfect seat in our immersive 3D auditorium.
                            </p>
                        </section>

                        <div style={styles.toolbar}>
                            <input
                                type="search"
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search performances..."
                                aria-label="Search performances"
                                style={styles.searchInput}
                            />

                            <span style={styles.count}>
                                {filteredEvents.length} performances
                            </span>
                        </div>

                        {error && (
                            <div role="alert" style={styles.error}>
                                {error}
                                <div>
                                    <button
                                        type="button"
                                        style={styles.retryButton}
                                        onClick={() => void loadEvents()}
                                    >
                                        Try again
                                    </button>
                                </div>
                            </div>
                        )}

                        {loading ? (
                            <div style={styles.empty}>
                                Loading upcoming performances…
                            </div>
                        ) : filteredEvents.length === 0 ? (
                            <div style={styles.empty}>
                                {search
                                    ? "No performances match your search."
                                    : noticeMessage ||
                                      "No upcoming performances are currently available."}
                                {!search && (
                                    <div>
                                        <button
                                            type="button"
                                            style={styles.retryButton}
                                            onClick={() => void loadEvents()}
                                        >
                                            Refresh performances
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div style={styles.grid}>
                                {filteredEvents.map((event) => (
                                    <article
                                        key={event.key}
                                        style={styles.card}
                                    >
                                        <div style={styles.poster}>
                                            {event.image ? (
                                                <img
                                                    src={event.image}
                                                    alt={event.title}
                                                    style={styles.posterImage}
                                                    loading="lazy"
                                                />
                                            ) : (
                                                <div style={styles.posterPlaceholder}>
                                                    <span style={styles.posterSymbol}>
                                                        ✦
                                                    </span>
                                                    <span style={styles.posterLabel}>
                                                        LIVE PERFORMANCE
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div style={styles.cardContent}>
                                            <h2 style={styles.eventTitle}>
                                                {event.title}
                                            </h2>

                                            {event.venue && (
                                                <div style={styles.venue}>
                                                    ⌖ {event.venue}
                                                </div>
                                            )}

                                            <p style={styles.eventDescription}>
                                                {event.description ||
                                                    "Experience this live performance in our immersive auditorium."}
                                            </p>

                                            <div style={styles.cardMeta}>
                                                <span style={styles.dateCount}>
                                                    {event.performances.length}{" "}
                                                    {event.performances.length === 1
                                                        ? "showtime"
                                                        : "showtimes"}
                                                </span>

                                                <button
                                                    type="button"
                                                    style={styles.chooseButton}
                                                    onClick={() =>
                                                        handleSelectEvent(event)
                                                    }
                                                >
                                                    View dates →
                                                </button>
                                            </div>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </>
                ) : (
                    <>
                        <button
                            type="button"
                            style={styles.backButton}
                            onClick={handleBackToEvents}
                            disabled={Boolean(loadingPerformanceId)}
                        >
                            ← Back to performances
                        </button>

                        <div style={styles.kicker}>
                            <span style={styles.kickerLine} />
                            CHOOSE YOUR SHOWTIME
                        </div>

                        <h1 style={styles.selectedTitle}>
                            {selectedEvent.title}
                        </h1>

                        {selectedEvent.venue && (
                            <p style={styles.selectedVenue}>
                                ⌖ {selectedEvent.venue}
                            </p>
                        )}

                        <h2 style={styles.timeHeading}>
                            Select a date
                        </h2>

                        <div style={styles.dateList}>
                            {selectedDates.map((date) => {
                                const active =
                                    selectedDateKey === date.key;

                                return (
                                    <button
                                        key={date.key}
                                        type="button"
                                        onClick={() => {
                                            setSelectedDateKey(date.key);
                                            setError("");
                                        }}
                                        style={{
                                            ...styles.dateButton,
                                            ...(active
                                                ? styles.dateButtonActive
                                                : {}),
                                        }}
                                    >
                                        <span style={styles.dateMonth}>
                                            {formatMonth(date.date)}
                                        </span>

                                        <span style={styles.dateDay}>
                                            {formatDay(date.date)}
                                        </span>

                                        <span style={styles.dateWeekday}>
                                            {new Intl.DateTimeFormat("en-CA", {
                                                weekday: "short",
                                            }).format(date.date)}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {selectedDate && (
                            <>
                                <h2 style={styles.timeHeading}>
                                    Available showtimes
                                </h2>

                                <div style={styles.timeGrid}>
                                    {selectedDate.performances.map(
                                        (performance) => {
                                            const isLoading =
                                                loadingPerformanceId ===
                                                performance.performanceId;

                                            return (
                                                <button
                                                    key={performance.performanceId}
                                                    type="button"
                                                    disabled={Boolean(
                                                        loadingPerformanceId
                                                    )}
                                                    onClick={() =>
                                                        void handleSelectPerformance(
                                                            performance
                                                        )
                                                    }
                                                    style={{
                                                        ...styles.timeButton,
                                                        ...(isLoading
                                                            ? styles.timeButtonLoading
                                                            : {}),
                                                    }}
                                                >
                                                    {isLoading
                                                        ? "Loading…"
                                                        : formatTime(
                                                            performance.date
                                                        )}
                                                </button>
                                            );
                                        }
                                    )}
                                </div>
                            </>
                        )}

                        {error && (
                            <div role="alert" style={styles.error}>
                                {error}
                            </div>
                        )}
                    </>
                )}

                <footer style={styles.footer}>
                    <span>3D AUDITORIUM EXPERIENCE</span>
                    <span style={styles.footerDot}>●</span>
                    <span>REAL-TIME SEAT SELECTION</span>
                </footer>
            </div>
        </main>
    );
}
