// CV dates as the visitor types them: "04/2021" for a month, "2021" for a year, or any free text
// ("Summer 2019"), which is kept as written. The month picker reads and writes the first two.
// Usage: parseCvDate("04/2021") → { month: 4, year: 2021 }; formatCvDate(4, 2021) → "04/2021".

/** Earliest year the picker goes back to, and how far ahead it goes (expected graduation). */
export const CV_FIRST_YEAR = 1950;
export const CV_YEARS_AHEAD = 10;

/** "04/2021" → month 4 of 2021; "2021" → 2021 with no month; anything else → null. */
export const parseCvDate = (value: string): { month: number | null; year: number } | null => {
  const text = value.trim();
  const monthYear = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(text);
  if (monthYear) {
    const month = Number(monthYear[1]);
    if (month >= 1 && month <= 12) return { month, year: Number(monthYear[2]) };
  }
  const yearOnly = /^(\d{4})$/.exec(text);
  return yearOnly ? { month: null, year: Number(yearOnly[1]) } : null;
};

/** Month 4 of 2021 → "04/2021". */
export const formatCvDate = (month: number, year: number): string =>
  `${String(month).padStart(2, "0")}/${year}`;

/** A year kept between CV_FIRST_YEAR and `last`. */
export const clampCvYear = (year: number, last: number): number =>
  Math.min(Math.max(year, CV_FIRST_YEAR), last);
