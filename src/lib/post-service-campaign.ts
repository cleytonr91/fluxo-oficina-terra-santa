export type PostServiceCampaignPeriod = {
  month: string;
  label: string;
  start: string;
  end: string;
};

export const postServiceCampaignPeriods: PostServiceCampaignPeriod[] = [
  { month: "2026-07", label: "Julho/2026", start: "2026-07-04", end: "2026-08-06" },
  { month: "2026-08", label: "Agosto/2026", start: "2026-08-07", end: "2026-09-07" },
  { month: "2026-09", label: "Setembro/2026", start: "2026-09-08", end: "2026-10-07" },
  { month: "2026-10", label: "Outubro/2026", start: "2026-10-08", end: "2026-11-07" },
  { month: "2026-11", label: "Novembro/2026", start: "2026-11-08", end: "2026-12-06" },
];

export function campaignMonthForDateKey(dateKey: string) {
  return postServiceCampaignPeriods.find(
    (period) => dateKey >= period.start && dateKey <= period.end,
  )?.month || "";
}

export function isPostServiceCampaignClosed(month: string, todayKey: string) {
  const period = postServiceCampaignPeriods.find((item) => item.month === month);
  return period ? period.end < todayKey : false;
}
