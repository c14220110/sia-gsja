'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import 'leaflet/dist/leaflet.css';
import { Compass, Layers, MapPin, Maximize2, Satellite } from 'lucide-react';

export interface MapSatelitBranch {
  id: number;
  name: string;
  branchCode: string;
  address?: string | null;
  lat: number;
  lng: number;
  allowedRadiusMeters: number;
}

interface SatelitGeofenceMapProps {
  branches: MapSatelitBranch[];
  selectedBranchId?: number | null;
  onSelectBranch?: (branch: MapSatelitBranch) => void;
  className?: string;
}

type MapTileMode = 'SATELLITE' | 'STREETS' | 'DARK';

function escapeHtml(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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

export const SatelitGeofenceMap: React.FC<SatelitGeofenceMapProps> = ({
  branches,
  selectedBranchId,
  onSelectBranch,
  className = '',
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const labelLayerRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const circlesRef = useRef<any[]>([]);
  const [activeMode, setActiveMode] = useState<MapTileMode>('SATELLITE');
  const [isMapReady, setIsMapReady] = useState(false);
  const [focusedBranchId, setFocusedBranchId] = useState<number | null>(selectedBranchId ?? null);

  useEffect(() => {
    if (selectedBranchId !== undefined) {
      setFocusedBranchId(selectedBranchId);
    }
  }, [selectedBranchId]);

  const getTileConfig = (mode: MapTileMode) => {
    switch (mode) {
      case 'SATELLITE':
        return {
          base: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          labels:
            'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          attribution: '&copy; Esri',
          maxZoom: 19,
        };
      case 'DARK':
        return {
          base: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
          labels: null,
          attribution: '&copy; CARTO',
          maxZoom: 19,
        };
      case 'STREETS':
      default:
        return {
          base: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
          labels: null,
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        };
    }
  };

  const fitAllBranches = useCallback(async () => {
    if (!mapInstanceRef.current || !mapContainerRef.current || branches.length === 0) return;
    try {
      const L = (await import('leaflet')).default;
      ensureLeafletPosSafety(L);
      if (!mapInstanceRef.current || !mapInstanceRef.current.getContainer()) return;
      mapInstanceRef.current.stop();
      if (branches.length === 1) {
        mapInstanceRef.current.setView([branches[0].lat, branches[0].lng], 16, { animate: true });
      } else {
        const bounds = L.latLngBounds(branches.map((b) => [b.lat, b.lng] as [number, number]));
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 16, animate: true });
      }
      setFocusedBranchId(null);
    } catch {}
  }, [branches]);

  const focusBranch = useCallback(
    (b: MapSatelitBranch) => {
      if (!mapInstanceRef.current || !mapContainerRef.current) return;
      setFocusedBranchId(b.id);
      if (onSelectBranch) onSelectBranch(b);
      try {
        if (!mapInstanceRef.current.getContainer()) return;
        mapInstanceRef.current.stop();
        mapInstanceRef.current.flyTo([b.lat, b.lng], 17, {
          duration: 0.8,
          easeLinearity: 0.25,
        });
      } catch {}
    },
    [onSelectBranch]
  );

  useEffect(() => {
    let isCancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const initMap = async () => {
      if (!mapContainerRef.current || mapInstanceRef.current) return;
      try {
        const L = (await import('leaflet')).default;
        ensureLeafletPosSafety(L);
        if (isCancelled || !mapContainerRef.current || mapInstanceRef.current) return;

        const initialCenter: [number, number] =
          branches.length > 0 ? [branches[0].lat, branches[0].lng] : [-7.257285, 112.752546];

        const map = L.map(mapContainerRef.current, {
          center: initialCenter,
          zoom: 13,
          zoomControl: false,
          attributionControl: false,
        });

        L.control.zoom({ position: 'bottomright' }).addTo(map);
        mapInstanceRef.current = map;

        const tileConf = getTileConfig(activeMode);
        tileLayerRef.current = L.tileLayer(tileConf.base, {
          attribution: tileConf.attribution,
          maxZoom: tileConf.maxZoom,
        }).addTo(map);

        if (tileConf.labels) {
          labelLayerRef.current = L.tileLayer(tileConf.labels, {
            maxZoom: tileConf.maxZoom,
            opacity: 0.85,
          }).addTo(map);
        }

        resizeObserver = new ResizeObserver(() => {
          if (mapInstanceRef.current && mapInstanceRef.current.getContainer()) {
            try {
              mapInstanceRef.current.invalidateSize();
            } catch {}
          }
        });
        resizeObserver.observe(mapContainerRef.current);

        setIsMapReady(true);
      } catch (err) {
        console.error('Leaflet map init error:', err);
      }
    };

    initMap();

    return () => {
      isCancelled = true;
      resizeObserver?.disconnect();
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.stop();
          mapInstanceRef.current.closePopup();
          mapInstanceRef.current.clearAllEventListeners();
          mapInstanceRef.current.remove();
        } catch {}
        mapInstanceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const updateTile = async () => {
      if (!mapInstanceRef.current) return;
      try {
        const L = (await import('leaflet')).default;
        const conf = getTileConfig(activeMode);

        if (tileLayerRef.current) mapInstanceRef.current.removeLayer(tileLayerRef.current);
        if (labelLayerRef.current) {
          mapInstanceRef.current.removeLayer(labelLayerRef.current);
          labelLayerRef.current = null;
        }

        tileLayerRef.current = L.tileLayer(conf.base, {
          attribution: conf.attribution,
          maxZoom: conf.maxZoom,
        }).addTo(mapInstanceRef.current);

        if (conf.labels) {
          labelLayerRef.current = L.tileLayer(conf.labels, {
            maxZoom: conf.maxZoom,
            opacity: 0.85,
          }).addTo(mapInstanceRef.current);
        }
      } catch {}
    };

    if (isMapReady) updateTile();
  }, [activeMode, isMapReady]);

  useEffect(() => {
    const renderOverlays = async () => {
      if (!mapInstanceRef.current || !isMapReady) return;
      try {
        const L = (await import('leaflet')).default;
        ensureLeafletPosSafety(L);
        if (!mapInstanceRef.current || !mapInstanceRef.current.getContainer()) return;

        mapInstanceRef.current.stop();
        mapInstanceRef.current.closePopup();

        circlesRef.current.forEach((c) => {
          try {
            mapInstanceRef.current.removeLayer(c);
          } catch {}
        });
        markersRef.current.forEach((m) => {
          try {
            mapInstanceRef.current.removeLayer(m);
          } catch {}
        });
        circlesRef.current = [];
        markersRef.current = [];

        branches.forEach((b) => {
          const isSelected = focusedBranchId === b.id;
          const color = isSelected ? '#38bdf8' : '#10b981';

          const circle = L.circle([b.lat, b.lng], {
            radius: b.allowedRadiusMeters,
            color,
            weight: isSelected ? 3 : 2,
            opacity: 0.95,
            fillColor: color,
            fillOpacity: isSelected ? 0.3 : 0.18,
            dashArray: isSelected ? '4, 6' : '6, 8',
          }).addTo(mapInstanceRef.current);

          const innerCore = L.circle([b.lat, b.lng], {
            radius: Math.max(10, b.allowedRadiusMeters * 0.35),
            color,
            weight: 1,
            opacity: 0.8,
            fillColor: color,
            fillOpacity: 0.25,
          }).addTo(mapInstanceRef.current);

          circlesRef.current.push(circle, innerCore);

          const safeCode = escapeHtml(b.branchCode || b.name);
          const safeName = escapeHtml(b.name);
          const iconHtml = `
            <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer; transform: translate(-50%, -50%);">
              <div style="
                position: relative; z-index: 10; display: flex; align-items: center; gap: 5px;
                padding: 4px 8px; border-radius: 9999px;
                background: rgba(15, 23, 42, 0.92);
                color: ${isSelected ? '#38bdf8' : '#34d399'};
                border: 1.5px solid ${isSelected ? '#38bdf8' : 'rgba(16, 185, 129, 0.75)'};
                box-shadow: 0 4px 15px rgba(0,0,0,0.4);
                font-family: monospace; font-size: 11px; font-weight: 800; white-space: nowrap;
              ">
                <span style="display:inline-block;width:6px;height:6px;border-radius:9999px;background:${isSelected ? '#38bdf8' : '#10b981'};"></span>
                <span>${safeCode}</span>
              </div>
              <div style="
                width: 10px; height: 10px; border-radius: 9999px;
                background: ${isSelected ? '#38bdf8' : '#10b981'};
                border: 2px solid #ffffff; margin-top: 2px; z-index: 10;
              "></div>
            </div>
          `;

          const customIcon = L.divIcon({
            html: iconHtml,
            className: 'gsja-satelit-marker',
            iconSize: [0, 0],
          });

          const marker = L.marker([b.lat, b.lng], { icon: customIcon }).addTo(mapInstanceRef.current);
          const popupContent = `
            <div style="font-family: system-ui, sans-serif; min-width: 190px; padding: 2px;">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                <span style="font-family:monospace;font-size:10px;font-weight:800;background:#f1f5f9;color:#334155;padding:2px 6px;border-radius:4px;">${safeCode}</span>
                <span style="font-size:10px;font-weight:700;color:#059669;background:#ecfdf5;padding:2px 6px;border-radius:9999px;">Aktif</span>
              </div>
              <h4 style="margin:0 0 4px 0;font-size:13px;font-weight:800;color:#0f172a;">${safeName}</h4>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px;font-size:10px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                  <span style="color:#64748b;">Radius Geofence:</span>
                  <strong style="color:#059669;">${b.allowedRadiusMeters} meter</strong>
                </div>
                <div style="display:flex;justify-content:space-between;">
                  <span style="color:#64748b;">GPS:</span>
                  <span style="font-family:monospace;font-weight:700;color:#334155;">${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}</span>
                </div>
              </div>
            </div>
          `;

          marker.bindPopup(popupContent, { offset: [0, -14], closeButton: false });
          marker.on('click', () => focusBranch(b));
          circle.on('click', () => focusBranch(b));
          markersRef.current.push(marker);
        });

        if (!focusedBranchId && branches.length > 0) {
          fitAllBranches();
        }
      } catch (err) {
        console.error('Overlay render error:', err);
      }
    };

    renderOverlays();
  }, [branches, focusedBranchId, isMapReady, fitAllBranches, focusBranch]);

  return (
    <div
      className={`relative isolate w-full rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-900 h-[340px] sm:h-[400px] ${className}`}
      style={{ minHeight: '320px' }}
    >
      {/* Top HUD */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-[500] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-slate-950/85 backdrop-blur-md border border-slate-800 text-white px-3 py-1.5 rounded-full shadow-lg">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="text-[11px] font-bold">Radar Geofence</span>
          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/80 border border-emerald-500/40 px-1.5 py-0.5 rounded font-bold">
            {branches.length} SATELIT
          </span>
        </div>

        <div className="pointer-events-auto flex items-center bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-full p-1 shadow-lg gap-0.5">
          <button
            type="button"
            onClick={() => setActiveMode('SATELLITE')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
              activeMode === 'SATELLITE' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            <span>Satelit</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('STREETS')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
              activeMode === 'STREETS' ? 'bg-blue-500 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Jalan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('DARK')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
              activeMode === 'DARK' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
          <div className="w-px h-4 bg-slate-700 mx-1" />
          <button
            type="button"
            onClick={fitAllBranches}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-300 hover:text-white hover:bg-slate-800/60 transition-all cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pusatkan</span>
          </button>
        </div>
      </div>

      {/* Bottom Quick Focus Bar */}
      {branches.length > 0 && (
        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-[500] pointer-events-none flex items-center justify-start overflow-x-auto gap-1.5 pb-0.5">
          <div className="pointer-events-auto flex items-center gap-1.5 bg-slate-950/90 backdrop-blur-md border border-slate-800 p-1.5 rounded-2xl shadow-xl max-w-full overflow-x-auto">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 shrink-0 flex items-center gap-1">
              <Compass className="w-3 h-3 text-emerald-400" />
              <span>Fokus:</span>
            </span>
            {branches.map((b) => {
              const isSelected = focusedBranchId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => focusBranch(b)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-emerald-500 text-slate-950 shadow-md font-black'
                      : 'bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700/60'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-slate-950' : 'bg-emerald-400'}`} />
                  <span>{b.name}</span>
                  <span
                    className={`text-[10px] font-mono px-1 rounded ${
                      isSelected ? 'bg-slate-900/30 text-slate-950' : 'bg-slate-800 text-emerald-400'
                    }`}
                  >
                    {b.allowedRadiusMeters}m
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div ref={mapContainerRef} className="w-full h-full z-0" />
    </div>
  );
};
