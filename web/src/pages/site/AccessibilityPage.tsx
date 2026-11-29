// The accessibility statement, in English (/accessibility) and German (/accessibility/de): on its cover the standard
// aimed at, how far the site meets it (lib/site/accessibility.ts `standing`, from the list of shortfalls alone) and
// that a barrier is to be reported; then the same in full, what is known not to meet it (lib/site/accessibility.ts,
// each with its criterion, and what the site does not offer), how it is tested (what the end-to-end suite checks and
// the reviews: one line that opens to the four ways), how to report a barrier, and the arbitration board.
import { Doc, DocHead, Section, type DocSection, DocLink } from "../../components/site/Doc";
import { Disclosure, Link } from "../../components/ui";
import { SHORTFALLS, standing } from "../../lib/site/accessibility";
import { CONTACT, PROVIDER } from "../../lib/site/facts";
import { UPDATED } from "../../lib/site/dates";

/** The day of the last review of every page, accessibility among its lenses. */
const REVIEWED = { en: "29 November 2026", de: "29. November 2026" } as const;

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
      head={
        <DocHead
          title="Accessibility"
          lede="How IDTrack's web app meets accessibility, and how to report a barrier."
          updated={UPDATED.accessibility}
          other={{ to: "/accessibility/de", lang: "de" }}
        />
      }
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
          <li>
            The home page&apos;s picture names a release&apos;s counts to a mouse only; the same counts are on each
            organism&apos;s History tab. Every other figure&apos;s facts are also given in words or a table beside it.
          </li>
          <li>The pages are in English; the legal notice, the privacy page and this statement are also in German.</li>
          <li>There is no explanation of the site in Easy Language (Leichte Sprache) or German Sign Language.</li>
          <li>Reporting through GitHub needs an account; the address below needs none.</li>
        </ul>
      </Section>

      <Section section={EN.tested}>
        <Disclosure summary="Automatically, by keyboard, at every size, and in reviews">
          <p>
            <strong>Automatically, at every change.</strong> The end-to-end tests run every page and every state they
            reach (an answer, a list, a refusal, a page that does not exist, these pages, the notice that asks about
            counting visits) in Chromium, at 1440 and 390 px wide, in both themes, and check each with axe-core against
            the rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA and axe&apos;s best practices. A violation of any
            impact fails the run; no rule is set aside.
          </p>
          <p>
            <strong>By keyboard.</strong> The drawn path of an answer, the tables, the API&apos;s consoles and the
            notice about counting visits are driven by keyboard alone in the tests; focus moves to a new page&apos;s
            heading or a new answer. The notice comes right after “Skip to the content”, Escape leaves it, and no
            focused link of the page&apos;s foot is hidden under it.
          </p>
          <p>
            <strong>Sizes and display settings.</strong> Every page is checked for text cut by its box and for a page
            that scrolls sideways at 320 by 640 px, at 320 by 256 and 720 by 450 px (a zoom of 400 % on a screen 1280 by
            1024 px, and of 200 % on one 1440 by 900 px), and at 768, 1024 and 2560 px wide. The notice about counting
            visits is checked at seven sizes from 320 by 568 to 1440 by 900 px to cover none of the home page&apos;s
            words, its two links and its caption. A focused control of the header keeps its outline in forced colours.
            Under reduced motion every motion takes no time and the home page&apos;s picture is still; that is seen in
            reviews, not checked by a test.
          </p>
          <p>
            <strong>In reviews.</strong> Every page is reviewed under several lenses, accessibility among them, the last
            on {REVIEWED.en}; what they find is repaired or listed above.
          </p>
        </Disclosure>
      </Section>

      <Section section={EN.report}>
        <p>
          A barrier on the site is a fault. Report it at{" "}
          <DocLink href={CONTACT.site}>github.com/theislab/idtrack-web/issues</DocLink>, or write to Helmholtz Munich (
          {PROVIDER.email}, naming IDTrack&apos;s web app), with the page&apos;s address and what you used to reach it
          (browser, screen reader or other aid). The <Link to="/legal">legal notice</Link> names the provider.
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
  enforcement: { id: "schlichtung", title: "Schlichtungsverfahren" },
} satisfies Record<string, DocSection>;

function German() {
  const words = standing(SHORTFALLS, "de");
  return (
    <Doc
      lang="de"
      head={
        <DocHead
          title="Barrierefreiheit"
          lede="Wie barrierefrei die Web-App von IDTrack ist, und wie Sie eine Barriere melden."
          updated={UPDATED.accessibility}
          lang="de"
          other={{ to: "/accessibility", lang: "en" }}
        />
      }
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
      <Section section={DE.status}>
        <p>{words.status}</p>
      </Section>

      <Section section={DE.limits}>
        <ul>
          {SHORTFALLS.map((s) => (
            <li key={s.criterion}>
              {s.de} (WCAG <span lang="en">{s.criterion}</span>)
            </li>
          ))}
          <li>
            Das Bild der Startseite nennt die Zahlen eines Releases nur einer Maus; dieselben Zahlen stehen im Reiter
            History jedes Organismus. Die Tatsachen jeder anderen Abbildung stehen auch in Worten oder einer Tabelle
            neben ihr.
          </li>
          <li>
            Die Seiten sind auf Englisch; Impressum, Datenschutzerklärung und diese Erklärung gibt es auch auf Deutsch.
          </li>
          <li>Es gibt keine Erläuterung der Website in Leichter Sprache oder in Deutscher Gebärdensprache.</li>
          <li>Eine Meldung über GitHub braucht ein Konto; die Adresse unten braucht keines.</li>
        </ul>
      </Section>

      <Section section={DE.tested}>
        <Disclosure summary="Automatisch, mit der Tastatur, bei jeder Größe und in Reviews">
          <p>
            <strong>Automatisch, bei jeder Änderung.</strong> Die End-to-End-Tests rufen jede Seite und jeden Zustand
            auf, den sie erreichen (eine Antwort, eine Liste, eine Ablehnung, eine Seite, die es nicht gibt, diese
            Seiten, den Hinweis, der nach dem Zählen von Besuchen fragt), in Chromium, bei 1440 und 390 px Breite, in
            beiden Designs, und prüfen jeden mit axe-core gegen die Regeln der WCAG 2.0, 2.1 und 2.2 der Stufen A und AA
            und die Best Practices von axe. Ein Verstoß jeder Schwere lässt den Lauf scheitern; keine Regel ist
            ausgenommen.
          </p>
          <p>
            <strong>Mit der Tastatur.</strong> Der gezeichnete Pfad einer Antwort, die Tabellen, die Konsolen der API
            und der Hinweis zum Zählen von Besuchen werden in den Tests allein mit der Tastatur bedient; der Fokus geht
            zur Überschrift einer neuen Seite oder zu einer neuen Antwort. Der Hinweis folgt direkt auf „
            <span lang="en">Skip to the content</span>“, Escape verlässt ihn, und kein fokussierter Link am Fuß der
            Seite liegt unter ihm.
          </p>
          <p>
            <strong>Größen und Anzeigeeinstellungen.</strong> Jede Seite wird auf abgeschnittenen Text und seitliches
            Scrollen geprüft bei 320 × 640 px, bei 320 × 256 und 720 × 450 px (eine Vergrößerung auf 400 % auf einem
            Bildschirm von 1280 × 1024 px und auf 200 % auf einem von 1440 × 900 px) und bei 768, 1024 und 2560 px
            Breite. Der Hinweis zum Zählen von Besuchen wird bei sieben Größen von 320 × 568 bis 1440 × 900 px darauf
            geprüft, dass er nichts von den Worten der Startseite, ihren zwei Links und ihrer Bildunterschrift verdeckt.
            Ein fokussiertes Bedienelement der Kopfzeile behält seinen Rahmen in erzwungenen Farben. Bei reduzierter
            Bewegung dauert jede Bewegung keine Zeit, und das Bild der Startseite steht still; das wird in Reviews
            gesehen, nicht von einem Test geprüft.
          </p>
          <p>
            <strong>In Reviews.</strong> Jede Seite wird unter mehreren Blickwinkeln geprüft, darunter Barrierefreiheit,
            zuletzt am {REVIEWED.de}; was sie finden, wird behoben oder oben genannt.
          </p>
        </Disclosure>
      </Section>

      <Section section={DE.report}>
        <p>
          Eine Barriere auf der Website ist ein Fehler. Melden Sie sie unter{" "}
          <DocLink href={CONTACT.site}>github.com/theislab/idtrack-web/issues</DocLink> oder schreiben Sie an Helmholtz
          Munich ({PROVIDER.email}, mit dem Hinweis auf die Web-App von IDTrack), mit der Adresse der Seite und womit
          Sie sie aufgerufen haben (Browser, Screenreader oder anderes Hilfsmittel). Das{" "}
          <Link to="/legal/de">Impressum</Link> nennt den Anbieter.
        </p>
      </Section>

      <Section section={DE.enforcement}>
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
