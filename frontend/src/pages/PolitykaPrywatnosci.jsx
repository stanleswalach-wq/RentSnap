import { Link } from "react-router-dom";

// Wersja do przeglądu przez prawnika przed szerszym uruchomieniem serwisu.

export default function PolitykaPrywatnosci() {
  return (
    <div className="min-h-screen bg-ground" data-testid="privacy-page">
      <header className="border-b border-ink/10 bg-white">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="font-display uppercase tracking-tight text-lg text-ink">LOKUM.PDF</Link>
          <Link to="/regulamin" className="text-sm text-ink/60 hover:text-ink">Regulamin</Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 text-ink space-y-8 leading-relaxed">
        <div>
          <h1 className="font-display text-3xl uppercase tracking-tight mb-2">Polityka prywatności</h1>
          <p className="text-sm text-ink/60">Serwis LOKUM.PDF (lokumpdf.pl). Ostatnia aktualizacja: 27.12.2026</p>
        </div>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">1. Administrator danych</h2>
          <p>
            Administratorem danych osobowych jest Stanisław Wałach, osoba fizyczna (dalej: „Administrator").
          </p>
          <p>Kontakt w sprawach danych osobowych: <strong>kontakt@lokumpdf.pl</strong>.</p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">2. Jakie dane przetwarzamy, w jakim celu i na jakiej podstawie</h2>
          <ul className="list-disc pl-6 space-y-3">
            <li>
              <strong>Konto użytkownika</strong> (imię, adres e-mail, hasło zapisane wyłącznie w postaci skrótu, data założenia konta).
              Cel: założenie i obsługa konta oraz świadczenie usługi. Podstawa: wykonanie umowy (art. 6 ust. 1 lit. b RODO).
              Okres: do usunięcia konta.
            </li>
            <li>
              <strong>Odpowiedź na pytanie „Skąd o nas wiesz?”</strong> (nieobowiązkowa, podawana przy rejestracji i zapisywana przy koncie).
              Cel: sprawdzenie, skąd użytkownicy dowiadują się o serwisie. Podstawa: prawnie uzasadniony interes Administratora
              (art. 6 ust. 1 lit. f RODO). Okres: do usunięcia konta.
            </li>
            <li>
              <strong>Profil wynajmującego</strong> (imię i nazwisko lub nazwa, miejscowość, adres korespondencyjny, opcjonalnie numer rachunku do wpłat czynszu oraz opcjonalnie identyfikator, np. numer PESEL),
              które użytkownik sam wpisuje, aby były podstawiane do dokumentów. Cel: wygoda korzystania z usługi. Podstawa:
              wykonanie umowy. Okres: do usunięcia konta. Identyfikator jest dobrowolny i można go nie zapisywać.
            </li>
            <li>
              <strong>Lista lokali</strong> (adres, miejscowość, metraż, księga wieczysta, numery liczników, wyposażenie i stan lokalu, imię i nazwisko najemcy,
              opcjonalnie jego telefon, adres e-mail, adres korespondencyjny i numer rachunku do zwrotu kaucji, wysokość czynszu i kaucji oraz zapamiętane
              warunki umowy), które użytkownik sam wpisuje. Nie zapisujemy numerów PESEL ani dokumentów tożsamości najemców.
              Cel: świadczenie usługi. Podstawa: wykonanie umowy. Okres: do usunięcia konta.
              W zakresie danych osób trzecich (np. najemców) zob. punkt 5.
            </li>
            <li>
              <strong>Przypomnienia e-mail</strong> (rodzaj i termin przypomnienia, tytuł i notatka wpisane przez użytkownika, powiązany lokal,
              informacja, które wiadomości zostały wysłane). Wiadomości wysyłamy na adres e-mail konta, przez dostawcę usług e-mail (Resend).
              Cel: świadczenie usługi. Podstawa: wykonanie umowy. Okres: do usunięcia przypomnienia lub konta.
            </li>
            <li>
              <strong>Czynsze i zaległości</strong> (po włączeniu przez użytkownika dla danego lokalu: kwota i termin czynszu, miesiące, status
              „opłacony / nie wpłynął”, data i kwota wpłaty wpisane przez użytkownika, jednorazowy token w linku z wiadomości e-mail). Wiadomości
              „Czy czynsz wpłynął?” wysyłamy na adres e-mail konta. Nie łączymy się z rachunkiem bankowym. Cel: świadczenie usługi. Podstawa:
              wykonanie umowy. Okres: do wyłączenia i usunięcia lokalu lub konta. Podsumowanie podatkowe ma charakter informacyjny.
            </li>
            <li>
              <strong>Portal najemcy</strong> (gdy wynajmujący udostępni najemcy prywatny link do lokalu: miesiąc, data i kwota zgłaszanej
              wpłaty, stany liczników, opis usterki i uwagi wpisane przez najemcę, status zgłoszenia oraz skrót linku). Najemca nie zakłada
              konta, a strona portalu nie zapisuje plików cookies. Zgłoszenie widzi tylko wynajmujący tego lokalu, a do jego historii trafia
              dopiero po potwierdzeniu. Wynajmujący dostaje powiadomienie e-mail o nowym zgłoszeniu. Cel: świadczenie usługi. Okres: do
              usunięcia lokalu lub konta przez wynajmującego. Wyłączenie linku zatrzymuje nowe zgłoszenia. W tym zakresie zob. też punkt 5.
            </li>
            <li>
              <strong>Stany liczników</strong> (data odczytu, stany liczników prądu, wody i gazu oraz notatka wpisane przez użytkownika
              w teczce lokalu). Na ich podstawie liczymy zużycie i uzupełniamy rozliczenie mediów. Cel: świadczenie usługi. Podstawa:
              wykonanie umowy. Okres: do usunięcia odczytu, lokalu lub konta.
            </li>
            <li>
              <strong>Dane wpisywane w generatorach dokumentów</strong> (np. imiona i nazwiska stron, adresy, numery dokumentów
              tożsamości, kwoty, odczyty liczników, podpisy, zdjęcia). Są przetwarzane wyłącznie w celu wygenerowania pliku PDF.
              Nie dotyczy to stanów liczników, które użytkownik sam zapisze w teczce lokalu (opisanych wyżej).
              Nie zapisujemy ich w bazie danych serwisu ani nie przechowujemy wygenerowanych plików na serwerze.
            </li>
            <li>
              <strong>Bezpieczeństwo logowania</strong> (adres IP i adres e-mail przy nieudanych próbach logowania, licznik prób, czas blokady).
              Cel: ochrona kont przed zgadywaniem haseł. Podstawa: prawnie uzasadniony interes Administratora (art. 6 ust. 1 lit. f RODO).
              Okres: do 24 godzin od ostatniej nieudanej próby albo do udanego logowania.
            </li>
            <li>
              <strong>Potwierdzenie adresu e-mail</strong> (status potwierdzenia oraz jednorazowy token zapisany w postaci skrótu,
              ważny 48 godzin, wysyłany w wiadomości e-mail). Cel: upewnienie się, że konto jest przypisane do adresu, którym
              dysponuje użytkownik. Podstawa: wykonanie umowy oraz prawnie uzasadniony interes Administratora (bezpieczeństwo kont).
              Token jest usuwany po użyciu lub po wygaśnięciu.
            </li>
            <li>
              <strong>Resetowanie hasła</strong> (jednorazowy token zapisany w postaci skrótu, ważny 60 minut, oraz wiadomość e-mail z linkiem).
              Podstawa: wykonanie umowy. Token jest usuwany po użyciu lub po wygaśnięciu.
            </li>
            <li>
              <strong>Formularz kontaktowy i korespondencja e-mail</strong> (imię, adres e-mail, rodzaj użytkownika, treść wiadomości).
              Cel: odpowiedź na zapytanie. Podstawa: prawnie uzasadniony interes Administratora (art. 6 ust. 1 lit. f RODO)
              lub działania przed zawarciem umowy (lit. b). Okres: do 12 miesięcy od zakończenia korespondencji.
            </li>
            <li>
              <strong>Logi techniczne</strong> prowadzone przez dostawców hostingu (m.in. adres IP, czas i adres zapytania).
              Cel: bezpieczeństwo i prawidłowe działanie serwisu. Podstawa: prawnie uzasadniony interes Administratora.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">3. Pliki cookies</h2>
          <p>
            Serwis używa wyłącznie plików cookies niezbędnych do działania logowania (<code>access_token</code> ważny około 60 minut
            i <code>refresh_token</code> ważny do 7 dni). Są to ciasteczka typu HttpOnly, niedostępne dla skryptów strony.
            Nie używamy plików cookies analitycznych, marketingowych ani narzędzi śledzących (np. Google Analytics, Facebook Pixel).
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">4. Odbiorcy danych (podmioty przetwarzające)</h2>
          <p>Korzystamy z usług, które przetwarzają dane w naszym imieniu:</p>
          <ul className="list-disc pl-6 space-y-1">
            <li>Vercel – hosting strony internetowej,</li>
            <li>Railway – hosting serwera aplikacji (region UE: Amsterdam, Holandia),</li>
            <li>MongoDB Atlas – baza danych (region UE: Frankfurt, Niemcy),</li>
            <li>Resend – wysyłka wiadomości e-mail, np. resetowania hasła (przetwarzanie może odbywać się w USA),</li>
            <li>OVHcloud – rejestracja domeny i przekierowanie poczty,</li>
            <li>Google – obsługa skrzynki, na którą trafia korespondencja wysyłana na adres kontaktowy.</li>
          </ul>
          <p>Dane nie są sprzedawane ani udostępniane w celach reklamowych.</p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">5. Dane osób trzecich wpisywane przez użytkowników</h2>
          <p>
            Użytkownik, który wpisuje w serwisie dane innych osób (np. najemców), samodzielnie odpowiada za to, że ma do tego podstawę
            prawną. W tym zakresie Administrator działa jako podmiot przetwarzający i przetwarza te dane wyłącznie w celu świadczenia
            usługi, zgodnie z zasadami opisanymi w Regulaminie.
          </p>
          <p>
            To samo dotyczy danych, które najemca wpisuje w portalu najemcy na zaproszenie wynajmującego. Administratorem tych danych jest
            wynajmujący. Najemca, który chce poznać, poprawić lub usunąć swoje zgłoszenia, może zwrócić się do wynajmującego albo napisać na
            kontakt@lokumpdf.pl, a przekażemy prośbę wynajmującemu.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">6. Przekazywanie danych poza Europejski Obszar Gospodarczy</h2>
          <p>
            Baza danych i serwer aplikacji działają w państwach Unii Europejskiej (Niemcy, Holandia). Dostawcy wymienieni
            w punkcie 4 to jednak w części firmy z siedzibą w USA, a dane przekazywane do usługi wysyłki e-mail (adres e-mail
            i treść wiadomości) mogą być przetwarzane w USA. Personel pozostałych dostawców może mieć również dostęp do danych
            spoza EOG. Odbywa się to z wykorzystaniem mechanizmów przewidzianych w RODO,
            takich jak standardowe klauzule umowne lub decyzja o odpowiednim stopniu ochrony, zgodnie z warunkami przetwarzania
            danych publikowanymi przez tych dostawców.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">7. Okres przechowywania i usunięcie konta</h2>
          <p>
            Dane konta i lokali przechowujemy do czasu usunięcia konta. Konto możesz usunąć samodzielnie w panelu
            (zakładka „Konto i dane”), co usuwa dane natychmiast, a także pobrać swoje dane w pliku JSON. Możesz też wysłać prośbę na adres
            kontakt@lokumpdf.pl. Dane usuwamy niezwłocznie, nie później niż w ciągu 30 dni od otrzymania prośby, z zastrzeżeniem
            danych, które musimy zachować w związku z obowiązkami prawnymi lub dochodzeniem roszczeń.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">8. Twoje prawa</h2>
          <p>
            Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia oraz sprzeciwu
            wobec przetwarzania opartego na prawnie uzasadnionym interesie. Aby skorzystać z praw, napisz na adres
            kontakt@lokumpdf.pl. Masz też prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).
          </p>
          <p>
            Podanie danych jest dobrowolne, ale niezbędne do założenia konta i korzystania z serwisu. Nie podejmujemy decyzji
            w sposób zautomatyzowany ani nie dokonujemy profilowania.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">9. Bezpieczeństwo</h2>
          <p>
            Stosujemy m.in. szyfrowane połączenie (HTTPS), przechowywanie haseł wyłącznie w postaci skrótu, jednorazowe tokeny resetu
            hasła zapisywane w postaci skrótu oraz ograniczenie liczby prób logowania. Żaden system nie jest jednak całkowicie
            wolny od ryzyka, dlatego prosimy o stosowanie unikalnego hasła.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-lg">10. Zmiany polityki</h2>
          <p>
            Politykę możemy aktualizować. Aktualna wersja jest zawsze dostępna na tej stronie, z datą ostatniej zmiany u góry.
          </p>
        </section>
      </main>
    </div>
  );
}