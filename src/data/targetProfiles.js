// GENERATED from "Official Client Workbook Template Updated March 2026 -
// FINAL UPDATES DRAFT.xlsx" -> "Investment ETF model" sheet, Hemington Model
// Allocations grid (rows 54-64), on 2026-07-29. Mapping decisions (advisor):
//   Domestic = U.S. All Cap + U.S. All Cap Value (value sleeve folded in)
//   Foreign  = International All Cap + International All Cap Value
//   Domestic Value / Foreign Value = the value rows alone (added 2026-12-22).
//     They are PART OF the Domestic / Foreign numbers, never on top of them;
//     only the Summary's model view shows them separately.
//   Investment Grade = Global Intermediate Bonds (DFCF)
//   Short Duration Bonds = U.S. Short-term Bond (DFSD) - DEDICATED target,
//     replacing the old High Yield slot (HY now 0% everywhere, standalone)
//   TIPS verbatim from sheet: 0% for 95/5 through 70/30, enters at 65/35
//   Municipal Bonds: no target of its own - rolls into Investment Grade
// The value-tilt within equity (22% domestic / 20% foreign) drives the
// Capitalization tab Value/Growth target split (60/40, see calculations.js).
export const TARGET_PROFILES = {
  "100/0": {
    "Domestic": 0.62, "Domestic Value": 0.1364, "Foreign": 0.25, "Foreign Value": 0.05, "Emerging Markets": 0.08,
    "Real Estate": 0.05, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0, "Municipal Bonds": 0, "Short Duration Bonds": 0,
    "TIPS": 0, "Foreign Bonds": 0, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "95/5": {
    "Domestic": 0.589, "Domestic Value": 0.1296, "Foreign": 0.2375, "Foreign Value": 0.0475, "Emerging Markets": 0.076,
    "Real Estate": 0.0475, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.0325, "Municipal Bonds": 0, "Short Duration Bonds": 0.0075,
    "TIPS": 0, "Foreign Bonds": 0.01, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "90/10": {
    "Domestic": 0.558, "Domestic Value": 0.1228, "Foreign": 0.225, "Foreign Value": 0.045, "Emerging Markets": 0.072,
    "Real Estate": 0.045, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.065, "Municipal Bonds": 0, "Short Duration Bonds": 0.015,
    "TIPS": 0, "Foreign Bonds": 0.02, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "85/15": {
    "Domestic": 0.527, "Domestic Value": 0.1159, "Foreign": 0.2125, "Foreign Value": 0.0425, "Emerging Markets": 0.068,
    "Real Estate": 0.0425, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.0975, "Municipal Bonds": 0, "Short Duration Bonds": 0.0225,
    "TIPS": 0, "Foreign Bonds": 0.03, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "80/20": {
    "Domestic": 0.496, "Domestic Value": 0.1091, "Foreign": 0.2, "Foreign Value": 0.04, "Emerging Markets": 0.064,
    "Real Estate": 0.04, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.13, "Municipal Bonds": 0, "Short Duration Bonds": 0.03,
    "TIPS": 0, "Foreign Bonds": 0.04, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "75/25": {
    "Domestic": 0.465, "Domestic Value": 0.1023, "Foreign": 0.1875, "Foreign Value": 0.0375, "Emerging Markets": 0.06,
    "Real Estate": 0.0375, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.1625, "Municipal Bonds": 0, "Short Duration Bonds": 0.0375,
    "TIPS": 0, "Foreign Bonds": 0.05, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "70/30": {
    "Domestic": 0.434, "Domestic Value": 0.0955, "Foreign": 0.175, "Foreign Value": 0.035, "Emerging Markets": 0.056,
    "Real Estate": 0.035, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.195, "Municipal Bonds": 0, "Short Duration Bonds": 0.045,
    "TIPS": 0, "Foreign Bonds": 0.06, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "65/35": {
    "Domestic": 0.403, "Domestic Value": 0.0887, "Foreign": 0.1625, "Foreign Value": 0.0325, "Emerging Markets": 0.052,
    "Real Estate": 0.0325, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.1575, "Municipal Bonds": 0, "Short Duration Bonds": 0.0525,
    "TIPS": 0.07, "Foreign Bonds": 0.07, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "60/40": {
    "Domestic": 0.372, "Domestic Value": 0.0818, "Foreign": 0.15, "Foreign Value": 0.03, "Emerging Markets": 0.048,
    "Real Estate": 0.03, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.18, "Municipal Bonds": 0, "Short Duration Bonds": 0.06,
    "TIPS": 0.08, "Foreign Bonds": 0.08, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "55/45": {
    "Domestic": 0.341, "Domestic Value": 0.075, "Foreign": 0.1375, "Foreign Value": 0.0275, "Emerging Markets": 0.044,
    "Real Estate": 0.0275, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.2025, "Municipal Bonds": 0, "Short Duration Bonds": 0.0675,
    "TIPS": 0.09, "Foreign Bonds": 0.09, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "50/50": {
    "Domestic": 0.31, "Domestic Value": 0.0682, "Foreign": 0.125, "Foreign Value": 0.025, "Emerging Markets": 0.04,
    "Real Estate": 0.025, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.225, "Municipal Bonds": 0, "Short Duration Bonds": 0.075,
    "TIPS": 0.1, "Foreign Bonds": 0.1, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "45/55": {
    "Domestic": 0.279, "Domestic Value": 0.0614, "Foreign": 0.1125, "Foreign Value": 0.0225, "Emerging Markets": 0.036,
    "Real Estate": 0.0225, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.2475, "Municipal Bonds": 0, "Short Duration Bonds": 0.0825,
    "TIPS": 0.11, "Foreign Bonds": 0.11, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "40/60": {
    "Domestic": 0.248, "Domestic Value": 0.0546, "Foreign": 0.1, "Foreign Value": 0.02, "Emerging Markets": 0.032,
    "Real Estate": 0.02, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.27, "Municipal Bonds": 0, "Short Duration Bonds": 0.09,
    "TIPS": 0.12, "Foreign Bonds": 0.12, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "35/65": {
    "Domestic": 0.217, "Domestic Value": 0.0477, "Foreign": 0.0875, "Foreign Value": 0.0175, "Emerging Markets": 0.028,
    "Real Estate": 0.0175, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.2925, "Municipal Bonds": 0, "Short Duration Bonds": 0.0975,
    "TIPS": 0.13, "Foreign Bonds": 0.13, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "30/70": {
    "Domestic": 0.186, "Domestic Value": 0.0409, "Foreign": 0.075, "Foreign Value": 0.015, "Emerging Markets": 0.024,
    "Real Estate": 0.015, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.315, "Municipal Bonds": 0, "Short Duration Bonds": 0.105,
    "TIPS": 0.14, "Foreign Bonds": 0.14, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "25/75": {
    "Domestic": 0.155, "Domestic Value": 0.0341, "Foreign": 0.0625, "Foreign Value": 0.0125, "Emerging Markets": 0.02,
    "Real Estate": 0.0125, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.3375, "Municipal Bonds": 0, "Short Duration Bonds": 0.1125,
    "TIPS": 0.15, "Foreign Bonds": 0.15, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "20/80": {
    "Domestic": 0.124, "Domestic Value": 0.0273, "Foreign": 0.05, "Foreign Value": 0.01, "Emerging Markets": 0.016,
    "Real Estate": 0.01, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.36, "Municipal Bonds": 0, "Short Duration Bonds": 0.12,
    "TIPS": 0.16, "Foreign Bonds": 0.16, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "15/85": {
    "Domestic": 0.093, "Domestic Value": 0.0205, "Foreign": 0.0375, "Foreign Value": 0.0075, "Emerging Markets": 0.012,
    "Real Estate": 0.0075, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.3825, "Municipal Bonds": 0, "Short Duration Bonds": 0.1275,
    "TIPS": 0.17, "Foreign Bonds": 0.17, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "10/90": {
    "Domestic": 0.062, "Domestic Value": 0.0136, "Foreign": 0.025, "Foreign Value": 0.005, "Emerging Markets": 0.008,
    "Real Estate": 0.005, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.405, "Municipal Bonds": 0, "Short Duration Bonds": 0.135,
    "TIPS": 0.18, "Foreign Bonds": 0.18, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "5/95": {
    "Domestic": 0.031, "Domestic Value": 0.0068, "Foreign": 0.0125, "Foreign Value": 0.0025, "Emerging Markets": 0.004,
    "Real Estate": 0.0025, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.4275, "Municipal Bonds": 0, "Short Duration Bonds": 0.1425,
    "TIPS": 0.19, "Foreign Bonds": 0.19, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  },
  "0/100": {
    "Domestic": 0, "Domestic Value": 0, "Foreign": 0, "Foreign Value": 0, "Emerging Markets": 0,
    "Real Estate": 0, "Other Equity": 0, "Cash": 0,
    "Investment Grade": 0.45, "Municipal Bonds": 0, "Short Duration Bonds": 0.15,
    "TIPS": 0.2, "Foreign Bonds": 0.2, "High Yield": 0,
    "Multisector Bonds": 0, "Other Fixed Income": 0,
    "Commodities": 0, "Hedge Funds": 0, "Midstream Energy": 0, "Other Alternatives": 0
  }
};

export const PROFILE_OPTIONS = Object.keys(TARGET_PROFILES);
