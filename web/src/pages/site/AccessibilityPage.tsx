// The accessibility statement, in English (/accessibility) and German (/accessibility/de): first the standard aimed at,
// how far the site meets it (lib/site/accessibility.ts `standing`, from the list of shortfalls alone) and that a barrier
// is to be reported; then the same in full, what is known not to meet it (lib/site/accessibility.ts, each with its
// criterion, and what the site does not offer), how it is tested (what the end-to-end suite checks, and what it does
// not), how to report a barrier, and the arbitration board.
import { Doc, Section, type DocSection, DocLink } from "../../components/site/Doc";
import { Link } from "../../components/ui";
import { SHORTFALLS, standing } from "../../lib/site/accessibility";
import { CONTACT, PROVIDER } from "../../lib/site/facts";
import { UPDATED } from "../../lib/site/dates";

const EN = {
  status: { id: "status", title: "How far the site meets the standard" },
  limits: { id: "limits", title: "Known limitations" },
  tested: { id: "tested", title: "How it is tested" },
  report: { id: "report", title: "Report a barrier" },
  enforcement: { id: "enforcement", title: "If your report is not answered" },
} satisfies Record<string, DocSection>;

function English() {
  const words = standing(SHORTFALLS, "en");
  return (
    <Doc
      path="/accessibility"
      title="Accessibility"
      lede="How accessible IDTrack’s web app is, and how to report a barrier."
      updated={UPDATED.accessibility}
      summary={
        <>
          <p>{words.summary}</p>
          <p>
            A barrier you meet is a fault: <DocLink href={`#${EN.report.id}`}>report it</DocLink>.
          </p>
        </>
      }
      sections={Object.values(EN)}
    >
      <Section section={EN.status}>
        <p>{words.status}</p>
      </Section>

      <Section section={EN.limits}>
        <ul>
          {SHORTFALLS.map((s) => (
            <li key={s.criterion}>
              {s.en} (WCAG {s.criterion})
            </li>
          ))}
          <li>The pages are in English; the legal notice, the privacy page and this statement are also in German.</li>
          <li>There is no explanation of the site in Easy Language (Leichte Sprache) or German Sign Language.</li>
          <li>Reporting through GitHub needs an account; the address below needs none.</li>
        </ul>
      </Section>

      <Section section={EN.tested}>
        <p>
          <strong>Automatically, at every change.</strong> The end-to-end tests run every page and every state they
          reach (an answer, a list, an answer with an error, a page that does not exist, these pages, the notice that
          asks about counting visits) in Chromium, at 1440 and 390 px wide, in both themes, and check each with axe-core
          against the rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA and axe’s best practices. A violation of any
          impact fails the run; no rule is set aside. The home page, the forms, a conversion and the way from page to
          page also run in Firefox and in WebKit, the engine of Safari.
        </p>
        <p>
          <strong>By keyboard.</strong> The choices of a form, the explanations behind each (i), the home page’s
          picture, the drawn path of an answer, the drawings of a gene and of an organism, the rows of a list and of two
          lists, the tables, the API’s consoles and the notice about counting visits are driven by keyboard alone in the
          tests, and nothing opens because the pointer passed; focus moves to a new page’s heading or a new answer. The
          facts of every figure are also given in words or a table beside it.
        </p>
        <p>
          <strong>Sizes and display settings.</strong> Every page is checked for text cut by its box and for a page that
          scrolls sideways at 320 by 640 px, at 320 by 256 and 720 by 450 px (a zoom of 400&#8239;% on a screen 1280 by
          1024 px, and of 200&#8239;% on one 1440 by 900 px), and at 768, 1024 and 2560 px wide. The header, the home
          page’s picture and the drawn figures are checked in forced colours, and under reduced motion nothing moves.
        </p>
        <p>
          <strong>Not tested.</strong> The tests read the names and roles that a screen reader is given; no screen
          reader is run.
        </p>
      </Section>

      <Section section={EN.report}>
        <p>
          A barrier on the site is a fault. Report it at{" "}
          <DocLink href={CONTACT.site}>github.com/theislab/idtrack-web/issues</DocLink>, or write to Helmholtz Munich (
          {PROVIDER.email}, naming IDTrack’s web app), with the page’s address and what you used to reach it (browser,
          screen reader or other aid). The <Link to="/legal">legal notice</Link> names the provider.
        </p>
      </Section>

      <Section section={EN.enforcement}>
        <p>
          If a report is not answered to your satisfaction, you can turn to the arbitration board under the German
          Disability Equality Act (Schlichtungsstelle nach dem Behindertengleichstellungsgesetz),{" "}
          <DocLink href="https://www.schlichtungsstelle-bgg.de">www.schlichtungsstelle-bgg.de</DocLink>, which mediates
          between people with disabilities and public bodies of the federation, free of charge.
        </p>
      </Section>
    </Doc>
  );
}

const DE = {
  status: { id: "stand", title: "Stand der Vereinbarkeit" },
  limits: { id: "einschraenkungen", title: "Nicht barrierefreie Inhalte" },
  tested: { id: "pruefung", title: "Wie geprüft wird" },
  report: { id: "melden", title: "Eine Barriere melden" },
  enforcement: { id: "schlichtung", title: "Schlichtungs\u00ADverfahren" },
} satisfies Record<string, DocSection>;

function German() {
  const words = standing(SHORTFALLS, "de");
  return (
    <Doc
      path="/accessibility/de"
      lang="de"
      title="Barrierefreiheit"
      lede="Wie barrierefrei die Web-App von IDTrack ist, und wie Sie eine Barriere melden."
      updated={UPDATED.accessibility}
      summary={
        <>
          <p>{words.summary}</p>
          <p>
            Eine Barriere ist ein Fehler: <DocLink href={`#${DE.report.id}`}>Melden Sie sie</DocLink>.
          </p>
        </>
      }
      sections={Object.values(DE)}
    >
      <Section section={DE.status} lang="de">
        <p>{words.status}</p>
      </Section>

      <Section section={DE.limits} lang="de">
        <ul>
          {SHORTFALLS.map((s) => (
            <li key={s.criterion}>
              {s.de} (WCAG <span lang="en">{s.criterion}</span>)
            </li>
          ))}
          <li>
            Die Seiten sind auf Englisch; Impressum, Datenschutzerklärung und diese Erklärung gibt es auch auf Deutsch.
          </li>
          <li>Es gibt keine Erläuterung der Website in Leichter Sprache oder in Deutscher Gebärdensprache.</li>
          <li>Eine Meldung über GitHub braucht ein Konto; die Adresse unten braucht keines.</li>
        </ul>
      </Section>

      <Section section={DE.tested} lang="de">
        <p>
          <strong>Automatisch, bei jeder Änderung.</strong> Die End-to-End-Tests rufen jede Seite und jeden Zustand auf,
          den sie erreichen (eine Antwort, eine Liste, eine Antwort mit einem Fehler, eine Seite, die es nicht gibt,
          diese Seiten, den Hinweis, der nach dem Zählen von Besuchen fragt), in Chromium, bei 1440 und 390 px Breite,
          in beiden Designs, und prüfen jeden mit axe-core gegen die Regeln der WCAG 2.0, 2.1 und 2.2 der Stufen A und
          AA und die Best Practices von axe. Ein Verstoß jeder Schwere lässt den Lauf scheitern; keine Regel ist
          ausgenommen. Die Startseite, die Formulare, eine Umwandlung und der Weg von Seite zu Seite laufen auch in
          Firefox und in WebKit, der Engine von Safari.
        </p>
        <p>
          <strong>Mit der Tastatur.</strong> Die Auswahlen eines Formulars, die Erklärungen hinter jedem (i), das Bild
          der Startseite, der gezeichnete Pfad einer Antwort, die Zeichnungen eines Gens und eines Organismus, die
          Zeilen einer Liste und zweier Listen, die Tabellen, die Konsolen der API und der Hinweis zum Zählen von
          Besuchen werden in den Tests allein mit der Tastatur bedient, und nichts öffnet sich, weil der Zeiger darüber
          fährt; der Fokus geht zur Überschrift einer neuen Seite oder zu einer neuen Antwort. Die Tatsachen jeder
          Abbildung stehen auch in Worten oder einer Tabelle neben ihr.
        </p>
        <p>
          <strong>Größen und Anzeigeeinstellungen.</strong> Jede Seite wird auf abgeschnittenen Text und seitliches
          Scrollen geprüft bei 320 × 640 px, bei 320 × 256 und 720 × 450 px (eine Vergrößerung auf 400&#8239;% auf einem
          Bildschirm von 1280 × 1024 px und auf 200&#8239;% auf einem von 1440 × 900 px) und bei 768, 1024 und 2560 px
          Breite. Die Kopfzeile, das Bild der Startseite und die gezeichneten Abbildungen werden in erzwungenen Farben
          geprüft, und bei reduzierter Bewegung bewegt sich nichts.
        </p>
        <p>
          <strong>Nicht geprüft.</strong> Die Tests lesen die Namen und Rollen, die ein Screenreader erhält; ein
          Screenreader selbst wird nicht ausgeführt.
        </p>
      </Section>

      <Section section={DE.report} lang="de">
        <p>
          Eine Barriere auf der Website ist ein Fehler. Melden Sie sie unter{" "}
          <DocLink href={CONTACT.site}>github.com/theislab/idtrack-web/issues</DocLink> oder schreiben Sie an Helmholtz
          Munich ({PROVIDER.email}, mit dem Hinweis auf die Web-App von IDTrack), mit der Adresse der Seite und womit
          Sie sie aufgerufen haben (Browser, Screenreader oder anderes Hilfsmittel). Das{" "}
          <Link to="/legal/de">Impressum</Link> nennt den Anbieter.
        </p>
      </Section>

      <Section section={DE.enforcement} lang="de">
        <p>
          Wird eine Meldung nicht zu Ihrer Zufriedenheit beantwortet, können Sie sich an die Schlichtungsstelle nach dem
          Behindertengleichstellungsgesetz wenden,{" "}
          <DocLink href="https://www.schlichtungsstelle-bgg.de">www.schlichtungsstelle-bgg.de</DocLink>, die kostenfrei
          zwischen Menschen mit Behinderungen und öffentlichen Stellen des Bundes vermittelt.
        </p>
      </Section>
    </Doc>
  );
}

export function AccessibilityPage({ lang = "en" }: { lang?: "en" | "de" }) {
  return lang === "de" ? <German /> : <English />;
}
