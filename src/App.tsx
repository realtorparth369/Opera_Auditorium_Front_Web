import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PerformanceSelector from "./components/PerformanceSelector";
import Auditorium3D from "./components/Auditorium3D";
import { buildLiveSeatLayout } from "./data/liveSeatLayout";
import type { SeatInfo, SeatLevel } from "./data/seats";
import {
  addSeatsToCart,
  getPerformanceSeats,
  getCartId,
  getApiErrorMessage,
} from "./services/bookingApi";
import type { BookingInitData, BookingSeat, CartSeatPayload } from "./services/bookingApi";

type LiveRecord = { seat: BookingSeat; zone: BookingInitData["zones"][number] };

export default function App() {
  const [performanceId, setPerformanceId] = useState("");
  const [bookingData, setBookingData] = useState<BookingInitData | null>(null);
  const [seats, setSeats] = useState<SeatInfo[]>([]);
  const [level, setLevel] = useState<SeatLevel>("Main Floor");
  const [previewSeatId, setPreviewSeatId] = useState<string | null>(null);
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [seatError, setSeatError] = useState("");
  const [apiWarning, setApiWarning] = useState("");
  const [cartLoading, setCartLoading] = useState(false);
  const [cartMessage, setCartMessage] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [showPerformances, setShowPerformances] = useState(true);
  const requestVersion = useRef(0);

  const availableCount = useMemo(
    () => seats.filter((seat) => seat.status === "available").length,
    [seats],
  );
  const unavailableCount = seats.length - availableCount;

  const performanceTitle = useMemo(() => {
    const performance = bookingData?.performance;
    if (!performance) return "Southern Alberta Jubilee Auditorium";
    const production = performance.Production as Record<string, unknown> | undefined;
    const candidates = [
      performance.ProductionTitle,
      performance.ProductionName,
      performance.PerformanceDescription,
      performance.PerformanceShortName,
      performance.Title,
      performance.Name,
      production?.Title,
      production?.Name,
    ];
    return String(candidates.find((value) => typeof value === "string" && value.trim()) || "Live performance");
  }, [bookingData]);

  const loadLiveSeats = useCallback(async (id: string, data: BookingInitData, quiet = false) => {
    const version = ++requestVersion.current;
    if (quiet) setRefreshing(true);
    else setLoadingSeats(true);
    setSeatError("");

    const results = await Promise.allSettled(
      data.zones.map(async (zone) => {
        const liveSeats = await getPerformanceSeats(id, zone.id);
        return liveSeats.map((seat) => ({ seat, zone }));
      })
    );

    if (version !== requestVersion.current) return;

    const records: LiveRecord[] = [];
    const errors: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") records.push(...result.value);
      else errors.push(`${data.zones[index]?.name || "Zone"}: ${getApiErrorMessage(result.reason)}`);
    });

    const nextSeats = buildLiveSeatLayout(records, data.prices);
    setSeats(nextSeats);
    setLastUpdated(new Date());
    setApiWarning(errors.length ? `${errors.length} seating zone(s) could not be refreshed. ${errors.slice(0, 2).join(" · ")}` : "");
    if (!nextSeats.length) {
      setSeatError(
        errors.length
          ? "The live seat endpoint did not return usable seat records. No sample availability has been shown."
          : "The selected performance has no usable live seat records."
      );
    }
    setLoadingSeats(false);
    setRefreshing(false);
  }, []);

  const handlePerformanceLoaded = useCallback(async (id: string, data: BookingInitData) => {
    setPerformanceId(id);
    setBookingData(data);
    setSeats([]);
    setPreviewSeatId(null);
    setLevel("Main Floor");
    setCartMessage("");
    setApiWarning("");
    setShowPerformances(false);
    await loadLiveSeats(id, data);
  }, [loadLiveSeats]);

  useEffect(() => {
    if (!performanceId || !bookingData) return;
    const interval = window.setInterval(() => {
      void loadLiveSeats(performanceId, bookingData, true);
    }, 30000);
    return () => window.clearInterval(interval);
  }, [performanceId, bookingData, loadLiveSeats]);

  const handleAddSeatsToCart = useCallback(async (selected: SeatInfo[]) => {
    if (!performanceId || !selected.length) return;
    const payload: CartSeatPayload[] = selected.map((seat) => ({
      seatId: seat.bookingSeatId ?? Number(seat.id),
      priceTypeId: seat.priceTypeId ?? 0,
      zoneId: seat.zoneId ?? 0,
      section: seat.section,
      row: seat.rowLabel,
      seatNumber: String(seat.number),
      unitPrice: seat.price,
      priceTypeName: seat.priceTypeName || "Standard",
      zoneName: seat.zoneName || seat.section,
    }));

    if (payload.some((seat) => !seat.seatId || !seat.zoneId || !seat.priceTypeId)) {
      setCartMessage("A live price type is missing for one or more seats. Please refresh availability or choose a valid price type.");
      return;
    }

    setCartLoading(true);
    setCartMessage("");
    try {
      const response = await addSeatsToCart(performanceId, payload);
      const cartId = getCartId(response);
      setCartMessage(cartId ? `Added ${selected.length} seat(s) to cart · Reference ${cartId}` : `Added ${selected.length} seat(s) to your booking cart.`);
      setPreviewSeatId(null);
    } catch (error) {
      setCartMessage(getApiErrorMessage(error));
    } finally {
      setCartLoading(false);
    }
  }, [performanceId]);

  const changePerformance = useCallback(() => {
    requestVersion.current += 1;
    setBookingData(null);
    setPerformanceId("");
    setSeats([]);
    setPreviewSeatId(null);
    setSeatError("");
    setApiWarning("");
    setCartMessage("");
    setShowPerformances(true);
  }, []);

  const changeLevel = useCallback((next: SeatLevel) => {
    setLevel(next);
    setPreviewSeatId(null);
  }, []);

  return (
    <main className="immersive-app">
      {showPerformances || !bookingData ? (
        <div className="performance-list-page">
          <PerformanceSelector onPerformanceLoaded={handlePerformanceLoaded} />
        </div>
      ) : (
        <>
          {loadingSeats && !seats.length ? (
            <div className="live-loading-screen">
              <div className="live-loading-mark">SAJA</div>
              <strong>Loading live seat availability</strong>
              <span>Connecting to the auditorium ticketing system…</span>
            </div>
          ) : seats.length ? (
            <Auditorium3D
              seats={seats}
              section="Centre"
              level={level}
              selectedSeatId={null}
              previewSeatId={previewSeatId}
              onSelectSeat={(seat) => setPreviewSeatId(seat.id)}
              onClearSelection={() => setPreviewSeatId(null)}
              onChangeLevel={changeLevel}
              onChangePerformance={changePerformance}
              onAddMultipleToCart={(selected) => void handleAddSeatsToCart(selected)}
            />
          ) : (
            <div className="live-loading-screen">
              <strong>Live seat map unavailable</strong>
              <span>{seatError || "No live seat records were returned."}</span>
              <button onClick={() => void loadLiveSeats(performanceId, bookingData)}>Retry live availability</button>
            </div>
          )}

          <div className="performance-live-header">
            <div>
              <span className="performance-live-kicker">LIVE PERFORMANCE · SOUTHERN ALBERTA JUBILEE AUDITORIUM</span>
              <strong>{performanceTitle}</strong>
              <small>
                {availableCount.toLocaleString("en-CA")} available · {unavailableCount.toLocaleString("en-CA")} unavailable
                {lastUpdated ? ` · Updated ${lastUpdated.toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : ""}
              </small>
            </div>
            <div className="performance-live-actions">
              <span className="live-indicator"><i /> LIVE</span>
              <button onClick={() => void loadLiveSeats(performanceId, bookingData, true)} disabled={refreshing}>
                {refreshing ? "Refreshing…" : "Refresh seats"}
              </button>
              <button onClick={changePerformance}>Change performance</button>
            </div>
          </div>

          {(apiWarning || cartMessage) && (
            <div className={`live-notice${cartMessage ? " live-notice--cart" : ""}`} role="status">
              {cartMessage || apiWarning}
              {cartMessage && <button onClick={() => setCartMessage("")} aria-label="Dismiss message">×</button>}
            </div>
          )}
          {cartLoading && <div className="cart-progress">Submitting selected seats to your booking cart…</div>}
        </>
      )}
    </main>
  );
}
