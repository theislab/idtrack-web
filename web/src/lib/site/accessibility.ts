// What the accessibility statement (/accessibility, /accessibility/de) says the site does not yet meet, each with the
// criterion of WCAG 2.2 it fails and where, in both languages from one entry: measured on the site as it is, and
// removed in the same change that repairs it (the statement names nothing that is not true of the site it is part of).
// How far the statement says the site meets the standard follows from that list alone (`standing`): "in part" only
// where it names what falls short, and otherwise that the site's own tests and reviews know of no criterion it fails.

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
            "Die Web-App von IDTrack zielt auf WCAG 2.2, Stufe AA; ihre Tests und Reviews kennen kein Kriterium, das sie verfehlt, und keine externe Stelle hat sie geprüft.",
          status:
            "Die Website zielt auf WCAG 2.2, Stufe AA, in beiden Designs ab 320 px Breite (das deckt EN 301 549 V3.2.1 ab). Ihre Tests und Reviews (unten) kennen kein Kriterium, das sie verfehlt; keine externe Stelle hat sie geprüft, daher erklärt sie nicht, die Norm vollständig zu erfüllen.",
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
          "IDTrack's web app aims at WCAG 2.2, level AA; its tests and reviews know of no criterion it fails, and no outside body has audited it.",
        status:
          "The site aims at WCAG 2.2, level AA, in both themes from 320 px wide (this covers EN 301 549 V3.2.1). Its tests and reviews (below) know of no criterion it fails; no outside body has audited it, so it does not claim to meet the standard in full.",
      };
}
