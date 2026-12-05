// The privacy page, in English (/privacy) and German (/privacy/de): the controller and its data protection officer
// (Helmholtz Munich's own privacy page), then exactly what this site processes, as its code and its deployment do it:
// the server's logs (deploy/Caddyfile: seven days), who holds the certificate (the server's `https_route` of
// `/version`: Caddy, or the institute's reverse proxy in front, a further recipient of a visitor's address), the api's
// log (no address), the browser's storage (lib/site/storage.ts, every key the code uses), visitor statistics only where
// the server counts visits (`analytics_id` of `/version`) and only after consent, nothing loaded from other sites; the
// rights of data subjects and the supervisory authority. What depends on the server is said once the page knows it;
// the frame the server sends before any script has run is drawn for the server's own settings (`facts`, given by the
// build for each: src/prerender.tsx), so a reader without script reads the same.
import { createContext, use, type ReactNode } from "react";
import { preloaded } from "../../api/client";
import type { VersionResponse } from "../../api/types";
import { Address, Doc, DocHead, Section, Wide, type DocSection, DocLink } from "../../components/site/Doc";
import { Link, Mono } from "../../components/ui";
import { useOrganisms } from "../../lib/organisms";
import { AUTHORITY, DATA_PROTECTION_OFFICER, PROVIDER, SOURCES } from "../../lib/site/facts";
import { UPDATED } from "../../lib/site/dates";
import { storedHere } from "../../lib/site/storage";

/** What this server says of itself that the page states: the measurement id it counts visits with (`null`: none) and
 *  how visitors reach it over https (`null`: not stated); `undefined` where the server has not said (the page holds
 *  no answer of its `/version`). */
export interface ServerFacts {
  analytics: string | null | undefined;
  route: VersionResponse["https_route"] | undefined;
}

/** The facts the page was given to be drawn with (a frame of the build), in place of the server's word. */
const GivenFactsContext = createContext<ServerFacts | null>(null);

function useServer(): ServerFacts {
  const given = use(GivenFactsContext);
  // The server's word as it wrote it into the page, until the shell has read it: the first render already draws the
  // page the server drew, so nothing changes when the script takes over.
  const version = useOrganisms().version ?? (preloaded("/version") as VersionResponse | null);
  if (given) return given;
  return version
    ? { analytics: version.analytics_id ?? null, route: version.https_route ?? null }
    : { analytics: undefined, route: undefined };
}

/** A key of the browser's storage that may break only after its hyphens and colons, never inside a word. */
function breakable(key: string): ReactNode[] {
  return key.split(/(?<=[-:])/).flatMap((part, i) => (i === 0 ? [part] : [<wbr key={i} />, part]));
}

const GA = {
  cookies: "https://support.google.com/analytics/answer/11397207",
  ip: "https://support.google.com/analytics/answer/12017362",
  retention: "https://support.google.com/analytics/answer/7667196",
  terms: "https://business.safety.google/adsprocessorterms/",
  dpf: "https://www.dataprivacyframework.gov/participant/5780",
  optout: "https://tools.google.com/dlpage/gaoptout",
} as const;

function StorageTable({ lang }: { lang: "en" | "de" }) {
  const de = lang === "de";
  const { analytics } = useServer();
  const kept = storedHere(analytics);
  return (
    <Wide label={de ? "Tabelle der im Browser gespeicherten Schlüssel" : "The table of the keys kept in your browser"}>
      <table className="table doc__table doc__table--pairs">
        <caption>{de ? "Was die Website in Ihrem Browser speichert" : "What the site keeps in your browser"}</caption>
        <thead>
          <tr>
            <th scope="col">{de ? "Schlüssel" : "Key"}</th>
            <th scope="col">{de ? "Speicher" : "Storage"}</th>
            <th scope="col">{de ? "Inhalt" : "What it holds"}</th>
            <th scope="col">{de ? "Wann und wie lange" : "When and how long"}</th>
          </tr>
        </thead>
        <tbody>
          {kept.map((s) => (
            <tr key={s.key}>
              <th scope="row" className="doc__key">
                <Mono>{breakable(s.key)}</Mono>
              </th>
              <td>{s.where === "local" ? "localStorage" : "sessionStorage"}</td>
              <td>{s[lang].holds}</td>
              <td>{s[lang].when}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  );
}

function Controller({ lang }: { lang: "en" | "de" }) {
  const country = lang === "de" ? "Deutschland" : "Germany";
  return (
    <Address
      lines={[
        PROVIDER.name,
        PROVIDER.form,
        PROVIDER.street,
        `${PROVIDER.city}, ${country}`,
        `${lang === "de" ? "Telefon" : "Phone"} ${PROVIDER.phone}`,
        `${lang === "de" ? "E-Mail" : "Email"} ${PROVIDER.email}`,
      ]}
    />
  );
}

function Officer({ lang }: { lang: "en" | "de" }) {
  return (
    <Address
      lines={[
        DATA_PROTECTION_OFFICER.name,
        DATA_PROTECTION_OFFICER.street,
        `${DATA_PROTECTION_OFFICER.city}, ${lang === "de" ? "Deutschland" : "Germany"}`,
        `${lang === "de" ? "E-Mail" : "Email"} ${DATA_PROTECTION_OFFICER.email}`,
      ]}
    />
  );
}

function Authority({ lang }: { lang: "en" | "de" }) {
  return (
    <Address
      lines={[
        AUTHORITY[lang],
        AUTHORITY.street,
        `${AUTHORITY.city}, ${lang === "de" ? "Deutschland" : "Germany"}`,
        `${lang === "de" ? "Telefon" : "Phone"} ${AUTHORITY.phone}, ${lang === "de" ? "E-Mail" : "email"} ${AUTHORITY.email}`,
        <DocLink key="web" href={AUTHORITY.website}>
          www.bfdi.bund.de
        </DocLink>,
      ]}
    />
  );
}

/** Who holds the site's certificate, by the server's own word: Caddy (with a certificate from Let's Encrypt or one
 *  Helmholtz Munich gives), or Helmholtz Munich's reverse proxy in front of it, which then receives every request
 *  first, a visitor's address with it. */
function Certificate({ lang }: { lang: "en" | "de" }) {
  const { route } = useServer();
  if (lang === "de") {
    if (route === "lets_encrypt")
      return (
        <p>
          Caddy hält das Zertifikat der Website, das er bei Let&apos;s Encrypt anfordert und erneuert; dabei werden
          keine Daten von Besuchern übermittelt.
        </p>
      );
    if (route === "institute_certificate")
      return (
        <p>
          Caddy hält das Zertifikat der Website, das Helmholtz Munich ausstellt; dafür werden keine Daten von Besuchern
          übermittelt.
        </p>
      );
    if (route === "behind_proxy")
      return (
        <p>
          Vor Caddy steht der Reverse Proxy von Helmholtz Munich, der das Zertifikat der Website hält: Er empfängt jede
          Anfrage zuerst, mit Ihrer IP-Adresse und allem oben Genannten, und gibt sie mit Ihrer Adresse an Caddy weiter
          (so steht sie auch in Caddys Protokoll). Was der Proxy von einer Anfrage behält und wie lange, legt die IT von
          Helmholtz Munich für alle ihre Websites fest, nicht diese Website; Auskunft gibt der oben genannte
          Datenschutzbeauftragte.
        </p>
      );
    return (
      <p>
        Das Zertifikat der Website hält Caddy oder ein Reverse Proxy von Helmholtz Munich vor ihm;{" "}
        {route === null
          ? "welcher, gibt dieser Server nicht an."
          : "welcher, nennt diese Seite, sobald ihr Skript gelaufen ist."}
      </p>
    );
  }
  if (route === "lets_encrypt")
    return (
      <p>
        Caddy holds the site&apos;s certificate, which it obtains from Let&apos;s Encrypt and renews there; no data of
        visitors is sent there.
      </p>
    );
  if (route === "institute_certificate")
    return (
      <p>Caddy holds the site&apos;s certificate, which Helmholtz Munich issues; no data of visitors is sent for it.</p>
    );
  if (route === "behind_proxy")
    return (
      <p>
        In front of Caddy stands Helmholtz Munich&apos;s reverse proxy, which holds the site&apos;s certificate: it
        receives each request first, with your IP address and everything listed above, and passes it to Caddy with your
        address (so Caddy&apos;s log holds it too). What the proxy keeps of a request, and for how long, is set by
        Helmholtz Munich&apos;s IT for all its sites, not by this site; the data protection officer named above answers
        for it.
      </p>
    );
  return (
    <p>
      The site&apos;s certificate is held by Caddy or by a reverse proxy of Helmholtz Munich in front of it;{" "}
      {route === null ? "this server does not state which." : "this page names which once its script has run."}
    </p>
  );
}

/** The privacy page's summary (its cover), true of this server: whether it asks any other company anything (only
 *  where it counts visits, and then only after consent), what its log keeps and for how long, and where the
 *  institute's reverse proxy stands in front, that it receives a visitor's address too (the server section). */
function Summary({ lang }: { lang: "en" | "de" }) {
  const { analytics, route } = useServer();
  const proxy = route === "behind_proxy";
  if (lang === "de")
    return (
      <>
        <p>
          {analytics === null
            ? "Die Website setzt kein Cookie und fragt nichts bei anderen Unternehmen an: Dieser Server zählt keine Besuche."
            : analytics === undefined
              ? "Die Website setzt kein Cookie und fragt nichts bei anderen Unternehmen an, es sei denn, dieser Server zählt Besuche und Sie stimmen zu."
              : "Die Website setzt kein Cookie und fragt nichts bei anderen Unternehmen an, es sei denn, Sie stimmen der Besucherstatistik zu."}
        </p>
        <p>
          Ihr Server protokolliert jede Anfrage mit der angefragten Adresse und Ihrer IP-Adresse höchstens sieben Tage
          lang
          {proxy ? (
            <>
              ; der Proxy von Helmholtz Munich davor empfängt sie ebenfalls (<DocLink href="#server">unten</DocLink>).
            </>
          ) : (
            "."
          )}{" "}
          Eine gesendete Liste wird nirgends protokolliert.
        </p>
      </>
    );
  return (
    <>
      <p>
        {analytics === null
          ? "The site sets no cookie and asks nothing of any other company: this server counts no visits."
          : analytics === undefined
            ? "The site sets no cookie and asks nothing of any other company unless this server counts visits and you accept."
            : "The site sets no cookie and asks nothing of any other company unless you accept visitor statistics."}
      </p>
      <p>
        Its server logs each request, with the address asked for and your IP address, for seven days at most
        {proxy ? (
          <>
            ; Helmholtz Munich&apos;s proxy in front of it receives them too (<DocLink href="#server">below</DocLink>).
          </>
        ) : (
          "."
        )}{" "}
        A list you send is logged nowhere.
      </p>
    </>
  );
}

/** Where a visitor's address is kept besides the API, by the server's own word: Caddy's log, and the institute's
 *  reverse proxy where one stands in front; where the server does not say (or has not yet said) how it is reached,
 *  both, as the certificate's sentence says. */
function ProxyToo({ lang }: { lang: "en" | "de" }) {
  const { route } = useServer();
  if (lang === "de")
    return route === "behind_proxy" ? (
      <>Gespeichert wird sie in Caddys Protokoll oben und vom Reverse Proxy von Helmholtz Munich nach dessen Regeln.</>
    ) : route === null || route === undefined ? (
      <>Gespeichert wird sie in Caddys Protokoll oben und, wo einer vor Caddy steht, vom Reverse Proxy des Instituts.</>
    ) : (
      <>Caddys Protokoll oben ist der einzige Ort, an dem sie gespeichert wird.</>
    );
  return route === "behind_proxy" ? (
    <>it is kept in Caddy&apos;s log above and by Helmholtz Munich&apos;s reverse proxy, by the proxy&apos;s rules.</>
  ) : route === null || route === undefined ? (
    <>it is kept in Caddy&apos;s log above and, where one stands in front of Caddy, by the institute&apos;s proxy.</>
  ) : (
    <>Caddy&apos;s log above is the one place it is kept.</>
  );
}

/** A section as this server's page heads it: where the server counts no visits it asks no consent, and the section on
 *  visitor statistics is headed by its subject alone. */
function titled(section: DocSection, analytics: string | null | undefined, lang: "en" | "de"): DocSection {
  if (analytics !== null || (section.id !== "statistics" && section.id !== "statistik")) return section;
  return { ...section, title: lang === "de" ? "Besucherstatistik" : "Visitor statistics" };
}

/** Visitor statistics as this server counts them: with its measurement id and only after consent, or not at all. */
function Statistics({ lang, section }: { lang: "en" | "de"; section: DocSection }) {
  const { analytics } = useServer();
  const de = lang === "de";
  if (analytics === undefined)
    return (
      <Section section={section}>
        <p>
          {de
            ? "Besuche zählt nur das Skript dieser Seite, und nur nach Ihrer Einwilligung: Ohne Skript gelesen, wird nichts gezählt. Sobald das Skript gelaufen ist, steht hier, ob dieser Server Besuche zählt und wie."
            : "Visits are counted only by this page's script, and only after your consent: read without the script, nothing is counted. Once the script has run, this section says whether this server counts visits, and how."}
        </p>
      </Section>
    );
  if (analytics === null)
    return (
      <Section section={titled(section, analytics, lang)}>
        <p>
          {de
            ? "Dieser Server zählt keine Besuche: Er zeigt keinen Hinweis dazu, lädt kein Skript von Google und setzt kein Cookie."
            : "This server counts no visits: it shows no notice about it, loads no script of Google's and sets no cookie."}
        </p>
      </Section>
    );
  const cookie = `_ga_${analytics.replace(/^G-/, "")}`;
  if (de)
    return (
      <Section section={section}>
        <p>
          Mit Ihrer Einwilligung zählt die Website Besuche mit Google Analytics 4 (dem Datenstream{" "}
          <Mono>{analytics}</Mono>), damit wir erfahren, welche Seiten genutzt werden. Ein Hinweis am unteren Rand des
          Fensters fragt einmal; bevor Sie zustimmen, wird kein Skript von Google geladen und nichts an Google gesendet.
        </p>
        <p>Nachdem Sie zugestimmt haben:</p>
        <ul>
          <li>
            Das Skript von Google wird von <Mono>www.googletagmanager.com</Mono> geladen und setzt zwei Cookies auf der
            Adresse dieser Website (auf keiner Domain darüber): <Mono>_ga</Mono> (eine zufällige ID, die Besuche
            unterscheidet) und <Mono>{cookie}</Mono> (der Zustand des Besuchs), jeweils für zwei Jahre ab Ihrem letzten
            Besuch, wie <DocLink href={GA.cookies}>Google sie beschreibt</DocLink>, wobei Browser sie früher löschen
            können.
          </li>
          <li>
            Jede aufgerufene Seite wird mit ihrem Pfad und ihrem Namen gezählt, und sonst wird nichts von ihr gesendet,
            gleich, was Google Analytics messen soll: nie ihre Abfrage, die enthält, was Sie umwandeln, nie die Kennung
            in der Adresse der Seite eines Gens, kein Klick, kein Formular und kein Scrollen; eine Adresse, die keine
            Seite der Website ist, wird als <Mono>/404</Mono> gezählt. Google Analytics erfasst außerdem, wann und wie
            lange Sie aktiv waren, Ihren Gerätetyp, Browser, Ihr Betriebssystem, Ihre Bildschirmgröße und Sprache, die
            Website, über die Sie kamen (nur ihre Adresse ohne Pfad und Abfrage), und einen ungefähren Standort (Stadt
            und Land), abgeleitet aus Ihrer IP-Adresse, die Google nur dafür nutzt und für Besucher aus der EU nicht
            speichert (<DocLink href={GA.ip}>Google</DocLink>).
          </li>
          <li>
            Google-Signale und die Nutzung für Werbung sind ausgeschaltet; die Website sendet keinen Namen, keine
            Nutzer-ID und nichts, was Sie eingeben.
          </li>
        </ul>
        <p>
          Die Website sendet diese Daten an die Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland,
          die Google Analytics als Auftragsverarbeiter nach ihren{" "}
          <DocLink href={GA.terms}>Auftragsverarbeitungsbedingungen</DocLink> anbietet. Sie können an die Google LLC in
          den USA übermittelt werden, die unter dem <DocLink href={GA.dpf}>EU-US Data Privacy Framework</DocLink>{" "}
          zertifiziert ist (ein Angemessenheitsbeschluss der Europäischen Kommission, Art. 45 DSGVO). Die Daten
          einzelner Besuche werden nach der für die Property eingestellten Aufbewahrungsdauer gelöscht (die
          Voreinstellung von Google Analytics sind zwei Monate: <DocLink href={GA.retention}>Google</DocLink>); Summen
          in den Berichten bleiben erhalten.
        </p>
        <p>
          Rechtsgrundlage ist Ihre Einwilligung: Art. 6 Abs. 1 lit. a DSGVO und für die Cookies § 25 Abs. 1 TDDDG. Sie
          können sie jederzeit über „Cookies“ am Fuß jeder Seite widerrufen, das erneut fragt; der Widerruf gilt in
          allen offenen Tabs der Website, und die bis dahin erfolgte Zählung bleibt rechtmäßig (Art. 7 Abs. 3 DSGVO).
          Das <DocLink href={GA.optout}>Browser-Add-on</DocLink> von Google schaltet Google Analytics auf allen Websites
          ab.
        </p>
      </Section>
    );
  return (
    <Section section={section}>
      <p>
        With your consent, the site counts visits with Google Analytics 4 (the stream <Mono>{analytics}</Mono>), so that
        we learn which pages are used. A notice at the foot of the window asks once; until you accept, no script of
        Google is loaded and nothing is sent to Google.
      </p>
      <p>After you accept:</p>
      <ul>
        <li>
          Google&apos;s script is loaded from <Mono>www.googletagmanager.com</Mono> and sets two cookies on this
          site&apos;s own address (on no domain above it): <Mono>_ga</Mono> (a random id that tells visits apart) and{" "}
          <Mono>{cookie}</Mono> (the state of the visit), each for two years from your last visit, as{" "}
          <DocLink href={GA.cookies}>Google describes them</DocLink>, though browsers may delete them sooner.
        </li>
        <li>
          Each page you view is counted by its path and its name, and nothing else of it is sent, whatever Google
          Analytics is set to measure: never its query, which holds what you convert, nor the gene id in the address of
          a gene&apos;s page, nor a click, a form or a scroll; an address that is no page of the site is counted as{" "}
          <Mono>/404</Mono>. Google Analytics also records when and for how long you were active, your type of device,
          browser, operating system, screen size and language, the site that brought you here (its address alone,
          without path or query), and an approximate location (city and country) derived from your IP address, which
          Google uses for that alone and does not store for visitors from the EU (<DocLink href={GA.ip}>Google</DocLink>
          ).
        </li>
        <li>
          Google signals and the use for advertising are turned off; the site sends no name, no user id and nothing you
          type.
        </li>
      </ul>
      <p>
        The site sends these data to Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Ireland, which
        offers Google Analytics as a processor under its <DocLink href={GA.terms}>data processing terms</DocLink>. They
        may be transferred to Google LLC in the USA, which is certified under the{" "}
        <DocLink href={GA.dpf}>EU-US Data Privacy Framework</DocLink> (an adequacy decision of the European Commission,
        Art. 45 GDPR). The data of single visits are deleted after the retention period set for the property (two months
        is the default of Google Analytics: <DocLink href={GA.retention}>Google</DocLink>); totals in its reports are
        kept.
      </p>
      <p>
        The legal basis is your consent: Art. 6(1)(a) GDPR, and § 25(1) TDDDG for the cookies. You can withdraw it at
        any time with “Cookies” at the foot of every page, which asks again; a withdrawal holds in every open tab of the
        site, and the counting already done stays lawful (Art. 7(3) GDPR). Google&apos;s{" "}
        <DocLink href={GA.optout}>browser add-on</DocLink> turns Google Analytics off on every site.
      </p>
    </Section>
  );
}

const EN = {
  controller: { id: "controller", title: "Who is responsible" },
  server: { id: "server", title: "The server: what a visit leaves" },
  api: { id: "api", title: "The API: what a request leaves" },
  browser: { id: "browser", title: "Stored in your browser" },
  statistics: { id: "statistics", title: "Visitor statistics, only with your consent" },
  others: { id: "other-sites", title: "Nothing from other sites" },
  rights: { id: "rights", title: "Your rights" },
  changes: { id: "changes", title: "Changes to this page" },
} satisfies Record<string, DocSection>;

function English() {
  const { analytics } = useServer();
  return (
    <Doc
      head={
        <DocHead
          title="Privacy"
          lede="What IDTrack's web app processes, why, for how long, and whom to ask."
          updated={UPDATED.privacy}
          other={{ to: "/privacy/de", lang: "de" }}
        />
      }
      summary={<Summary lang="en" />}
      sections={Object.values(EN).map((s) => titled(s, analytics, "en"))}
    >
      <Section section={EN.controller}>
        <p>The controller under the General Data Protection Regulation (GDPR) is</p>
        <Controller lang="en" />
        <p>Its data protection officer is</p>
        <Officer lang="en" />
        <p>
          Write to the data protection officer to exercise your rights (<DocLink href="#rights">below</DocLink>). Both
          are named as on Helmholtz Munich&apos;s own <DocLink href={SOURCES.privacy}>privacy policy</DocLink>.
          Questions about the site itself go to its repository&apos;s issues (<Link to="/legal">legal notice</Link>).
        </p>
      </Section>

      <Section section={EN.server}>
        <p>
          The site runs on a virtual machine of Helmholtz Munich. In front of IDTrack&apos;s server stands Caddy, a web
          server that passes each request on. To answer, it reads what every browser sends with a request, and writes
          one line per request to its access log:
        </p>
        <ul>
          <li>the time, your IP address and port, and the protocol;</li>
          <li>
            the method and the address asked for, its query included (where an identifier is converted by address, or a
            gene&apos;s page opened, the identifier);
          </li>
          <li>
            the headers your browser sent, such as its name and version, the languages it prefers and the page you came
            from (cookies and credentials are replaced by the word REDACTED);
          </li>
          <li>the status of the answer, its size, the time it took and its headers.</li>
        </ul>
        <p>
          Where Caddy itself fails at a request, it may also write the request, with the same details, to a log of
          errors. Both logs begin a new file every midnight and keep six earlier days: a line is deleted at most seven
          days after it was written. They stay on the machine; nobody outside the people who run it reads them, and they
          are used only to keep the site working and secure.
        </p>
        <Certificate lang="en" />
        <p>
          The legal basis is Art. 6(1)(f) GDPR: Helmholtz Munich&apos;s legitimate interest in delivering the site
          securely and reliably. You are not obliged to provide these data, but without them the site cannot be
          delivered to you. No decision about you is made by automated means, profiling included (Art. 22 GDPR).
        </p>
      </Section>

      <Section section={EN.api}>
        <p>
          IDTrack&apos;s server (the API, which also sends the pages) writes one line per request to its own log: the
          method, the path asked for without its query and without the gene id of a gene&apos;s page (so no identifier
          you convert or look up), the status, the time taken and a random request id. It does not write your IP
          address: <ProxyToo lang="en" /> The server&apos;s log is kept on the machine in at most five files of 20 MB,
          the oldest removed as new lines come.
        </p>
        <p>
          To share the server fairly, it counts each client&apos;s recent requests and seconds of search. Your address
          (for IPv6, its first 64 bits) only chooses a counter, through a keyed hash whose key is drawn anew at each
          start; the address itself is not stored, and the counters are lost when the server restarts.
        </p>
        <p>
          The server&apos;s load, shown in the site&apos;s header and in <Mono>GET /api/v1/status</Mono>, is made of
          totals only (processor time, memory, how long requests took, how many are waiting), for the last 15 minutes,
          in memory. Answers are kept in memory for up to ten minutes, so that the same question is answered again
          without a new search; each with a keyed hash of the address that asked (never the address), so that no visitor
          learns from the server what another asked.
        </p>
        <p>The legal basis is Art. 6(1)(f) GDPR, as above.</p>
      </Section>

      <Section section={EN.browser}>
        <p>
          The site itself sets no cookie. It keeps a few choices and drafts in your browser&apos;s storage, where the
          pages read them; of them only the organism kept is sent again, to this server alone, as part of the addresses
          a page asks (it names the graph shown):
        </p>
        <StorageTable lang="en" />
        <p>
          Storing them is needed for what you ask the site to do (§ 25(2) no. 2 TDDDG). You can remove them at any time
          by clearing this site&apos;s data in your browser.
        </p>
      </Section>

      <Statistics lang="en" section={EN.statistics} />

      <Section section={EN.others}>
        <p>
          The fonts, scripts, images and data of every page come from this site itself: before you accept visitor
          statistics, no page asks anything of another site (a test of the site checks every page for it). Links to
          IDTrack&apos;s documentation, to GitHub, to PyPI or to a database are only links: following one is a visit to
          that site, under its own privacy terms.
        </p>
      </Section>

      <Section section={EN.rights}>
        <p>
          You have the right of access to the data about you (Art. 15 GDPR), to rectification (Art. 16), to erasure
          (Art. 17), to restriction of processing (Art. 18), to data portability (Art. 20) and to withdraw a consent at
          any time (Art. 7(3)). To exercise them, write to the data protection officer named above. Note that the site
          cannot tell which lines of its logs are yours unless you tell it your IP address and the time of your visit.
        </p>
        <h3>Your right to object</h3>
        <p>
          Where the site processes data about you for a legitimate interest (Art. 6(1)(f) GDPR: the logs of the server
          and of the API, above), you may object to it at any time, on grounds relating to your particular situation
          (Art. 21 GDPR), by writing to the data protection officer. The processing then stops, unless Helmholtz Munich
          shows compelling legitimate grounds that override your interests, rights and freedoms, or it serves the
          establishment, exercise or defence of legal claims.
        </p>
        <p>
          You also have the right to lodge a complaint with a supervisory authority (Art. 77 GDPR). The authority
          responsible for Helmholtz Munich is
        </p>
        <Authority lang="en" />
      </Section>

      <Section section={EN.changes}>
        <p>
          This page is changed whenever what the site processes changes, and dated above. It describes the site as its
          code and its settings are published in its repository (<Mono>deploy/</Mono> and <Mono>web/</Mono> of{" "}
          <DocLink href="https://github.com/theislab/idtrack-web">idtrack-web</DocLink>).
        </p>
      </Section>
    </Doc>
  );
}

const DE = {
  controller: { id: "verantwortlicher", title: "Verantwortlicher" },
  server: { id: "server", title: "Der Server: was ein Besuch hinterlässt" },
  api: { id: "api", title: "Die API: was eine Anfrage hinterlässt" },
  browser: { id: "browser", title: "Im Browser gespeichert" },
  statistics: { id: "statistik", title: "Besucherstatistik, nur mit Ihrer Einwilligung" },
  others: { id: "andere-websites", title: "Nichts von anderen Websites" },
  rights: { id: "rechte", title: "Ihre Rechte" },
  changes: { id: "aenderungen", title: "Änderungen dieser Seite" },
} satisfies Record<string, DocSection>;

function German(): ReactNode {
  const { analytics } = useServer();
  return (
    <Doc
      lang="de"
      head={
        <DocHead
          title="Datenschutz"
          lede="Was die Web-App von IDTrack verarbeitet, warum, wie lange, und wen Sie fragen können."
          updated={UPDATED.privacy}
          lang="de"
          other={{ to: "/privacy", lang: "en" }}
        />
      }
      summary={<Summary lang="de" />}
      sections={Object.values(DE).map((s) => titled(s, analytics, "de"))}
    >
      <Section section={DE.controller}>
        <p>Verantwortlicher im Sinne der Datenschutz-Grundverordnung (DSGVO) ist</p>
        <Controller lang="de" />
        <p>Der Datenschutzbeauftragte des Verantwortlichen ist</p>
        <Officer lang="de" />
        <p>
          Wenden Sie sich an den Datenschutzbeauftragten, um Ihre Rechte auszuüben (
          <DocLink href="#rechte">unten</DocLink>). Beide sind so genannt wie in der{" "}
          <DocLink href={SOURCES.datenschutz}>Datenschutzerklärung</DocLink> von Helmholtz Munich. Fragen zur Website
          selbst richten Sie an die Issues ihres Repositorys (<Link to="/legal/de">Impressum</Link>
          ).
        </p>
      </Section>

      <Section section={DE.server}>
        <p>
          Die Website läuft auf einer virtuellen Maschine von Helmholtz Munich. Vor dem Server von IDTrack steht Caddy,
          ein Webserver, der jede Anfrage weitergibt. Um zu antworten, liest er, was jeder Browser mit einer Anfrage
          sendet, und schreibt je Anfrage eine Zeile in sein Zugriffsprotokoll:
        </p>
        <ul>
          <li>die Zeit, Ihre IP-Adresse und Ihren Port sowie das Protokoll;</li>
          <li>
            die Methode und die angefragte Adresse samt Abfrage (wird eine Kennung per Adresse umgewandelt oder die
            Seite eines Gens geöffnet: die Kennung);
          </li>
          <li>
            die Kopfzeilen, die Ihr Browser sendet, etwa seinen Namen und seine Version, die bevorzugten Sprachen und
            die Seite, von der Sie kamen (Cookies und Zugangsdaten werden durch das Wort REDACTED ersetzt);
          </li>
          <li>den Status der Antwort, ihre Größe, ihre Dauer und ihre Kopfzeilen.</li>
        </ul>
        <p>
          Scheitert Caddy selbst an einer Anfrage, kann er sie mit denselben Angaben auch in ein Fehlerprotokoll
          schreiben. Beide Protokolle beginnen jede Mitternacht eine neue Datei und behalten sechs frühere Tage: Eine
          Zeile wird spätestens sieben Tage nach ihrem Schreiben gelöscht. Sie bleiben auf der Maschine; nur die
          Personen, die sie betreiben, lesen sie, und nur, um die Website funktionsfähig und sicher zu halten.
        </p>
        <Certificate lang="de" />
        <p>
          Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO: das berechtigte Interesse von Helmholtz Munich, die Website
          sicher und zuverlässig bereitzustellen. Sie sind nicht verpflichtet, diese Daten bereitzustellen; ohne sie
          kann die Website Ihnen aber nicht ausgeliefert werden. Über Sie wird nicht automatisiert entschieden, auch
          nicht durch Profiling (Art. 22 DSGVO).
        </p>
      </Section>

      <Section section={DE.api}>
        <p>
          Der Server von IDTrack (die API, die auch die Seiten sendet) schreibt je Anfrage eine Zeile in sein eigenes
          Protokoll: die Methode, den angefragten Pfad ohne seine Abfrage und ohne die Kennung der Seite eines Gens
          (also keine Kennung, die Sie umwandeln oder nachschlagen), den Status, die Dauer und eine zufällige
          Anfrage-ID. Ihre IP-Adresse schreibt er nicht: <ProxyToo lang="de" /> Das Protokoll des Servers wird auf der
          Maschine in höchstens fünf Dateien zu 20 MB gehalten; die älteste wird entfernt, wenn neue Zeilen kommen.
        </p>
        <p>
          Um den Server gerecht zu teilen, zählt er die letzten Anfragen und Suchsekunden jedes Clients. Ihre Adresse
          (bei IPv6 ihre ersten 64 Bit) wählt nur einen Zähler, über einen Hash mit einem Schlüssel, der bei jedem Start
          neu gezogen wird; die Adresse selbst wird nicht gespeichert, und die Zähler gehen beim Neustart des Servers
          verloren.
        </p>
        <p>
          Die Last des Servers, angezeigt im Kopf der Website und unter <Mono>GET /api/v1/status</Mono>, besteht nur aus
          Summen (Rechenzeit, Speicher, Dauer der Anfragen, wartende Anfragen) der letzten 15 Minuten, im Speicher.
          Antworten werden bis zu zehn Minuten im Speicher gehalten, damit dieselbe Frage ohne neue Suche erneut
          beantwortet wird; jede mit einem mit Schlüssel gebildeten Hashwert der fragenden Adresse (nie der Adresse
          selbst), damit kein Besucher vom Server erfährt, was ein anderer gefragt hat.
        </p>
        <p>Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, wie oben.</p>
      </Section>

      <Section section={DE.browser}>
        <p>
          Die Website selbst setzt kein Cookie. Sie hält einige Einstellungen und Entwürfe im Speicher Ihres Browsers,
          wo die Seiten sie lesen; davon wird nur der gespeicherte Organismus erneut gesendet, allein an diesen Server,
          als Teil der Adressen, die eine Seite anfragt (er nennt den gezeigten Graphen):
        </p>
        <StorageTable lang="de" />
        <p>
          Ihre Speicherung ist für das erforderlich, worum Sie die Website bitten (§ 25 Abs. 2 Nr. 2 TDDDG). Sie können
          sie jederzeit entfernen, indem Sie die Daten dieser Website in Ihrem Browser löschen.
        </p>
      </Section>

      <Statistics lang="de" section={DE.statistics} />

      <Section section={DE.others}>
        <p>
          Schriften, Skripte, Bilder und Daten jeder Seite stammen von dieser Website selbst: Bevor Sie der
          Besucherstatistik zustimmen, fragt keine Seite etwas bei einer anderen Website an (ein Test der Website prüft
          das auf jeder Seite). Links zur Dokumentation von IDTrack, zu GitHub, zu PyPI oder zu einer Datenbank sind nur
          Links: Wer einem folgt, besucht diese Website zu ihren eigenen Datenschutzbedingungen.
        </p>
      </Section>

      <Section section={DE.rights}>
        <p>
          Sie haben das Recht auf Auskunft über die Sie betreffenden Daten (Art. 15 DSGVO), auf Berichtigung (Art. 16),
          auf Löschung (Art. 17), auf Einschränkung der Verarbeitung (Art. 18), auf Datenübertragbarkeit (Art. 20) und
          auf jederzeitigen Widerruf einer Einwilligung (Art. 7 Abs. 3). Wenden Sie sich dazu an den oben genannten
          Datenschutzbeauftragten. Die Website kann nicht erkennen, welche Zeilen ihrer Protokolle Ihre sind, wenn Sie
          ihr nicht Ihre IP-Adresse und die Zeit Ihres Besuchs nennen.
        </p>
        <h3>Ihr Widerspruchsrecht</h3>
        <p>
          Soweit die Website Daten über Sie auf Grund eines berechtigten Interesses verarbeitet (Art. 6 Abs. 1 lit. f
          DSGVO: die Protokolle des Servers und der API, oben), können Sie dem aus Gründen, die sich aus Ihrer
          besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO); schreiben Sie dazu an den
          Datenschutzbeauftragten. Die Verarbeitung endet dann, es sei denn, Helmholtz Munich weist zwingende
          schutzwürdige Gründe nach, die Ihre Interessen, Rechte und Freiheiten überwiegen, oder sie dient der
          Geltendmachung, Ausübung oder Verteidigung von Rechtsansprüchen.
        </p>
        <p>
          Sie haben außerdem das Recht auf Beschwerde bei einer Aufsichtsbehörde (Art. 77 DSGVO). Zuständig für
          Helmholtz Munich ist
        </p>
        <Authority lang="de" />
      </Section>

      <Section section={DE.changes}>
        <p>
          Diese Seite wird geändert, sobald sich ändert, was die Website verarbeitet, und oben datiert. Sie beschreibt
          die Website so, wie ihr Code und ihre Einstellungen in ihrem Repository veröffentlicht sind (
          <Mono>deploy/</Mono> und <Mono>web/</Mono> von{" "}
          <DocLink href="https://github.com/theislab/idtrack-web">idtrack-web</DocLink>).
        </p>
      </Section>
    </Doc>
  );
}

export function PrivacyPage({ lang = "en", facts }: { lang?: "en" | "de"; facts?: ServerFacts }) {
  const page = lang === "de" ? <German /> : <English />;
  return facts ? <GivenFactsContext value={facts}>{page}</GivenFactsContext> : page;
}
