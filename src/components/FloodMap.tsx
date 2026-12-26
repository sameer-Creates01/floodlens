"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { DELHI_MAP_CENTER } from "@/lib/demo-data";
import { RISK_COLORS, type FloodReportPublic } from "@/lib/types";

interface FloodMapProps {
  reports: FloodReportPublic[];
  selectedReportId: string | null;
  onSelectReport: (report: FloodReportPublic) => void;
  pickMode: boolean;
  pickedLocation: { lat: number; lng: number } | null;
  onPickLocation: (coords: { lat: number; lng: number }) => void;
  focusCoords: { lat: number; lng: number; zoom?: number; nonce: number } | null;
}

function createPinHtml(report: FloodReportPublic, isSelected: boolean): string {
  const color = RISK_COLORS[report.risk_rating];
  const size = isSelected ? 34 : 28;
  const ring = isSelected ? `box-shadow:0 0 0 4px rgba(15,23,42,0.28), 0 3px 10px rgba(0,0,0,0.35);` : `box-shadow:0 2px 8px rgba(0,0,0,0.32);`;
  const waveBadge = report.moving_water
    ? `<span style="position:absolute;top:-5px;right:-6px;width:13px;height:13px;border-radius:999px;background:#0f172a;color:#fde047;font-size:8px;font-weight:900;display:flex;align-items:center;justify-content:center;border:1.5px solid #fff;">~</span>`
    : "";
  const demoTag = report.is_demo
    ? `<span style="margin-top:2px;background:#0f172a;color:#fef08a;font-size:8px;font-weight:800;letter-spacing:0.04em;padding:1px 4px;border-radius:4px;white-space:nowrap;border:1px solid rgba(255,255,255,0.75);">DEMO</span>`
    : "";

  const labelChar =
    report.risk_rating === "uncertain"
      ? "?"
      : report.depth_class === "waist"
        ? "W"
        : report.depth_class === "knee"
          ? "K"
          : "A";

  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -82%);pointer-events:auto;cursor:pointer;">
      <div style="position:relative;width:${size}px;height:${size}px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:${color};border:2.5px solid #ffffff;${ring}display:flex;align-items:center;justify-content:center;">
        <span style="transform:rotate(45deg);color:#ffffff;font-size:${isSelected ? 13 : 11}px;font-weight:800;line-height:1;">${labelChar}</span>
        ${waveBadge}
      </div>
      ${demoTag}
    </div>
  `;
}

function createPickedPinHtml(): string {
  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -90%);">
      <div style="width:24px;height:24px;border-radius:999px;background:#0f172a;border:3px solid #38bdf8;box-shadow:0 3px 10px rgba(0,0,0,0.4);"></div>
      <span style="margin-top:2px;background:#0f172a;color:#e0f2fe;font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;white-space:nowrap;">Pinned</span>
    </div>
  `;
}

export default function FloodMap({
  reports,
  selectedReportId,
  onSelectReport,
  pickMode,
  pickedLocation,
  onPickLocation,
  focusCoords,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pickedMarkerRef = useRef<L.Marker | null>(null);
  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPickLocation);
  const onSelectRef = useRef(onSelectReport);

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);

  useEffect(() => {
    onPickRef.current = onPickLocation;
  }, [onPickLocation]);

  useEffect(() => {
    onSelectRef.current = onSelectReport;
  }, [onSelectReport]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DELHI_MAP_CENTER,
      zoom: 11,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (pickModeRef.current) {
        onPickRef.current({
          lat: Math.round(e.latlng.lat * 1_000_000) / 1_000_000,
          lng: Math.round(e.latlng.lng * 1_000_000) / 1_000_000,
        });
      }
    });

    mapRef.current = map;

    // Ensure proper sizing after flex layout mounts on mobile viewports
    const t = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      pickedMarkerRef.current = null;
    };
  }, []);

  // Update cursor style in pick mode
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = pickMode ? "crosshair" : "";
  }, [pickMode]);

  // Render report pins
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const report of reports) {
      const icon = L.divIcon({
        className: "floodlens-pin",
        html: createPinHtml(report, report.id === selectedReportId),
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([report.lat, report.lng], {
        icon,
        title: `${report.area_label ?? "Flood report"} (${report.risk_label})`,
      });

      marker.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        if (pickModeRef.current) {
          onPickRef.current({
            lat: Math.round(e.latlng.lat * 1_000_000) / 1_000_000,
            lng: Math.round(e.latlng.lng * 1_000_000) / 1_000_000,
          });
          return;
        }
        onSelectRef.current(report);
      });

      marker.addTo(layer);
    }
  }, [reports, selectedReportId]);

  // Render user-picked location marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!pickedLocation) {
      if (pickedMarkerRef.current) {
        pickedMarkerRef.current.remove();
        pickedMarkerRef.current = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: "floodlens-pin",
      html: createPickedPinHtml(),
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    if (pickedMarkerRef.current) {
      pickedMarkerRef.current.setLatLng([pickedLocation.lat, pickedLocation.lng]);
    } else {
      pickedMarkerRef.current = L.marker(
        [pickedLocation.lat, pickedLocation.lng],
        { icon, interactive: false, zIndexOffset: 1000 }
      ).addTo(map);
    }
  }, [pickedLocation]);

  // Handle programmatic pan/zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoords) return;
    map.setView([focusCoords.lat, focusCoords.lng], focusCoords.zoom ?? 14, {
      animate: true,
    });
  }, [focusCoords]);

  return (
    <div
      ref={containerRef}
      id="floodlens-map"
      className="w-full h-full"
      aria-label="Live flood risk map"
    />
  );
}
