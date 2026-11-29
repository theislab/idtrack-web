// What the accessibility statement (/accessibility, /accessibility/de) says the site does not yet meet, each with the
// criterion of WCAG 2.2 it fails and where, in both languages from one entry: measured on the site as it is, and
// removed in the same change that repairs it (the statement names nothing that is not true of the site it is part of).
// How far the statement says the site meets the standard follows from that list alone (`standing`): "in part" only
// where it names what falls short, each with its criterion, page and state; otherwise that no criterion is known to
// fail at the statement's date.

export interface Shortfall {
  /** The criterion of WCAG 2.2 (its number and name). */
  criterion: string;
  en: string;
  de: string;
}

export const SHORTFALLS: Shortfall[] = [];

/** How far the site meets the standard, as the statement's summary (on its cover) and its section say it. */
export interface Standing {
  summary: string;
  status: string;
}

/** The statement's words on how far the site meets WCAG 2.2 AA, from what it lists as falling short. */
export function standing(shortfalls: readonly Shortfall[], lang: "en" | "de"): Standing {
  const some = shortfalls.length > 0;
  if (lang === "de")
    return some
      ? {
          summary:
            "Die Web-App von IDTrack zielt auf WCAG 2.2, Stufe AA, und ist teilweise vereinbar: Was fehlt, steht unten, jeweils mit seinem Kriterium.",
          status:
            "Die Website zielt auf WCAG 2.2, Stufe AA, in beiden Designs ab 320 px Breite (das deckt EN 301 549 V3.2.1 ab), und ist damit teilweise vereinbar: Was fehlt, steht unten, jeweils mit seinem Kriterium. Keine externe Stelle hat sie geprüft.",
        }
      : {
          summary:
            "Die Web-App von IDTrack zielt auf WCAG 2.2, Stufe AA; zum Stand dieser Erklärung ist kein Kriterium bekannt, das sie verfehlt.",
          status:
            "Die Website zielt auf WCAG 2.2, Stufe AA, in beiden Designs ab 320 px Breite (das deckt EN 301 549 V3.2.1 ab); zum Stand dieser Erklärung ist kein Kriterium bekannt, das sie verfehlt. Keine externe Stelle hat sie geprüft, daher erklärt sie nicht, die Norm vollständig zu erfüllen.",
        };
  return some
    ? {
        summary:
          "IDTrack's web app aims at WCAG 2.2, level AA, and meets it in part: what falls short is listed below, each with its criterion.",
        status:
          "The site aims at WCAG 2.2, level AA, in both themes from 320 px wide (this covers EN 301 549 V3.2.1), and meets it in part: what falls short is listed below, each with its criterion. No outside body has audited it.",
      }
    : {
        summary:
          "IDTrack's web app aims at WCAG 2.2, level AA; no criterion is known to fail at the date of this statement.",
        status:
          "The site aims at WCAG 2.2, level AA, in both themes from 320 px wide (this covers EN 301 549 V3.2.1); no criterion is known to fail at the date of this statement. No outside body has audited it, so it does not claim to meet the standard in full.",
      };
}
