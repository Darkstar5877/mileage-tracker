import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight, CalendarDays, CarFront, CheckCircle2, Download, FileDown,
  FileUp, Plus, Settings2, Trash2, Wallet, Route, ListChecks
} from "lucide-react";
import mileageData from "./data/mileage_data.json";

const START_DATE = "2026-12-01";
const DEFAULT_RATE = 0.76;
const TRIPS_KEY = "pcsd-mileage-v2-trips";
const RATE_KEY = "pcsd-mileage-v2-current-rate";

const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const button = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";

const schools = Array.from(
  new Set(mileageData.flatMap((entry) => [entry.from, entry.to]))
).sort((a, b) => a.localeCompare(b));

function localToday() {
  const date = new Date();
  const pad = (number) => String(number).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

function currency(amount) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

function getDistance(from, to) {
  const entry = mileageData.find((route) =>
    (route.from === from && route.to === to) ||
    (route.from === to && route.to === from)
  );
  return entry ? Number(entry.miles) : null;
}

function reimbursement(miles, rate) {
  return Math.round((miles * rate + Number.EPSILON) * 100) / 100;
}

function normalizeTrip(raw, fromLegacy = false) {
  if (!raw || typeof raw !== "object") return null;
  const date = String(raw.date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < START_DATE) return null;
  const miles = Number(raw.miles);
  if (!Number.isFinite(miles) || miles <= 0) return null;
  const from = String(raw.from_school || raw.from || "");
  const to = String(raw.to_school || raw.to || "");
  if (!from || !to) return null;
  const savedRate = Number(raw.ratePerMile);
  const ratePerMile = !fromLegacy && Number.isFinite(savedRate) && savedRate > 0
    ? savedRate
    : DEFAULT_RATE;
  const savedAmount = Number(raw.reimbursement);
  const amount = !fromLegacy && raw.reimbursement !== undefined &&
    Number.isFinite(savedAmount) && savedAmount >= 0
    ? savedAmount
    : reimbursement(miles, ratePerMile);
  return {
    id: String(raw.id || (Date.now() + Math.random())),
    date,
    from_school: from,
    to_school: to,
    miles,
    ratePerMile,
    reimbursement: amount,
    purpose: String(raw.purpose || ""),
    roundTrip: Boolean(raw.roundTrip)
  };
}

function readTrips() {
  try {
    const saved = JSON.parse(localStorage.getItem(TRIPS_KEY) || "[]");
    return Array.isArray(saved) ? saved.map((trip) => normalizeTrip(trip)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function readRate() {
  try {
    const value = Number(localStorage.getItem(RATE_KEY));
    return Number.isFinite(value) && value > 0 && value <= 5 ? value : DEFAULT_RATE;
  } catch {
    return DEFAULT_RATE;
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function prettyDate(date) {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric"
  });
}

export default function App() {
  const [trips, setTrips] = useState(readTrips);
  const [rate, setRate] = useState(readRate);
  const [rateDraft, setRateDraft] = useState(() => String(readRate()));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(() => localToday() < START_DATE ? START_DATE : localToday());
  const [purpose, setPurpose] = useState("");
  const [roundTrip, setRoundTrip] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [month, setMonth] = useState(() => localToday().slice(0, 7));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const importRef = useRef(null);

  const distance = useMemo(() => getDistance(from, to), [from, to]);
  const miles = distance === null ? null : Number((distance * (roundTrip ? 2 : 1)).toFixed(1));
  const estimated = miles === null ? null : reimbursement(miles, rate);

  const filteredTrips = useMemo(() => trips
    .filter((trip) => showAll || trip.date.slice(0, 7) === month)
    .sort((a, b) => b.date.localeCompare(a.date)), [trips, showAll, month]);

  const totalMiles = filteredTrips.reduce((total, trip) => total + trip.miles, 0);
  const totalAmount = filteredTrips.reduce((total, trip) => total + trip.reimbursement, 0);

  const legacyCount = useMemo(() => {
    try {
      const old = JSON.parse(localStorage.getItem("trips") || "[]");
      return Array.isArray(old) ? old.filter((trip) => String(trip.date || "").slice(0, 10) >= START_DATE).length : 0;
    } catch {
      return 0;
    }
  }, []);

  function persistTrips(next) {
    try {
      localStorage.setItem(TRIPS_KEY, JSON.stringify(next));
      setTrips(next);
      return true;
    } catch {
      setNotice("Browser storage is unavailable. Your changes were not saved.");
      return false;
    }
  }

  function saveRate() {
    const nextRate = Number(rateDraft);
    if (!Number.isFinite(nextRate) || nextRate <= 0 || nextRate > 5) {
      setNotice("Enter a valid reimbursement rate between $0.01 and $5.00.");
      return;
    }
    try {
      localStorage.setItem(RATE_KEY, String(nextRate));
      setRate(nextRate);
      setSettingsOpen(false);
      setNotice("Rate updated for new trips. Previously saved trips were not changed.");
    } catch {
      setNotice("Unable to save the rate in this browser.");
    }
  }

  function addTrip(event) {
    event.preventDefault();
    if (!from || !to || from === to || miles === null || date < START_DATE) {
      setNotice("Choose two different locations and a date on or after December 1, 2026.");
      return;
    }
    const trip = {
      id: String(Date.now()) + "-" + Math.random().toString(36).slice(2),
      date,
      from_school: from,
      to_school: to,
      miles,
      ratePerMile: rate,
      reimbursement: reimbursement(miles, rate),
      purpose: purpose.trim(),
      roundTrip
    };
    if (persistTrips([trip, ...trips])) {
      setFrom("");
      setTo("");
      setPurpose("");
      setRoundTrip(false);
      setNotice("Trip added. The reimbursement rate is saved with this entry.");
    }
  }

  function removeTrip(id) {
    if (window.confirm("Delete this trip?")) {
      if (persistTrips(trips.filter((trip) => trip.id !== id))) setNotice("Trip deleted.");
    }
  }

  function backupJSON() {
    const payload = { app: "PCSD Mileage Tracker", version: 2, exportedAt: new Date().toISOString(), rate, trips };
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "mileage-backup-" + localToday() + ".json");
    setNotice("Backup downloaded. Keep this file somewhere safe.");
  }

  function importLegacy() {
    let old;
    try {
      old = JSON.parse(localStorage.getItem("trips") || "[]");
    } catch {
      setNotice("The original trip history is not readable in this browser.");
      return;
    }
    const eligible = (Array.isArray(old) ? old : []).map((trip) => normalizeTrip(trip, true)).filter(Boolean);
    if (!eligible.length) {
      setNotice("No original trips dated December 2026 or later were found here.");
      return;
    }
    if (!window.confirm("Import " + eligible.length + " older-app trips from December 2026 onward? Their reimbursement will be calculated at $0.76/mile. Your original data will not be changed.")) return;
    const map = new Map(trips.map((trip) => [trip.id, trip]));
    eligible.forEach((trip) => { if (!map.has(trip.id)) map.set(trip.id, trip); });
    if (persistTrips(Array.from(map.values()))) {
      setShowAll(true);
      setNotice("Imported " + eligible.length + " eligible trips. Original app history remains untouched.");
    }
  }

  async function importBackup(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const records = Array.isArray(parsed) ? parsed : parsed.trips;
      if (!Array.isArray(records)) throw new Error("No trips array was found.");
      const eligible = records.map((trip) => normalizeTrip(trip, !("ratePerMile" in Object(trip)))).filter(Boolean);
      if (!eligible.length) throw new Error("No trips dated December 2026 or later were found.");
      if (!window.confirm("Import " + eligible.length + " eligible trips? Existing entries with the same ID will be kept.")) return;
      const map = new Map(trips.map((trip) => [trip.id, trip]));
      eligible.forEach((trip) => { if (!map.has(trip.id)) map.set(trip.id, trip); });
      if (persistTrips(Array.from(map.values()))) {
        setShowAll(true);
        setNotice("Backup imported. Existing trips have been preserved.");
      }
    } catch (error) {
      setNotice("Import failed: " + error.message);
    }
  }

  async function exportExcel() {
    if (!filteredTrips.length) {
      setNotice("There are no trips in the selected period to export.");
      return;
    }
    setExporting(true);
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "PCSD Mileage Tracker";
      const sheet = workbook.addWorksheet("Mileage Claim");
      sheet.columns = [
        { header: "Date", key: "date", width: 16 },
        { header: "From", key: "from", width: 20 },
        { header: "To", key: "to", width: 20 },
        { header: "Purpose", key: "purpose", width: 36 },
        { header: "Miles", key: "miles", width: 14 },
        { header: "Rate per mile", key: "rate", width: 18 },
        { header: "Reimbursement", key: "amount", width: 20 }
      ];
      [...filteredTrips].reverse().forEach((trip) => {
        sheet.addRow({
          date: trip.date, from: trip.from_school, to: trip.to_school,
          purpose: trip.purpose, miles: trip.miles, rate: trip.ratePerMile, amount: trip.reimbursement
        });
      });
      sheet.addRow({ from: "TOTAL", miles: totalMiles, amount: totalAmount });
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
      sheet.getColumn("rate").numFmt = '"$"0.000';
      sheet.getColumn("amount").numFmt = '"$"#,##0.00';
      sheet.getRow(sheet.rowCount).font = { bold: true };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      const buffer = await workbook.xlsx.writeBuffer();
      triggerDownload(
        new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        "MileageClaim-" + (showAll ? "All" : month) + ".xlsx"
      );
      setNotice("Excel report downloaded for the selected period.");
    } catch (error) {
      setNotice("Excel export failed: " + error.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-blue-700 p-3 text-white"><CarFront size={23} /></div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">PCSD Mileage Tracker</h1>
              <p className="text-sm text-slate-500">December 2026 onward · Version 2</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={backupJSON} className={button + " border border-slate-200 bg-white hover:bg-slate-100"}><FileDown size={16} /> Backup</button>
            <button onClick={() => importRef.current && importRef.current.click()} className={button + " border border-slate-200 bg-white hover:bg-slate-100"}><FileUp size={16} /> Import</button>
            <input ref={importRef} className="hidden" type="file" accept=".json,application/json" onChange={importBackup} aria-label="Import mileage backup JSON" />
            <button onClick={() => setSettingsOpen(!settingsOpen)} className={button + " border border-slate-200 bg-white hover:bg-slate-100"}><Settings2 size={16} /> Rate settings</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6">
        {notice && (
          <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")} className="font-semibold underline">Dismiss</button>
          </div>
        )}

        {settingsOpen && (
          <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Settings2 size={18} /> Reimbursement rate</h2>
            <p className="mb-4 mt-1 text-sm text-slate-500">The current rate is applied to newly saved trips only. Existing entries keep their saved amounts.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block w-44 text-sm font-medium">Dollars per mile
                <input type="number" min="0.01" max="5" step="0.005" value={rateDraft} onChange={(event) => setRateDraft(event.target.value)} className={field + " mt-1"} />
              </label>
              <button onClick={saveRate} className={button + " bg-blue-700 text-white hover:bg-blue-800"}>Save rate</button>
              <button onClick={() => { setRateDraft(String(rate)); setSettingsOpen(false); }} className={button + " border border-slate-200"}>Cancel</button>
            </div>
            <p className="mt-3 text-xs text-slate-500">Rate settings are stored separately in each person's browser.</p>
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500"><Wallet size={16} /> Reimbursement</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-blue-800">{currency(totalAmount)}</p>
            <p className="mt-1 text-xs text-slate-500">For the selected period</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500"><Route size={16} /> Total mileage</p>
            <p className="mt-2 text-3xl font-bold tracking-tight">{Number(totalMiles.toFixed(1)).toLocaleString()} <span className="text-lg font-medium text-slate-400">mi</span></p>
            <p className="mt-1 text-xs text-slate-500">{filteredTrips.length} recorded trips</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500"><CheckCircle2 size={16} /> Current rate</p>
            <p className="mt-2 text-3xl font-bold tracking-tight">{currency(rate)}<span className="text-base font-medium text-slate-400"> / mile</span></p>
            <p className="mt-1 text-xs text-slate-500">Applies to new trips</p>
          </div>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[380px_1fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={20} className="text-blue-700" /> Add a trip</h2>
            <p className="mt-1 text-sm text-slate-500">Your saved school-to-school distances are used automatically.</p>
            <form onSubmit={addTrip} className="mt-6 space-y-4">
              <label className="block text-sm font-semibold">Travel date
                <input type="date" min={START_DATE} value={date} onChange={(event) => setDate(event.target.value)} required className={field + " mt-1.5"} />
              </label>
              <label className="block text-sm font-semibold">From
                <select value={from} onChange={(event) => setFrom(event.target.value)} required className={field + " mt-1.5"}>
                  <option value="">Choose starting location</option>
                  {schools.map((school) => <option key={school} value={school} disabled={school === to}>{school}</option>)}
                </select>
              </label>
              <div className="flex justify-center text-slate-400"><ArrowLeftRight size={18} /></div>
              <label className="block text-sm font-semibold">To
                <select value={to} onChange={(event) => setTo(event.target.value)} required className={field + " mt-1.5"}>
                  <option value="">Choose destination</option>
                  {schools.map((school) => <option key={school} value={school} disabled={school === from}>{school}</option>)}
                </select>
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                <input type="checkbox" checked={roundTrip} onChange={(event) => setRoundTrip(event.target.checked)} className="h-4 w-4 accent-blue-700" />
                Round trip (double the one-way distance)
              </label>
              <label className="block text-sm font-semibold">Purpose <span className="font-normal text-slate-400">(optional)</span>
                <input type="text" maxLength={180} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Device repair, meeting, support..." className={field + " mt-1.5"} />
              </label>
              <div className="rounded-xl bg-blue-50 p-4">
                <div className="flex justify-between gap-3 text-sm"><span className="text-blue-800">Mileage</span><strong>{miles === null ? "—" : miles + " mi"}</strong></div>
                <div className="mt-2 flex justify-between gap-3 text-sm"><span className="text-blue-800">Rate</span><strong>{currency(rate)}/mi</strong></div>
                <div className="mt-3 flex justify-between gap-3 border-t border-blue-200 pt-3"><span className="font-semibold text-blue-900">Reimbursement</span><strong className="text-lg text-blue-900">{estimated === null ? "—" : currency(estimated)}</strong></div>
              </div>
              <button type="submit" disabled={miles === null || !date || date < START_DATE} className={button + " w-full bg-blue-700 py-3 text-white hover:bg-blue-800"}><Plus size={18} /> Save trip</button>
            </form>
          </section>

          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold"><ListChecks size={20} className="text-blue-700" /> Trip history</h2>
                <p className="mt-1 text-sm text-slate-500">Trips from December 1, 2026 onward</p>
              </div>
              <button onClick={exportExcel} disabled={exporting || filteredTrips.length === 0} className={button + " bg-emerald-700 text-white hover:bg-emerald-800"}><Download size={16} /> {exporting ? "Exporting..." : "Export Excel"}</button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-5">
              <label className="flex items-center gap-2 text-sm text-slate-600"><CalendarDays size={16} /> Month
                <input type="month" min="2026-12" value={month} disabled={showAll} onChange={(event) => setMonth(event.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm disabled:opacity-50" />
              </label>
              <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} className="h-4 w-4 accent-blue-700" /> All months
              </label>
            </div>

            {filteredTrips.length ? (
              <div className="divide-y divide-slate-100">
                {filteredTrips.map((trip) => (
                  <div key={trip.id} className="flex items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm">{trip.from_school} → {trip.to_school}</strong>
                        {trip.roundTrip && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Round trip</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{prettyDate(trip.date)} · {trip.miles} mi · {currency(trip.ratePerMile)}/mi</p>
                      {trip.purpose && <p className="mt-1 truncate text-sm text-slate-500">{trip.purpose}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <strong className="text-sm text-blue-800">{currency(trip.reimbursement)}</strong>
                      <button type="button" title="Delete trip" aria-label={"Delete " + trip.from_school + " to " + trip.to_school} onClick={() => removeTrip(trip.id)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-14 text-center">
                <CarFront size={36} className="mx-auto text-slate-300" />
                <h3 className="mt-3 font-semibold">No trips for this period</h3>
                <p className="mt-1 text-sm text-slate-500">Add your first trip or choose a different month.</p>
              </div>
            )}
            {legacyCount > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm text-amber-900">{legacyCount} eligible trip(s) were found from the original app in this browser.</p>
                <button onClick={importLegacy} className="mt-2 text-sm font-semibold text-amber-900 underline">Import December 2026+ trips from V1</button>
              </div>
            )}
            <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Trips and rate settings are saved in this browser only. Use Backup regularly, especially before switching devices or clearing browser data. Import lets you restore a JSON backup.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
