import { Link } from "react-router-dom";

// Wersja do przeglądu przez prawnika przed szerszym uruchomieniem serwisu.

export default function Regulamin() {
  return (
    <div className="min-h-screen bg-ground" data-testid="terms-page">
      <header className="border-b border-ink/10 bg-white">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="font-display uppercase tracking-tight text-lg text-ink">LOKUM.PDF</Link>
          <Link to="/polityka-prywatnosci" className="text-sm text-ink/60 hover:text-ink">Polityka prywatności</Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 text-ink space-y-8 leading-relaxed">
        <div>
          <h1 className="font-display text-3xl uppercase tracking-tight mb-2">Regulamin serwisu LOKUM.PDF</h1>
          <p className="text-sm text-ink/60">Obowiązuje od: 07.12.2026</p>
        </div>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">1. Postanowienia ogólne</h2>
          <p>
            Regulamin określa zasady korzystania z serwisu internetowego LOKUM.PDF dostępnego pod adresem lokumpdf.pl
            (dalej: „Serwis"). Usługodawcą jest Stanisław Wałach, osoba fizyczna (dalej: „Usługodawca").
            Kontakt: kontakt@lokumpdf.pl.
          </p>
          <p>
            Korzystanie z Serwisu oznacza akceptację Regulaminu. Zasady przetwarzania danych osobowych opisuje{" "}
            <Link to="/polityka-prywatnosci" className="underline">Polityka prywatności</Link>.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">2. Zakres usług</h2>
          <p>Serwis umożliwia zalogowanemu użytkownikowi:</p>
          <ul className="list-disc pl-6 space-y-1">
            <li>prowadzenie listy swoich lokali,</li>
            <li>generowanie dokumentów w formacie PDF: umowy najmu, potwierdzenia kaucji, protokołu zdawczo-odbiorczego i rozliczenia mediów,</li>
            <li>składanie na dokumentach podpisów odręcznych narysowanych na ekranie urządzenia.</li>
          </ul>
          <p>
            Wymagania techniczne: urządzenie z dostępem do internetu i aktualna przeglądarka internetowa z włączoną obsługą
            plików cookies i JavaScript.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">3. Wersja testowa</h2>
          <p>
            Serwis jest obecnie udostępniany w wersji testowej, nieodpłatnie. Usługodawca może zmieniać funkcje Serwisu, czasowo
            go wyłączać lub wprowadzić odpłatność w przyszłości. O wprowadzeniu opłat użytkownicy zostaną poinformowani z
            wyprzedzeniem i nie zostaną obciążeni bez swojej wyraźnej zgody.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">4. Konto użytkownika</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>Konto może założyć osoba pełnoletnia, podając prawdziwe imię i adres e-mail oraz ustalając hasło.</li>
            <li>Użytkownik odpowiada za zachowanie hasła w tajemnicy i za działania wykonane z użyciem jego konta.</li>
            <li>Użytkownik może w każdej chwili zrezygnować z usługi i usunąć konto samodzielnie w panelu (zakładka „Konto i dane”) albo zażądać jego usunięcia, pisząc na adres kontakt@lokumpdf.pl.</li>
            <li>Usługodawca może zablokować lub usunąć konto w razie naruszenia Regulaminu, o ile to możliwe, po uprzedzeniu użytkownika.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">5. Dokumenty nie są poradą prawną</h2>
          <p>
            Dokumenty generowane w Serwisie powstają na podstawie ogólnych wzorów i danych wpisanych przez użytkownika.
            <strong> Nie stanowią porady prawnej</strong> ani nie zastępują konsultacji z prawnikiem. Użytkownik samodzielnie
            sprawdza, czy treść dokumentu jest odpowiednia i zgodna z przepisami w jego sytuacji, i samodzielnie decyduje o jego
            użyciu.
          </p>
          <p>
            Dotyczy to w szczególności najmu okazjonalnego, którego skuteczność zależy od dodatkowych wymogów określonych
            w przepisach, niespełnianych przez sam fakt wygenerowania dokumentu w Serwisie. Podpis narysowany na ekranie nie jest
            kwalifikowanym podpisem elektronicznym.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">6. Zasady korzystania i zakazy</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>Zabronione jest wprowadzanie treści bezprawnych oraz danych osób trzecich bez podstawy prawnej.</li>
            <li>Zabronione jest zakłócanie działania Serwisu, próby nieuprawnionego dostępu i pobieranie danych innych użytkowników.</li>
            <li>Użytkownik odpowiada za prawdziwość i zgodność z prawem danych, które wpisuje w Serwisie.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">7. Dane osób trzecich i powierzenie przetwarzania</h2>
          <p>
            Jeżeli użytkownik wprowadza w Serwisie dane osób trzecich (np. najemców), jest administratorem tych danych, a Usługodawca
            przetwarza je w jego imieniu (powierzenie przetwarzania w rozumieniu art. 28 RODO) na następujących zasadach:
          </p>
          <ul className="list-disc pl-6 space-y-1">
            <li>Cel: wyłącznie świadczenie usług Serwisu, w tym wygenerowanie dokumentu PDF.</li>
            <li>Zakres: dane wpisane w formularzach i na liście lokali, w tym imiona i nazwiska, adresy i numery dokumentów tożsamości.</li>
            <li>Czas: do usunięcia danych lub konta przez użytkownika.</li>
            <li>Usługodawca przetwarza dane na udokumentowane polecenie użytkownika, zachowuje je w poufności i stosuje środki bezpieczeństwa opisane w Polityce prywatności.</li>
            <li>Usługodawca korzysta z dalszych podmiotów przetwarzających wskazanych w Polityce prywatności i zapewnia im zbliżone obowiązki ochrony danych.</li>
            <li>Na żądanie użytkownika Usługodawca pomaga w wykonaniu obowiązków związanych z prawami osób, których dane dotyczą, a po zakończeniu usługi usuwa dane.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">8. Odpowiedzialność</h2>
          <p>
            Serwis jest udostępniany w wersji testowej, bez gwarancji nieprzerwanego i bezbłędnego działania. W granicach
            dozwolonych prawem Usługodawca nie odpowiada za szkody wynikające z użycia dokumentów wygenerowanych w Serwisie,
            z błędnych lub niekompletnych danych wpisanych przez użytkownika oraz z przerw w działaniu Serwisu. Powyższe nie wyłącza
            odpowiedzialności, której nie można wyłączyć lub ograniczyć na podstawie obowiązujących przepisów, w tym
            odpowiedzialności za szkody wyrządzone umyślnie.
          </p>
          <p>Zalecamy zachowanie własnej kopii wygenerowanych dokumentów, ponieważ Serwis nie przechowuje plików PDF.</p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">9. Reklamacje</h2>
          <p>
            Reklamacje i zgłoszenia dotyczące działania Serwisu można kierować na adres kontakt@lokumpdf.pl. Usługodawca
            rozpatruje je w terminie 14 dni od otrzymania i odpowiada na adres e-mail, z którego przyszło zgłoszenie.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">10. Zmiany Regulaminu i postanowienia końcowe</h2>
          <p>
            Usługodawca może zmienić Regulamin z ważnych powodów (np. zmiana przepisów lub funkcji Serwisu). O zmianie poinformuje
            na stronie z co najmniej 14-dniowym wyprzedzeniem. Użytkownik, który nie akceptuje zmian, może usunąć konto.
          </p>
          <p>W sprawach nieuregulowanych stosuje się prawo polskie.</p>
        </section>
      </main>
    </div>
  );
}