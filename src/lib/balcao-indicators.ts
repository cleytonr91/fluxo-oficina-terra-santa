export const historicalSalesResults: Record<string, number> = {
  "2025-07": 4592.04,
  "2025-08": 12511.16,
  "2025-09": 9876.95,
  "2025-10": 21930.75,
  "2025-11": 15368.26,
  "2025-12": 23832.53,
  "2026-01": 25556.21,
  "2026-02": 45449.39,
  "2026-03": 40205.45,
  "2026-04": 38466.01,
  "2026-05": 43642.88,
  "2026-06": 32151.20,
  "2026-07": 88471.88,
};

export function weekDaysInMonth(month: string, throughDate?: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return 0;
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const limit = throughDate?.startsWith(`${month}-`) ? Math.min(Number(throughDate.slice(8, 10)), lastDay) : lastDay;
  let count = 0;
  for (let day = 1; day <= limit; day += 1) {
    const weekDay = new Date(year, monthNumber - 1, day).getDay();
    if (weekDay !== 0 && weekDay !== 6) count += 1;
  }
  return count;
}

export function calculateBalcaoProjection(month: string, today: string, realized: number, businessDays: number) {
  const isPastMonth = month < today.slice(0, 7);
  const elapsedBusinessDays = month === today.slice(0, 7) ? weekDaysInMonth(month, today) : isPastMonth ? businessDays : 0;
  const dailyAverage = elapsedBusinessDays > 0 ? realized / elapsedBusinessDays : 0;
  return { elapsedBusinessDays, dailyAverage, projection: isPastMonth ? realized : dailyAverage * businessDays };
}
