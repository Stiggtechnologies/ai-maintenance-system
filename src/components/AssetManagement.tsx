import { useState, useEffect } from "react";
import { Upload, Search, Package, MapPin, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { CSVImportWizard } from "./CSVImportWizard";
import { supabase } from "../lib/supabase";
import { assetNameOrTagFilter } from "../lib/asset-register-search";
import { platformService } from "../services/platform";
import { PageHeader } from "./ui";

interface Asset {
  id: string;
  name: string;
  asset_tag: string | null;
  tag: string | null;
  asset_class: string | null;
  area: string | null;
  status: string;
  criticality: string;
  manufacturer: string;
  model: string;
  asset_classes?: { name: string };
  asset_locations?: { name: string };
  sites?: { name: string };
}

const statusStyles: Record<string, string> = {
  operational:
    "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
  degraded: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
  failed: "bg-red-500/10 text-red-400 border border-red-500/20",
  maintenance: "bg-teal-500/10 text-teal-400 border border-teal-500/20",
  decommissioned: "bg-slate-500/10 text-slate-400 border border-slate-500/20",
};

const criticalityDot: Record<string, string> = {
  critical: "bg-red-400",
  high: "bg-orange-400",
  medium: "bg-teal-400",
  low: "bg-slate-500",
};

const PAGE_SIZE = 50;

export function AssetManagement() {
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    async function loadPage() {
      try {
        const context = await platformService.getCurrentUserContext();
        if (!context) throw new Error("Workspace access is required to load the asset register.");
        let query = supabase.from("assets")
          .select("*, asset_classes(name), asset_locations(name), sites(name)", { count: "exact" })
          .eq("organization_id", context.organization_id);
        if (filterStatus !== "all") query = query.eq("status", filterStatus);
        const term = searchTerm.trim();
        if (term) query = query.or(assetNameOrTagFilter(term));
        const start = page * PAGE_SIZE;
        const result = await query.order("name").order("id")
          .range(start, start + PAGE_SIZE - 1).abortSignal(controller.signal);
        if (result.error) throw new Error("The asset register could not be loaded.");
        if (controller.signal.aborted) return;
        const count = result.count ?? 0;
        if (page > 0 && start >= count) setPage(Math.max(0, Math.ceil(count / PAGE_SIZE) - 1));
        setAssets(result.data ?? []);
        setTotal(count);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "The asset register could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    const timer = window.setTimeout(() => void loadPage(), searchTerm.trim() ? 150 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [filterStatus, searchTerm, page, revision]);

  return (
    <div className="space-y-6 relative z-10">
      <PageHeader
        icon={Package}
        title="Asset Management"
        subtitle={loading ? "Loading assets…" : error ? "Asset register" : `${total} ${searchTerm.trim() || filterStatus !== "all" ? "matching assets" : "assets registered"}`}
        actions={
          <button
            onClick={() => setShowImportWizard(true)}
            className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-500 text-sm font-medium transition-colors"
          >
            <Upload size={16} /> Import CSV
          </button>
        }
      />

      {/* Search + Filter */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            placeholder="Search assets by name or tag..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
            className="w-full pl-9 pr-4 py-2.5 bg-white/4 border border-white/6 rounded-lg text-sm text-industrial-text placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500/30 transition-colors"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => { setFilterStatus(e.target.value); setPage(0); }}
          className="px-3 py-2.5 bg-white/4 border border-white/6 rounded-lg text-sm text-industrial-text focus:outline-hidden focus:ring-2 focus:ring-teal-500/40"
        >
          <option value="all">All Statuses</option>
          <option value="operational">Operational</option>
          <option value="degraded">Degraded</option>
          <option value="failed">Failed</option>
          <option value="maintenance">Maintenance</option>
        </select>
      </div>

      {/* Asset Grid */}
      {loading ? <p role="status">Loading asset register…</p> : error ? (
        <div role="alert">{error} <button onClick={() => setRevision(value => value + 1)}>Retry</button></div>
      ) : assets.length === 0 ? (
        <div className="glass border border-white/6 rounded-xl text-center py-16">
          <Package size={48} className="mx-auto mb-3 text-slate-400" />
          <p className="text-slate-400">
            {searchTerm.trim() || filterStatus !== "all" ? "No assets match these filters." : "Import assets using CSV to get started."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assets.map((asset) => {
            const tag = asset.asset_tag || asset.tag;
            const className = asset.asset_classes?.name || asset.asset_class;
            const location = asset.asset_locations?.name || asset.area;
            return (
              <Link
                key={asset.id}
                to={"/assets/" + encodeURIComponent(asset.id)}
                className="glass border border-white/6 rounded-xl p-5 cursor-pointer transition-all duration-300 hover:border-teal-500/30 hover:shadow-[0_0_20px_rgba(20,184,166,0.06)] group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-industrial-text group-hover:text-teal-300 transition-colors truncate">
                      {asset.name}
                    </h3>
                    {tag && (
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        {tag}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 ml-2">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusStyles[asset.status] || "bg-slate-500/10 text-slate-400 border border-slate-500/20"}`}
                    >
                      {asset.status}
                    </span>
                    <ChevronRight
                      size={14}
                      className="text-slate-400 group-hover:text-teal-400 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-400">
                  {className && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="shrink-0">Class</span>
                      <span
                        className="text-slate-300 truncate"
                        title={className}
                      >
                        {className}
                      </span>
                    </div>
                  )}
                  {asset.manufacturer && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="shrink-0">Manufacturer</span>
                      <span
                        className="text-slate-300 truncate"
                        title={`${asset.manufacturer} ${asset.model}`}
                      >
                        {asset.manufacturer} {asset.model}
                      </span>
                    </div>
                  )}
                  {location && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-1 shrink-0">
                        <MapPin size={10} /> Location
                      </span>
                      <span
                        className="text-slate-300 truncate"
                        title={location}
                      >
                        {location}
                      </span>
                    </div>
                  )}
                  {asset.criticality && (
                    <div className="flex items-center justify-between">
                      <span>Criticality</span>
                      <span className="flex items-center gap-1.5 text-slate-300 capitalize">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${criticalityDot[asset.criticality] || "bg-slate-500"}`}
                        />
                        {asset.criticality}
                      </span>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {!loading && !error && total > PAGE_SIZE && (
        <nav aria-label="Asset register pages" className="flex items-center gap-4 text-sm">
          <button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
          <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}</span>
          <button disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage(value => value + 1)}>Next</button>
        </nav>
      )}
      {showImportWizard && (
        <CSVImportWizard
          onClose={() => setShowImportWizard(false)}
          onComplete={() => {
            setShowImportWizard(false);
            setPage(0);
            setRevision(value => value + 1);
          }}
        />
      )}
    </div>
  );
}
