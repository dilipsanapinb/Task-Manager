'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchCycleTimeStats, fetchVelocity } from '@/lib/analytics-api';
import { getErrorMessage } from '@/lib/error';
import { BarChart } from '@/components/admin/bar-chart';
import { SEVERITY_LABELS, SEVERITY_STYLES } from '@/lib/task-ui';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';

function StatBox({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div className="rounded-md border border-slate-200 px-3 py-2 text-center">
      <p className="text-lg font-semibold text-slate-900">{value ?? '—'}</p>
      <p className="text-[10px] text-slate-500">
        {label} {value !== null && unit}
      </p>
    </div>
  );
}

export function ThroughputSection() {
  const cycleTimeQuery = useQuery({ queryKey: ['analytics', 'cycle-time'], queryFn: fetchCycleTimeStats });
  const velocityQuery = useQuery({ queryKey: ['analytics', 'velocity'], queryFn: fetchVelocity });

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold text-slate-900">Throughput</h2>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-medium text-slate-600">
            Velocity &middot; tasks completed / week
          </h3>
          {velocityQuery.isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading...
            </div>
          )}
          {velocityQuery.isError && (
            <p className="text-xs text-red-600">
              {getErrorMessage(velocityQuery.error, 'Failed to load velocity.')}
            </p>
          )}
          {velocityQuery.data && (
            <BarChart
              data={velocityQuery.data.weeklyTotals.map((w) => ({
                weekStart: w.weekStart,
                value: w.completedCount,
              }))}
            />
          )}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-medium text-slate-600">
            Cycle time &middot; avg days to DONE / week
          </h3>
          {cycleTimeQuery.isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading...
            </div>
          )}
          {cycleTimeQuery.isError && (
            <p className="text-xs text-red-600">
              {getErrorMessage(cycleTimeQuery.error, 'Failed to load cycle time.')}
            </p>
          )}
          {cycleTimeQuery.data && (
            <BarChart
              data={cycleTimeQuery.data.weeklyTrend.map((w) => ({
                weekStart: w.weekStart,
                value: w.avgCycleTimeDays,
              }))}
              valueSuffix="d"
              barColor="bg-violet-600"
            />
          )}
        </div>
      </div>

      {cycleTimeQuery.data && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatBox
            label="Median cycle time"
            value={cycleTimeQuery.data.summary.medianCycleTimeDays}
            unit="days"
          />
          <StatBox
            label="Avg cycle time"
            value={cycleTimeQuery.data.summary.avgCycleTimeDays}
            unit="days"
          />
          <StatBox
            label="Median lead time"
            value={cycleTimeQuery.data.summary.medianLeadTimeDays}
            unit="days"
          />
          <StatBox
            label="Sample size"
            value={cycleTimeQuery.data.summary.sampleSize}
            unit="tasks"
          />
        </div>
      )}

      {cycleTimeQuery.data && cycleTimeQuery.data.byMember.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-medium text-slate-600">By member</h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Member</th>
                  <th className="px-3 py-2 text-right font-medium">Completed</th>
                  <th className="px-3 py-2 text-right font-medium">Median cycle time</th>
                  <th className="px-3 py-2 text-right font-medium">Avg cycle time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cycleTimeQuery.data.byMember.map((m) => (
                  <tr key={m.user.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{m.user.name}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{m.completedCount}</td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {m.medianCycleTimeDays ?? '—'}d
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {m.avgCycleTimeDays ?? '—'}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cycleTimeQuery.data && cycleTimeQuery.data.bugsBySeverity.some((s) => s.count > 0) && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-medium text-slate-600">MTTR by severity</h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Severity</th>
                  <th className="px-3 py-2 text-right font-medium">Resolved</th>
                  <th className="px-3 py-2 text-right font-medium">Median MTTR</th>
                  <th className="px-3 py-2 text-right font-medium">Avg MTTR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cycleTimeQuery.data.bugsBySeverity.map((s) => (
                  <tr key={s.severity}>
                    <td className="px-3 py-2">
                      <span
                        className={clsx(
                          'rounded-full px-2 py-0.5 text-[11px] font-medium',
                          SEVERITY_STYLES[s.severity],
                        )}
                      >
                        {SEVERITY_LABELS[s.severity]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">{s.count}</td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {s.medianDays ?? '—'}d
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">{s.avgDays ?? '—'}d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
