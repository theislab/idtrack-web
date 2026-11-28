// What the accessibility statement (/accessibility, /accessibility/de) says the site does not yet meet, each with the
// criterion of WCAG 2.2 it fails and where, in both languages from one entry: measured on the site as it is, and
// removed in the same change that repairs it (the statement names nothing that is not true of the site it is part of).

export interface Shortfall {
  /** The criterion of WCAG 2.2 (its number and name). */
  criterion: string;
  en: string;
  de: string;
}

export const SHORTFALLS: Shortfall[] = [
  {
    criterion: "2.4.3 Focus Order",
    en: "Escape in an identifier's menu sends the focus to the start of the page, not back to the identifier.",
    de: "Escape im Menü einer Kennung setzt den Fokus an den Anfang der Seite, nicht zurück auf die Kennung.",
  },
  {
    criterion: "2.5.3 Label in Name",
    en: "On the Method page, the buttons of the graphs' content digests are named without the digest they show.",
    de: "Auf der Seite Method tragen die Schaltflächen der Inhaltsprüfsummen der Graphen nicht die Prüfsumme, die sie zeigen, im Namen.",
  },
  {
    criterion: "2.5.8 Target Size (Minimum)",
    en: "On the Method page, the rates and shares of the table of all organisms are buttons smaller than 24 px, close together.",
    de: "Auf der Seite Method sind die Raten und Anteile der Tabelle aller Organismen Schaltflächen unter 24 px, dicht beieinander.",
  },
];
