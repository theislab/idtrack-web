// Everything the site keeps in the visitor's browser, key by key, as the privacy page lists it. A test reads every
// key the code stores under (tests/site.test.ts) and fails while one is missing here.

interface Stored {
  /** The key (a prefix ends in "…"). */
  key: string;
  where: "local" | "session";
  /** Kept only where the server counts visits (`analytics_id` of `/version`). */
  counting?: true;
  en: { holds: string; when: string };
  de: { holds: string; when: string };
}

export const STORED: Stored[] = [
  {
    key: "idtrack-theme",
    where: "local",
    en: {
      holds: "The theme you chose: dark, or your system's (light, the default, is not kept).",
      when: "Once you choose a theme; until you choose light again.",
    },
    de: {
      holds: "Das gewählte Design: dunkel oder das des Systems (hell, die Voreinstellung, wird nicht gespeichert).",
      when: "Sobald Sie ein Design wählen; bis Sie wieder hell wählen.",
    },
  },
  {
    key: "idtrack-hero",
    where: "local",
    en: {
      holds: "The picture you chose for the home page (the default is not kept).",
      when: "Once you choose a picture; until you choose the default again.",
    },
    de: {
      holds: "Das gewählte Bild der Startseite (die Voreinstellung wird nicht gespeichert).",
      when: "Sobald Sie ein Bild wählen; bis Sie wieder die Voreinstellung wählen.",
    },
  },
  {
    key: "idtrack-organism",
    where: "local",
    en: {
      holds:
        "The organism last in view (chosen in the header, or named by an address you opened), so that a page whose address names none shows it again.",
      when: "From the first page that names an organism; until another one is in view.",
    },
    de: {
      holds:
        "Der zuletzt angezeigte Organismus (in der Kopfzeile gewählt oder von einer geöffneten Adresse genannt), damit eine Seite, deren Adresse keinen nennt, ihn wieder zeigt.",
      when: "Ab der ersten Seite, die einen Organismus nennt; bis ein anderer angezeigt wird.",
    },
  },
  {
    key: "idtrack-recent",
    where: "local",
    en: {
      holds:
        "The last five conversions you opened (the organism, the identifier, the releases and the database), offered under “Recent” in the search; the home page's picture draws the identifiers of the graph in view among its lineages, asking this server for the lineage of any it does not draw already.",
      when: "From your first conversion; until you choose “Clear recent” in the search.",
    },
    de: {
      holds:
        "Die letzten fünf geöffneten Umwandlungen (Organismus, Kennung, Releases und Datenbank), in der Suche unter „Recent“ angeboten; das Bild der Startseite zeichnet die Kennungen des angezeigten Graphen unter seinen Linien und fragt diesen Server nach der Linie jeder Kennung, die es nicht schon zeichnet.",
      when: "Ab Ihrer ersten Umwandlung; bis Sie in der Suche „Clear recent“ wählen.",
    },
  },
  {
    key: "idtrack-seen",
    where: "local",
    en: {
      holds:
        "For each graph, the last Ensembl release the home page showed you, so that the home says once what is new after the graph has grown.",
      when: "From your first visit to the home page; until you clear the site's data in your browser.",
    },
    de: {
      holds:
        "Für jeden Graphen das letzte Ensembl-Release, das Ihnen die Startseite gezeigt hat, damit die Startseite einmal sagt, was neu ist, nachdem der Graph gewachsen ist.",
      when: "Ab Ihrem ersten Besuch der Startseite; bis Sie die Daten der Website in Ihrem Browser löschen.",
    },
  },
  {
    key: "idtrack-consent",
    where: "local",
    counting: true,
    en: {
      holds: "Your answer to whether IDTrack may count your visit (granted or denied).",
      when: "Once you answer; until you open “Cookie settings”, which removes it and asks again.",
    },
    de: {
      holds: "Ihre Antwort, ob IDTrack Ihren Besuch zählen darf (erteilt oder abgelehnt).",
      when: "Sobald Sie antworten; bis Sie „Cookie-Einstellungen“ öffnen, das die Antwort löscht und erneut fragt.",
    },
  },
  {
    key: "idtrack-api-language",
    where: "local",
    en: {
      holds: "The language you chose for the code examples of the API page (curl, Python, R or JavaScript).",
      when: "Once you choose one; until you clear this site's data.",
    },
    de: {
      holds: "Die gewählte Sprache der Codebeispiele auf der API-Seite (curl, Python, R oder JavaScript).",
      when: "Sobald Sie eine wählen; bis Sie die Daten dieser Website löschen.",
    },
  },
  {
    key: "idtrack:draft:…",
    where: "session",
    en: {
      holds:
        "What you typed or pasted and have not sent yet (an identifier, a name, a list), a list's settings and its results, so that they survive a reload or a visit to another page.",
      when: "While you work; until the tab is closed.",
    },
    de: {
      holds:
        "Was Sie eingegeben oder eingefügt und noch nicht gesendet haben (eine Kennung, einen Namen, eine Liste), die Einstellungen einer Liste und ihre Ergebnisse, damit sie ein Neuladen oder den Besuch einer anderen Seite überstehen.",
      when: "Während Sie arbeiten; bis der Tab geschlossen wird.",
    },
  },
  {
    key: "idtrack:reloaded-for-code",
    where: "session",
    en: {
      holds:
        "The time and address of a reload the page made once to fetch the site's updated code, so that it never reloads twice in a row.",
      when: "Only after such a reload; until the tab is closed.",
    },
    de: {
      holds:
        "Zeit und Adresse eines einmaligen Neuladens, mit dem die Seite den aktualisierten Code der Website holte, damit sie nie zweimal hintereinander neu lädt.",
      when: "Nur nach einem solchen Neuladen; bis der Tab geschlossen wird.",
    },
  },
];

/** What the site keeps in the browser on a server that counts visits with `analytics` (`null`: it counts none, so it
 *  never asks and keeps no answer; `undefined` while the server has not said: every key it may keep). */
export function storedHere(analytics: string | null | undefined): Stored[] {
  return STORED.filter((s) => !s.counting || analytics !== null);
}
