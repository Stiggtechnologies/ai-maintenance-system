/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, MapPin, Tag } from "lucide-react";
import { supabase } from "../lib/supabase";
import { listAssetConditionReadings } from "../services/conditionStateService";
import { FieldFailureCapture } from "../components/FieldFailureCapture";
import { AssetQrLabel } from "../components/AssetQrLabel";
import { AssetOperatingDuty } from "../components/AssetOperatingDuty";
import { OperatorRounds } from "../components/OperatorRounds";
import { AssetOperationalMonitor } from "../components/AssetOperationalMonitor";

export function AssetDetailPage() {
  const { assetId } = useParams<{ assetId: string }>();
  const navigate = useNavigate();
  const [asset, setAsset] = useState<any>(null);
  const [healthHistory, setHealthHistory] = useState<any[]>([]);
  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
    "overview" | "monitor" | "health" | "work" | "criticality"
  >("overview");

  useEffect(() => {
    if (assetId) loadAssetData(assetId);
  }, [assetId]);

  const loadAssetData = async (id: string) => {
    try {
      // Criticality is read from the live assets.criticality column. The
      // scored profile table this page used to query
      // (asset_criticality_profiles) exists only in _legacy_migrations, so
      // the read returned null for every asset in every tenant and the
      // criticality tab apologised forever.
      //
      // Accept either a UUID (deep links from the register) or an asset tag
      // (human-shared links like /assets/T301). Try id first, then fall back
      // to a tag lookup so tag-based links no longer 404 (U14).
      const baseSelect =
        "*, asset_classes(name), asset_locations(name), sites(name)";
      const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
      const keys = uuid ? ["id", "asset_tag", "tag"] : ["asset_tag", "tag"];
      let record = null;
      for (const key of keys) {
        const { data, error } = await supabase.from("assets").select(baseSelect).eq(key, id).maybeSingle();
        if (error) throw error;
        if (data) {
          record = data;
          break;
        }
      }
      setAsset(record);
      const assetId = record?.id;
      if (!assetId) {
        setLoading(false);
        return;
      }
      const [readings, woRes] = await Promise.all([
        listAssetConditionReadings(assetId, 50),
        supabase
          .from("work_orders")
          .select("*")
          .eq("asset_id", assetId)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      setHealthHistory(readings);
      if (woRes.data) setWorkOrders(woRes.data);
    } catch (error) {
      console.error("Error loading asset:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading)
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">Loading asset details...</div>
      </div>
    );
  if (!asset)
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">Asset not found</div>
      </div>
    );

  const tag = asset.asset_tag || asset.tag;
  const className = asset.asset_classes?.name || asset.asset_class;
  const location = asset.asset_locations?.name || asset.area;

  const statusColors: Record<string, string> = {
    operational:
      "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
    degraded: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
    failed: "bg-red-500/10 text-red-400 border border-red-500/20",
    maintenance: "bg-teal-500/10 text-teal-400 border border-teal-500/20",
    decommissioned: "bg-[#1A2030] text-slate-400",
  };

  const priorityColors: Record<string, string> = {
    critical: "text-red-400",
    high: "text-orange-600",
    medium: "text-teal-400",
    low: "text-slate-400",
  };

  const tabs = [
    { id: "overview" as const, label: "Overview" },
    { id: "monitor" as const, label: "Operational Monitor" },
    {
      id: "health" as const,
      label: "Health History",
      count: healthHistory.length,
    },
    { id: "work" as const, label: "Work Orders", count: workOrders.length },
    { id: "criticality" as const, label: "Criticality" },
  ];

  const latestHealth = healthHistory[0];

  return (
    <div className="space-y-6">
      {/* Back + Header */}
      <div>
        <button
          onClick={() => navigate("/assets")}
          className="flex items-center gap-1 text-sm text-slate-400 hover:text-slate-300 mb-3"
        >
          <ArrowLeft size={16} /> Back to Assets
        </button>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-industrial-text">
              {asset.name}
            </h1>
            <div className="flex items-center gap-3 mt-1 text-sm text-slate-400">
              {tag && (
                <span className="flex items-center gap-1">
                  <Tag size={14} /> {tag}
                </span>
              )}
              {className && <span>{className}</span>}
              {location && (
                <span className="flex items-center gap-1">
                  <MapPin size={14} /> {location}
                </span>
              )}
              {asset.sites?.name && <span>{asset.sites.name}</span>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to={"/onboarding?asset=" + encodeURIComponent(asset.id)} className="text-sm text-teal-300 underline">
              Open onboarding checklist
            </Link>
            {latestHealth && (
              <div className="px-3 py-1 rounded-lg text-sm font-medium bg-[#1A2030] text-slate-200 border border-industrial-border">
                {latestHealth.sensor_name ?? "Reading"}: {latestHealth.value}
                {latestHealth.unit ? ` ${latestHealth.unit}` : ""}
                <span className="ml-2 text-xs text-slate-400">
                  {latestHealth.quality}
                </span>
              </div>
            )}
            <span
              className={`px-3 py-1 rounded-full text-xs font-medium ${statusColors[asset.status] || "bg-[#1A2030] text-slate-400"}`}
            >
              {asset.status?.replace("_", " ")}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-industrial-border">
        <nav className="flex gap-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.id ? "border-teal-500 text-teal-400" : "border-transparent text-slate-400 hover:text-slate-300"}`}
            >
              {tab.label}{" "}
              {tab.count !== undefined && (
                <span className="ml-1 text-xs bg-[#1A2030] text-slate-400 px-1.5 py-0.5 rounded-full">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Asset Info */}
          <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
            <h2 className="text-lg font-semibold text-industrial-text mb-4">
              Asset Information
            </h2>
            <dl className="space-y-3">
              {[
                ["Manufacturer", asset.manufacturer],
                ["Model", asset.model],
                ["Serial Number", asset.serial_number],
                [
                  "Install Date",
                  asset.install_date
                    ? new Date(asset.install_date).toLocaleDateString()
                    : null,
                ],
                ["Lifecycle State", asset.lifecycle_state],
                [
                  "Criticality Level",
                  asset.criticality_level || asset.criticality,
                ],
                [
                  "Replacement Value",
                  asset.replacement_value
                    ? `$${Number(asset.replacement_value).toLocaleString()}`
                    : null,
                ],
              ]
                .filter(([, val]) => val)
                .map(([label, value]) => (
                  <div key={String(label)} className="flex justify-between">
                    <dt className="text-sm text-slate-400">{label}</dt>
                    <dd className="text-sm font-medium text-industrial-text">
                      {value}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>

          {/* Quick Stats */}
          <div className="space-y-4">
            {latestHealth && (
              <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
                <h3 className="text-sm font-medium text-slate-400 mb-2">
                  Latest condition reading
                </h3>
                <div className="text-3xl font-bold text-industrial-text">
                  {latestHealth.value}
                  {latestHealth.unit ? (
                    <span className="ml-2 text-base font-medium text-slate-400">
                      {latestHealth.unit}
                    </span>
                  ) : null}
                </div>
                <div className="text-sm text-slate-300 mt-1">
                  {latestHealth.sensor_name ?? "Sensor"} ·{" "}
                  {latestHealth.quality}
                </div>
                <div className="text-sm text-slate-400 mt-1">
                  {new Date(latestHealth.taken_at).toLocaleString()}
                  {latestHealth.source_system
                    ? ` · ${latestHealth.source_system}`
                    : ""}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  From condition readings. This is not a health score and it
                  does not authorize work.
                </p>
              </div>
            )}
            <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
              <h3 className="text-sm font-medium text-slate-400 mb-2">
                Work Order Summary
              </h3>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-2xl font-bold text-industrial-text">
                    {
                      workOrders.filter(
                        (w) =>
                          w.status === "pending" || w.status === "in_progress",
                      ).length
                    }
                  </div>
                  <div className="text-xs text-slate-400">Open</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-industrial-text">
                    {workOrders.filter((w) => w.status === "completed").length}
                  </div>
                  <div className="text-xs text-slate-400">Completed</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-industrial-text">
                    {workOrders.length}
                  </div>
                  <div className="text-xs text-slate-400">Total</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "overview" && (
        <div className="mt-6 space-y-6">
          <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
            <h2 className="text-lg font-semibold text-industrial-text mb-3">
              Operating context
            </h2>
            <p className="mb-4 text-xs text-slate-400">
              Duty for this asset from get_operating_context and
              get_operating_regime. Org-level counts on /executive are not a
              substitute. Silence is not uptime.
            </p>
            <AssetOperatingDuty assetId={asset.id} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <FieldFailureCapture assetId={asset.id} assetTag={tag} />
            <AssetQrLabel assetId={asset.id} assetTag={tag} />
          </div>
          <OperatorRounds assetId={asset.id} />
        </div>
      )}

      {activeTab === "health" && (
        <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
          <h2 className="text-lg font-semibold text-industrial-text mb-1">
            Condition history
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Readings from the historian, import, or manual entry. Quality and
            source are shown as recorded. No score is derived here.
          </p>
          {healthHistory.length === 0 ? (
            <p className="text-slate-400 text-center py-8">
              No condition readings recorded for this asset
            </p>
          ) : (
            <div className="space-y-3">
              {healthHistory.map((h, i) => (
                <div
                  key={h.id || i}
                  className="flex items-center justify-between p-3 bg-industrial-black rounded-lg"
                >
                  <div>
                    <div className="text-sm font-medium text-industrial-text">
                      {h.sensor_name ?? "Sensor"}
                      {h.signal_type ? ` · ${h.signal_type}` : ""}
                    </div>
                    <div className="text-xs text-slate-400">
                      {new Date(h.taken_at).toLocaleString()}
                      {h.source_system ? ` · ${h.source_system}` : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-industrial-text">
                      {h.value}
                      {h.unit ? ` ${h.unit}` : ""}
                    </div>
                    <div className="text-xs text-slate-400">{h.quality}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "monitor" && (
        <AssetOperationalMonitor assetId={asset.id} />
      )}

      {activeTab === "work" && (
        <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
          <h2 className="text-lg font-semibold text-industrial-text mb-4">
            Work Orders
          </h2>
          {workOrders.length === 0 ? (
            <p className="text-slate-400 text-center py-8">
              No work orders for this asset
            </p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-industrial-border">
                  <th className="pb-2">Title</th>
                  <th className="pb-2">Priority</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {workOrders.map((wo) => (
                  <tr
                    key={wo.id}
                    className="border-b border-[#1A2030] hover:bg-industrial-black cursor-pointer"
                    onClick={() => navigate(`/work/${wo.id}`)}
                  >
                    <td className="py-3 text-sm font-medium text-industrial-text">
                      {wo.title}
                    </td>
                    <td
                      className={`py-3 text-sm font-medium ${priorityColors[wo.priority] || "text-slate-400"}`}
                    >
                      {wo.priority}
                    </td>
                    <td className="py-3">
                      <span
                        className={`text-xs px-2 py-1 rounded-full ${wo.status === "completed" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : wo.status === "in_progress" ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" : "bg-teal-500/10 text-teal-400 border border-teal-500/20"}`}
                      >
                        {wo.status?.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 text-sm text-slate-400">
                      {new Date(wo.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === "criticality" && (
        <div className="bg-industrial-graphite border border-industrial-border rounded-xl p-6">
          <h2 className="text-lg font-semibold text-industrial-text mb-4">
            Criticality
          </h2>
          {/* The live column is all the product has: free text, defaulting to
              "medium", with no CHECK constraint, no scoring basis, no assessor
              and no assessment date — and it still weights work-order priority
              in the scheduler. Saying so on screen is the point: a bare badge
              here would read as an assessment that was never performed. */}
          <div className="flex items-center gap-4 mb-4">
            <div
              className={`text-4xl font-bold capitalize ${priorityColors[asset.criticality] || "text-industrial-text"}`}
            >
              {asset.criticality || "not set"}
            </div>
            <div className="text-sm font-medium text-industrial-text">
              Criticality label
            </div>
          </div>
          <div className="text-sm text-slate-400 space-y-2">
            <p>
              This label is a free-text field on the asset record. No scoring
              basis, assessor or assessment date has been recorded for it, and
              the platform applies no constraint on its value — it defaults to
              &ldquo;medium&rdquo; when an asset is created.
            </p>
            <p>
              It still carries weight: the weekly scheduler uses this label to
              prioritise work orders. A scored criticality assessment (safety,
              environmental, production and cost dimensions with an A/B/C band)
              is not available in this product today.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
