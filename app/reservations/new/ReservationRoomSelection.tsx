"use client";

import { useEffect, useState } from "react";

type RoomType = { id: number; name: string };

function nextDay(dateString: string) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function ReservationRoomSelection({
  types,
  today,
}: {
  types: RoomType[];
  today: string;
}) {
  const [source, setSource] = useState<"walk_in" | "phone">("walk_in");
  const [arrival, setArrival] = useState(today);
  const [departure, setDeparture] = useState(nextDay(today));
  const [selectedType, setSelectedType] = useState(types[0]?.id ?? 0);
  const [stocks, setStocks] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!departure || departure <= (source === "walk_in" ? today : arrival)) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      source,
      arrival: source === "walk_in" ? today : arrival,
      departure,
    });
    fetch(`/api/reservation-stock?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<{ stocks: Record<string, number> }>;
      })
      .then((data) => {
        const next: Record<number, number> = {};
        Object.entries(data.stocks).forEach(([id, stock]) => {
          next[Number(id)] = Number(stock);
        });
        setStocks(next);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setStocks({});
      });
    return () => controller.abort();
  }, [source, arrival, departure, today]);

  const walkInStock = stocks[selectedType] ?? 0;

  return (
    <>
      <div className="form-grid">
        <label>
          Sumber
          <select name="source" value={source} onChange={(event) => setSource(event.target.value as "walk_in" | "phone")} data-source>
            <option value="walk_in">Walk-in</option>
            <option value="phone">Telepon</option>
          </select>
        </label>
        <label>Jumlah tamu<input type="number" name="guest_count" min="1" defaultValue="1" required /></label>
        {source === "phone" && (
          <label>Tanggal datang<input type="date" name="arrival_date" value={arrival} min={today} required onChange={(event) => setArrival(event.target.value)} /></label>
        )}
        {source === "walk_in" && (
          <input type="hidden" name="arrival_date" value={today} />
        )}
        <label>Tanggal pergi<input type="date" name="departure_date" value={departure} min={source === "walk_in" ? today : arrival} required onChange={(event) => setDeparture(event.target.value)} /></label>
      </div>

      {source === "walk_in" ? (
        <div>
          <label>
            Tipe Kamar
            <select name="room_type_id" value={selectedType} onChange={(event) => setSelectedType(Number(event.target.value))} required>
              <option value="">Pilih tipe kamar</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>{type.name}</option>
              ))}
            </select>
          </label>
          <div className="estimate">
            <strong>{walkInStock > 0 ? `Stok tersedia: ${walkInStock} kamar` : "Kamar tidak tersedia"}</strong>
          </div>
        </div>
      ) : (
        <fieldset>
          <legend>Tipe kamar × jumlah</legend>
          {types.map((type) => (
            <div className="form-grid" key={type.id}>
              <input type="hidden" name="room_type_id" value={type.id} />
              <label>
                Tipe kamar
                <input value={type.name} readOnly />
              </label>
              <label>
                Jumlah — Stok tersedia: {departure ? (stocks[type.id] ?? 0) : "-"} kamar
                <input type="number" name="quantity" min="0" max="10" defaultValue="0" />
              </label>
            </div>
          ))}
        </fieldset>
      )}
    </>
  );
}
