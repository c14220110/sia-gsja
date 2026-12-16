'use client';

import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { Locate, Map as MapIcon, Satellite } from 'lucide-react';

export interface SatelitLocationPickerMapProps {
  lat: number;
  lng: number;
  radius: number;
  onChangeLocation: (lat: number, lng: number) => void;
  className?: string;
}

type PickerMode = 'SATELLITE' | 'STREETS';

const isValidCoord = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

function ensureLeafletPosSafety(L: any) {
  if (!L || L._patchedPosSafety) return;

  if (L.Map && L.Map.prototype) {
    const origGetMapPanePos = L.Map.prototype._getMapPanePos;
    L.Map.prototype._getMapPanePos = function () {
      if (!this._mapPane) return new L.Point(0, 0);
      try {
        return origGetMapPanePos.call(this) || new L.Point(0, 0);
      } catch {
        return new L.Point(0, 0);
      }
    };
  }

  if (L.Popup && L.Popup.prototype) {
    const origAnimateZoom = L.Popup.prototype._animateZoom;
    L.Popup.prototype._animateZoom = function (e: any) {
      if (!this._container || !this._map) return;
      try {
        return origAnimateZoom.call(this, e);
      } catch {}
    };

    const origAdjustPan = L.Popup.prototype._adjustPan;
    L.Popup.prototype._adjustPan = function () {
      if (!this._container || !this._map) return;
      try {
        return origAdjustPan.call(this);
      } catch {}
    };
  }

  if (L.PosAnimation && L.PosAnimation.prototype) {
    const origRun = L.PosAnimation.prototype.run;
    L.PosAnimation.prototype.run = function (el: any, newPos: any, duration: any, easeLinearity: any) {
      if (!el) return this;
      try {
        return origRun.call(this, el, newPos, duration, easeLinearity);
      } catch {
        return this;
      }
    };
  }

  L._patchedPosSafety = true;
}

export const SatelitLocationPickerMap: React.FC<SatelitLocationPickerMapProps> = ({
  lat,
  lng,
  radius,
  onChangeLocation,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const LRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const outerRef = useRef<any>(null);
  const innerRef = useRef<any>(null);
  const baseLayerRef = useRef<any>(null);
  const labelLayerRef = useRef<any>(null);
  const isDraggingRef = useRef(false);
  const onChangeRef = useRef(onChangeLocation);
  const latestRef = useRef({ lat, lng, radius });
  const [mode, setMode] = useState<PickerMode>('SATELLITE');
  const [ready, setReady] = useState(false);

  onChangeRef.current = onChangeLocation;
  latestRef.current = { lat, lng, radius };

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const init = async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      ensureLeafletPosSafety(L);
      if (cancelled || !containerRef.current || mapRef.current) return;
      LRef.current = L;

      const start = latestRef.current;
      const center: [number, number] = isValidCoord(start.lat, start.lng)
        ? [start.lat, start.lng]
        : [-7.257285, 112.752546];

      const map = L.map(containerRef.current, {
        center,
        zoom: 18,
        maxZoom: 19,
        zoomControl: true,
        attributionControl: false,
      });
      mapRef.current = map;

      const outer = L.circle(center, {
        radius: start.radius,
        color: '#10b981',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 0.18,
        interactive: false,
      }).addTo(map);
      const inner = L.circle(center, {
        radius: Math.max(start.radius * 0.12, 1),
        color: '#ffffff',
        weight: 1,
        fillColor: '#10b981',
        fillOpacity: 0.55,
        interactive: false,
      }).addTo(map);
      outerRef.current = outer;
      innerRef.current = inner;

      const icon = L.divIcon({
        className: '',
        html: '<div style="width:22px;height:22px;border-radius:9999px;background:#10b981;border:3px solid #fff;box-shadow:0 0 0 3px rgba(16,185,129,.45),0 4px 10px rgba(0,0,0,.4);cursor:grab"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker(center, { icon, draggable: true, autoPan: true }).addTo(map);
      markerRef.current = marker;

      const syncShapes = (p: { lat: number; lng: number }) => {
        outer.setLatLng(p);
        inner.setLatLng(p);
      };

      marker.on('dragstart', () => {
        isDraggingRef.current = true;
      });
      marker.on('drag', () => {
        const p = marker.getLatLng();
        syncShapes(p);
        onChangeRef.current(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
      });
      marker.on('dragend', () => {
        isDraggingRef.current = false;
      });
      map.on('click', (e: any) => {
        const p = e.latlng;
        marker.setLatLng(p);
        syncShapes(p);
        onChangeRef.current(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
      });

      map.fitBounds(outer.getBounds(), { padding: [24, 24], maxZoom: 19 });

      resizeObserver = new ResizeObserver(() => {
        if (mapRef.current && mapRef.current.getContainer()) {
          try {
            mapRef.current.invalidateSize();
          } catch {}
        }
      });
      resizeObserver.observe(containerRef.current);
      timer = setTimeout(() => {
        if (mapRef.current && mapRef.current.getContainer()) {
          try {
            mapRef.current.invalidateSize();
          } catch {}
        }
      }, 200);
      setReady(true);
    };

    init();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      resizeObserver?.disconnect();
      if (mapRef.current) {
        try {
          mapRef.current.stop();
          mapRef.current.clearAllEventListeners();
          mapRef.current.remove();
        } catch {}
        mapRef.current = null;
      }
      markerRef.current = null;
      outerRef.current = null;
      innerRef.current = null;
      baseLayerRef.current = null;
      labelLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }
    if (mode === 'SATELLITE') {
      baseLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19 }
      ).addTo(map);
      labelLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19 }
      ).addTo(map);
    } else {
      baseLayerRef.current = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 19 }
      ).addTo(map);
    }
    baseLayerRef.current.bringToBack();
  }, [mode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !markerRef.current || isDraggingRef.current) return;
    if (!isValidCoord(lat, lng)) return;
    const cur = markerRef.current.getLatLng();
    if (Math.abs(cur.lat - lat) < 1e-7 && Math.abs(cur.lng - lng) < 1e-7) return;
    const p: [number, number] = [lat, lng];
    markerRef.current.setLatLng(p);
    outerRef.current?.setLatLng(p);
    innerRef.current?.setLatLng(p);
    if (!map.getBounds().contains(p)) {
      map.flyTo(p, Math.max(map.getZoom(), 17), { duration: 1 });
    }
  }, [lat, lng, ready]);

  useEffect(() => {
    if (!ready || !outerRef.current) return;
    const r = Number.isFinite(radius) ? Math.min(1000, Math.max(10, radius)) : 100;
    outerRef.current.setRadius(r);
    innerRef.current?.setRadius(Math.max(r * 0.12, 1));
    const map = mapRef.current;
    if (map && !map.getBounds().contains(outerRef.current.getBounds())) {
      map.fitBounds(outerRef.current.getBounds(), { padding: [24, 24], maxZoom: 19, animate: true });
    }
  }, [radius, ready]);

  const recenter = () => {
    const map = mapRef.current;
    if (!map || !outerRef.current) return;
    map.flyToBounds(outerRef.current.getBounds(), { padding: [24, 24], maxZoom: 19, duration: 0.8 });
  };

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 ${className}`}>
      <div ref={containerRef} className="absolute inset-0 z-0" />
      {!ready && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-xs font-bold text-slate-300 animate-pulse">
          MEMUAT PETA SATELIT...
        </div>
      )}
      <div className="absolute top-2 right-2 z-[500] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setMode(mode === 'SATELLITE' ? 'STREETS' : 'SATELLITE')}
          className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow hover:bg-white cursor-pointer"
        >
          {mode === 'SATELLITE' ? <MapIcon className="h-3 w-3" /> : <Satellite className="h-3 w-3" />}
          <span>{mode === 'SATELLITE' ? 'Peta Jalan' : 'Satelit'}</span>
        </button>
        <button
          type="button"
          onClick={recenter}
          className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow hover:bg-white cursor-pointer"
        >
          <Locate className="h-3 w-3" />
          <span>Pusatkan</span>
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 z-[500] rounded-md bg-slate-900/75 px-2 py-1 text-[10px] font-semibold text-white">
        Geser pin atau klik atap gedung
      </div>
    </div>
  );
};
