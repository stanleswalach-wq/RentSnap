"""Polish rental document generators (ported from the Flutter RentSnap Pro modules)."""
import base64
import io
from reportlab.lib.utils import ImageReader
from datetime import datetime
from pdf_utils import PDFDoc
from protokol_pdf import zbuduj_protokol


def _party(data, who):
    """Strona umowy: imię i nazwisko, adres, identyfikator (to, co wpisano)."""
    name = _v(data, f"{who}_name")
    addr = (data.get(f"{who}_address") or "").strip()
    ident = (data.get(f"{who}_id") or "").strip()
    out = name
    if addr:
        out += f", adres: {addr}"
    if ident:
        out += f" ({ident})"
    return out


def _v(data, key, default="-"):
    val = data.get(key)
    if val is None or str(val).strip() == "":
        return default
    return str(val).strip()


def _num(value):
    try:
        return float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return 0.0


def _draw_signatures(doc, data, left_label="Podpis Wynajmującego", right_label="Podpis Najemcy", single=False):
    """Uniwersalna funkcja rysująca profesjonalne linie i odręczne podpisy na samym dole strony."""
    canvas_obj = getattr(doc, "canvas", getattr(doc, "c", None))
    if not canvas_obj:
        return
    
    line_y = 70
    img_y = line_y + 8
    
    canvas_obj.saveState()
    canvas_obj.setStrokeColorRGB(0.2, 0.2, 0.2)
    canvas_obj.setLineWidth(0.5)
    
    if single:
        # Pojedynczy podpis (np. potwierdzenie kaucji - po prawej stronie)
        canvas_obj.line(315, line_y, 505, line_y)
        canvas_obj.drawString(315, line_y - 12, right_label)
        
        sig = data.get("signature") or data.get("tenant_signature")
        if sig and sig.startswith("data:image"):
            try:
                header, encoded = sig.split(",", 1)
                img_data = base64.b64decode(encoded)
                sig_image = ImageReader(io.BytesIO(img_data))
                canvas_obj.drawImage(sig_image, 335, img_y, width=130, height=45, mask='auto')
            except Exception as e:
                print("Błąd podpisu:", e)
    else:
        # Dwa podpisy (Wynajmujący / Najemca lub Przekazujący / Przejmujący)
        canvas_obj.line(50, line_y, 240, line_y)
        canvas_obj.drawString(50, line_y - 12, left_label)

        canvas_obj.line(315, line_y, 505, line_y)
        canvas_obj.drawString(315, line_y - 12, right_label)

        # Lewy podpis
        left_sig = data.get("landlord_signature")
        if left_sig and left_sig.startswith("data:image"):
            try:
                header, encoded = left_sig.split(",", 1)
                img_data = base64.b64decode(encoded)
                sig_image = ImageReader(io.BytesIO(img_data))
                canvas_obj.drawImage(sig_image, 70, img_y, width=130, height=45, mask='auto')
            except Exception as e:
                print("Błąd lewego podpisu:", e)

        # Prawy podpis
        right_sig = data.get("tenant_signature")
        if right_sig and right_sig.startswith("data:image"):
            try:
                header, encoded = right_sig.split(",", 1)
                img_data = base64.b64decode(encoded)
                sig_image = ImageReader(io.BytesIO(img_data))
                canvas_obj.drawImage(sig_image, 335, img_y, width=130, height=45, mask='auto')
            except Exception as e:
                print("Błąd prawego podpisu:", e)
                
    canvas_obj.restoreState()


def generate_lease_pdf(data: dict) -> bytes:
    occasional = bool(data.get("occasional"))
    title = "UMOWA NAJMU OKAZJONALNEGO LOKALU MIESZKALNEGO" if occasional else "UMOWA NAJMU LOKALU MIESZKALNEGO"
    doc = PDFDoc(title)
    doc.heading("UMOWA NAJMU OKAZJONALNEGO" if occasional else "UMOWA NAJMU")
    doc.paragraph(
        f"Zawarta w dniu {_v(data, 'date')} r. w miejscowości {_v(data, 'city')}, pomiędzy:"
    )
    doc.paragraph(f"1. Wynajmującym: {_party(data, 'landlord')}, zwanym dalej \u201eWynajmującym\u201d,")
    doc.paragraph("a")
    doc.paragraph(f"2. Najemcą: {_party(data, 'tenant')}, zwanym dalej \u201eNajemcą\u201d.")
    doc.spacer(2)

    counter = [0]

    def section(name):
        counter[0] += 1
        doc.ensure_space(60 * 2.835)  # tytuł paragrafu nie zostaje sam na dole strony
        doc.section(f"\u00a7 {counter[0]}. {name}")

    section("PRZEDMIOT NAJMU")
    doc.paragraph(
        f"1. Wynajmujący oświadcza, że jest właścicielem lokalu mieszkalnego położonego pod adresem: "
        f"{_v(data, 'address')}, o powierzchni {_v(data, 'area')} m\u00b2.\n"
        "2. Wynajmujący oddaje Najemcy w/w lokal do używania na cele mieszkalne."
    )
    kw = (data.get("kw") or "").strip()
    if kw:
        doc.paragraph(f"3. Dla lokalu prowadzona jest księga wieczysta o numerze: {kw}.")

    section("CZAS TRWANIA UMOWY")
    doc.paragraph(
        f"Umowa zostaje zawarta na czas określony: od dnia {_v(data, 'start_date')} do dnia {_v(data, 'end_date')}."
    )

    section("CZYNSZ")
    rent_lines = [
        f"1. Miesięczny czynsz najmu wynosi {_v(data, 'rent_amount')} PLN.",
        f"2. Czynsz płatny jest z góry do dnia {_v(data, 'payment_day')} każdego miesiąca "
        "na wskazany rachunek bankowy Wynajmującego"
        + (f": {_v(data, 'bank_account')}." if _is_set(data, "bank_account") else "."),
    ]
    doc.paragraph("\n".join(rent_lines))

    section("OPŁATY ZA MEDIA I EKSPLOATACJĘ")
    media_mode = _v(data, "media_mode", "direct")
    media_lines = []
    if media_mode == "advance":
        advance = _v(data, "media_advance", "-")
        media_lines.append(
            f"1. Najemca płaci Wynajmującemu wraz z czynszem zaliczkę na media w wysokości {advance} PLN miesięcznie. "
            "Zaliczki są rozliczane według faktycznego zużycia (wskazania liczników, rozliczenia dostawców lub zarządcy budynku); "
            "nadwyżkę lub niedobór Strony wyrównują w terminie 14 dni od rozliczenia."
        )
    elif media_mode == "included":
        media_lines.append(
            "1. Opłaty za media (energia elektryczna, woda, gaz, ogrzewanie) są wliczone w czynsz najmu. "
            "Najemca ponosi dodatkowo koszty internetu i telewizji, jeśli z nich korzysta."
        )
    else:
        media_lines.append(
            "1. Najemca ponosi koszty zużycia mediów (energia elektryczna, woda, gaz, ogrzewanie zgodnie z rozliczeniem "
            "zarządcy budynku, internet i telewizja) według wskazań liczników i płaci je bezpośrednio dostawcom "
            "lub zarządcy budynku."
        )
    if _v(data, "admin_mode", "landlord") == "tenant":
        media_lines.append(
            "2. Najemca pokrywa opłaty eksploatacyjne na rzecz zarządcy budynku (czynsz administracyjny), "
            "z wyłączeniem funduszu remontowego i innych opłat o charakterze inwestycyjnym, które pokrywa Wynajmujący."
        )
    else:
        media_lines.append(
            "2. Czynsz administracyjny (opłaty na rzecz wspólnoty lub spółdzielni, w tym fundusz remontowy) pokrywa Wynajmujący."
        )
    media_lines.append(
        "3. Stany liczników w dniu wydania i zwrotu lokalu zostaną spisane w protokole zdawczo-odbiorczym."
    )
    doc.paragraph("\n".join(media_lines))

    section("KAUCJA ZABEZPIECZAJĄCA")
    doc.paragraph(
        f"1. Tytułem zabezpieczenia ewentualnych roszczeń, Najemca wpłaca kaucję w wysokości "
        f"{_v(data, 'deposit_amount')} PLN.\n"
        "2. Kaucja podlega zwrotowi w ciągu miesiąca od dnia opróżnienia lokalu, po potrąceniu należności Wynajmującego "
        "z tytułu najmu lokalu, w kwocie zwaloryzowanej zgodnie z przepisami Ustawy o ochronie praw lokatorów."
    )

    if occasional:
        section("NAJEM OKAZJONALNY I OŚWIADCZENIE O EGZEKUCJI")
        doc.paragraph(
            "1. Niniejsza umowa jest umową najmu okazjonalnego lokalu w rozumieniu Ustawy o ochronie praw lokatorów.\n"
            "2. Do niniejszej umowy załączono jako jej integralne części: (a) oświadczenie Najemcy w formie aktu notarialnego, "
            "w którym poddał się egzekucji i zobowiązał się do opróżnienia i wydania lokalu w terminie wskazanym w żądaniu "
            "Wynajmującego; (b) wskazanie lokalu zastępczego; (c) oświadczenie właściciela (lub osoby z tytułem prawnym do) lokalu "
            "zastępczego o wyrażeniu zgody na zamieszkanie Najemcy i osób z nim zamieszkujących, z podpisem poświadczonym notarialnie.\n"
            f"3. Jako lokal zastępczy na wypadek egzekucji Najemca wskazał adres: {_v(data, 'alt_address')}, "
            f"którego właścicielem (lub osobą z tytułem prawnym) jest {_v(data, 'alt_owner')}.\n"
            "4. Wynajmujący zgłosi zawarcie umowy właściwemu naczelnikowi urzędu skarbowego w terminie 14 dni "
            "od dnia rozpoczęcia najmu."
        )

    section("WYPOWIEDZENIE UMOWY I ZWROT LOKALU")
    notice = _v(data, "notice_months", "1")
    term_lines = []
    if notice in ("none", "brak"):
        term_lines.append(
            "1. Strony wyłączają możliwość wypowiedzenia umowy przez Najemcę przed upływem okresu, na który została zawarta, "
            "z wyjątkiem przypadków przewidzianych w przepisach prawa."
        )
    else:
        term_lines.append(
            f"1. Najemca może wypowiedzieć umowę przed upływem okresu, na który została zawarta, z zachowaniem "
            f"{notice}-miesięcznego okresu wypowiedzenia, ze skutkiem na koniec miesiąca kalendarzowego."
        )
    term_lines.append(
        "2. Wynajmujący może wypowiedzieć umowę przed upływem okresu, na który została zawarta, z zachowaniem "
        "miesięcznego terminu wypowiedzenia, na koniec miesiąca kalendarzowego, w formie pisemnej z podaniem przyczyny, "
        "wyłącznie w następujących przypadkach:\n"
        "a) Najemca zwleka z zapłatą czynszu lub innych opłat za używanie lokalu co najmniej za trzy pełne okresy "
        "płatności, mimo uprzedzenia go na piśmie o zamiarze wypowiedzenia umowy i wyznaczenia dodatkowego, miesięcznego "
        "terminu do zapłaty zaległych i bieżących należności;\n"
        "b) Najemca używa lokalu sprzecznie z umową lub zaniedbuje obowiązki, powodując zniszczenie urządzeń "
        "przeznaczonych do wspólnego korzystania przez mieszkańców albo wykracza w sposób rażący lub uporczywy przeciw "
        "porządkowi domowemu, czyniąc uciążliwym korzystanie z innych lokali;\n"
        "c) Najemca wynajmuje, podnajmuje albo oddaje do bezpłatnego używania lokal lub jego część bez wymaganej "
        "pisemnej zgody Wynajmującego."
    )
    term_lines.append("3. Wypowiedzenie wymaga formy pisemnej.")
    term_lines.append(
        "4. W dniu rozwiązania lub wygaśnięcia umowy Najemca zwróci lokal wraz z kompletem kluczy w stanie niepogorszonym "
        "ponad zużycie wynikające z prawidłowego używania, co zostanie potwierdzone protokołem zdawczo-odbiorczym."
    )
    doc.paragraph("\n".join(term_lines))

    section("ZASADY UŻYTKOWANIA LOKALU I OGRANICZENIA")
    i = 1
    clauses = data.get("clauses", {}) or {}

    if clauses.get("no_smoking", True):
        doc.paragraph(
            f"{i}. W lokalu obowiązuje bezwzględny zakaz palenia wyrobów tytoniowych, e-papierosów oraz podgrzewaczy "
            f"tytoniu. Za naruszenie zakazu Najemca zapłaci karę umowną w wysokości {_v(data, 'smoking_penalty', '1000')} PLN. "
            "Zapłata kary nie wyłącza prawa Wynajmującego do dochodzenia odszkodowania uzupełniającego do wysokości "
            "rzeczywiście poniesionej szkody (np. koszty ozonowania lub malowania lokalu), z zaliczeniem zapłaconej kary."
        )
        i += 1
    if clauses.get("no_sublet", True):
        doc.paragraph(f"{i}. Najemca nie ma prawa podnajmować lokalu ani oddawać go w bezpłatne używanie osobom trzecim bez uprzedniej, pisemnej zgody Wynajmującego.")
        i += 1
    if clauses.get("no_business", True):
        doc.paragraph(f"{i}. Lokal przeznaczony jest wyłącznie na cele mieszkalne. Prowadzenie w nim jakiejkolwiek działalności gospodarczej bez zgody Wynajmującego jest zabronione.")
        i += 1
    if clauses.get("no_pets", False):
        doc.paragraph(f"{i}. Przetrzymywanie zwierząt w lokalu wymaga pisemnej zgody Wynajmującego.")
        i += 1
    if clauses.get("quiet_hours", True):
        doc.paragraph(f"{i}. Najemca zobowiązuje się do przestrzegania regulaminu budynku oraz zasad współżycia społecznego, w tym ciszy nocnej w godzinach 22:00\u20136:00.")
        i += 1
    if clauses.get("report_defects", True):
        doc.paragraph(f"{i}. Najemca zobowiązany jest do niezwłocznego zgłaszania Wynajmującemu wszelkich usterek i awarii w lokalu, pod rygorem odpowiedzialności za wynikłe z opóźnienia szkody.")
        i += 1
    if clauses.get("inspection_access", True):
        doc.paragraph(f"{i}. Wynajmujący zastrzega sobie prawo do wglądu w stan lokalu oraz dokonania niezbędnych przeglądów technicznych, po wcześniejszym uzgodnieniu terminu z Najemcą.")
        i += 1

    if clauses.get("max_persons", False):
        n = _v(data, "persons_count", "")
        if n and n != "-":
            head = f"Limit liczby osób zamieszkujących w lokalu wynosi: {n}."
        else:
            head = "W lokalu mogą zamieszkiwać wyłącznie Najemca i osoby wskazane przez niego w umowie."
        doc.paragraph(f"{i}. {head} Zamieszkanie dodatkowych osób wymaga pisemnej zgody Wynajmującego.")
        i += 1
    if clauses.get("minor_repairs", True):
        doc.paragraph(
            f"{i}. Najemca ponosi koszty drobnych napraw i bieżącej konserwacji lokalu i wyposażenia wynikających z jego "
            "używania (np. wymiana żarówek, uszczelek, baterii, bieżąca konserwacja sprzętów). Naprawy wynikające ze zużycia, "
            "awarii lub wad instalacji, a także remonty, pokrywa Wynajmujący, o ile awaria nie powstała z winy Najemcy."
        )
        i += 1
    if clauses.get("tenant_insurance", False):
        doc.paragraph(
            f"{i}. Najemca zobowiązuje się zawrzeć i utrzymywać przez cały okres najmu ubezpieczenie odpowiedzialności "
            "cywilnej w życiu prywatnym oraz na żądanie Wynajmującego przedstawić aktualną polisę."
        )
        i += 1

    if clauses.get("late_interest", True):
        doc.paragraph(
            f"{i}. W razie opóźnienia w zapłacie czynszu lub innych należności wynikających z umowy Najemca zapłaci Wynajmującemu "
            "odsetki ustawowe za opóźnienie, liczone od dnia następującego po upływie terminu płatności do dnia zapłaty."
        )
        i += 1
    if clauses.get("holdover_compensation", True):
        doc.paragraph(
            f"{i}. Jeżeli po rozwiązaniu lub wygaśnięciu umowy Najemca nie opróżni i nie wyda lokalu w terminie, zapłaci Wynajmującemu "
            "za czas zajmowania lokalu bez tytułu prawnego miesięczne odszkodowanie w wysokości dotychczasowego czynszu oraz opłat "
            "za używanie lokalu (za niepełny miesiąc proporcjonalnie do liczby dni). Nie wyłącza to prawa Wynajmującego do dochodzenia "
            "odszkodowania uzupełniającego, jeżeli poniesiona szkoda jest wyższa."
        )
        i += 1

    # Automatyczne dodawanie własnych klauzul i pomijanie usuniętych
    custom_texts = data.get("custom_texts", {}) or {}
    for clause_key, is_active in clauses.items():
        if clause_key.startswith("custom_") and is_active:
            clause_content = custom_texts.get(clause_key)
            if clause_content:
                doc.paragraph(f"{i}. {clause_content}")
                i += 1

    furniture = (data.get("furniture") or "").strip()
    appliances = (data.get("appliances") or "").strip()
    if furniture or appliances:
        section("WYPOSAŻENIE LOKALU")
        lines = ["Lokal zostaje oddany Najemcy z następującym wyposażeniem:"]
        if furniture:
            lines.append(f"- meble i wyposażenie: {furniture}")
        if appliances:
            lines.append(f"- sprzęt AGD/RTV: {appliances}")
        lines.append(
            "Szczegółowy stan wyposażenia oraz stany liczników zostaną opisane w protokole zdawczo-odbiorczym, "
            "który stanowi integralną część umowy."
        )
        doc.paragraph("\n".join(lines))

    section("POSTANOWIENIA KOŃCOWE")
    doc.paragraph(
        "1. W sprawach nieuregulowanych niniejszą umową mają zastosowanie przepisy Kodeksu Cywilnego oraz "
        "Ustawy o ochronie praw lokatorów.\n"
        "2. Wszelkie zmiany umowy wymagają formy pisemnej pod rygorem nieważności.\n"
        "3. Umowę sporządzono w dwóch jednobrzmiących egzemplarzach, po jednym dla każdej ze stron."
    )
    doc.spacer(4)

    _draw_signatures(doc, data, "Podpis Wynajmującego", "Podpis Najemcy")
    return doc.save()


def generate_deposit_pdf(data: dict) -> bytes:
    doc = PDFDoc("POTWIERDZENIE WPŁATY KAUCJI")
    doc.heading("POTWIERDZENIE WPŁATY KAUCJI")
    doc.paragraph(f"Miejscowość: {_v(data, 'city')}  |  Data: {_v(data, 'date')}")
    doc.spacer(3)
    doc.paragraph(
        f"Wynajmujący: {_v(data, 'landlord_name')} potwierdza otrzymanie kaucji zabezpieczającej od Najemcy: "
        f"{_v(data, 'tenant_name')}."
    )
    doc.paragraph(f"Kwota kaucji: {_v(data, 'amount')} PLN", bold=True)
    doc.paragraph(f"Sposób zapłaty: {_v(data, 'method', 'Przelew bankowy')}")
    doc.paragraph(f"Dotyczy lokalu pod adresem: {_v(data, 'address')}")
    doc.spacer(10)
    
    _draw_signatures(doc, data, right_label="Podpis przyjmującego kaucję", single=True)
    return doc.save()


def generate_protocol_pdf(data: dict) -> bytes:
    return zbuduj_protokol(data)


def generate_utilities_pdf(data: dict) -> bytes:
    doc = PDFDoc("ROZLICZENIE MEDIÓW")
    doc.heading("ROZLICZENIE MEDIÓW")
    doc.paragraph(f"Miejscowość: {_v(data, 'city')}  |  Data: {_v(data, 'date')}")
    doc.paragraph(f"Lokal: {_v(data, 'address')}  |  Najemca: {_v(data, 'tenant_name')}")
    doc.spacer(2)

    doc.section("1. STAN LICZNIKÓW I ZUŻYCIE MEDIÓW")
    
    total = 0.0
    rows = [
        ("Energia elektryczna", "elec_start", "elec_end", "elec_rate", "kWh"),
        ("Woda", "water_start", "water_end", "water_rate", "m\u00b3"),
        ("Gaz", "gas_start", "gas_end", "gas_rate", "m\u00b3"),
    ]
    
    for label, k_start, k_end, k_rate, unit in rows:
        start, end, rate = _num(data.get(k_start)), _num(data.get(k_end)), _num(data.get(k_rate))
        usage = max(0.0, end - start)
        cost = usage * rate
        total += cost
        
        _c = lambda x: str(x).replace(".", ",")
        doc.paragraph(
            f"• {label}: Stan początkowy: {_c(format(start, 'g'))} {unit} | Stan końcowy: {_c(format(end, 'g'))} {unit} | "
            f"Zużycie: {_c(format(usage, 'g'))} {unit} | Cena: {_c(format(rate, 'g'))} PLN/{unit} | Koszt: <b>{_c(f'{cost:.2f}')} PLN</b>"
        )

    doc.spacer(3)
    doc.section("2. PODSUMOWANIE ROZLICZENIA")
    doc.paragraph(f"Oświadczenie: Strony potwierdzają prawidłowość powyższych odczytów liczników oraz kosztów zużycia mediów. Rozliczenie sporządzono cyfrowo w aplikacji LOKUM.PDF.")
    doc.spacer(2)
    doc.paragraph(f"SUMA DO ZAPŁATY: {f'{total:.2f}'.replace('.', ',')} PLN", size=11, bold=True)

    _draw_signatures(doc, data, "Podpis wynajmującego", "Podpis najemcy")
    return doc.save()

# ---------------------------------------------------------------------------
# Gotowe pisma: aneks, wezwanie do zapłaty (z opcjonalnym uprzedzeniem o wypowiedzeniu), wypowiedzenie
# ---------------------------------------------------------------------------

_ACT = "ustawy z dnia 21 czerwca 2001 r. o ochronie praw lokatorów, mieszkaniowym zasobie gminy i o zmianie Kodeksu cywilnego"

_TERMINATION_REASONS = {
    "arrears": "zwłoka w zapłacie czynszu lub innych opłat za używanie lokalu co najmniej za trzy pełne okresy płatności",
    "misuse": "używanie lokalu sprzecznie z umową lub zaniedbywanie obowiązków, powodujące zniszczenie urządzeń przeznaczonych "
              "do wspólnego korzystania przez mieszkańców albo rażące lub uporczywe naruszanie porządku domowego, "
              "czyniące uciążliwym korzystanie z innych lokali",
    "sublease": "wynajęcie, podnajęcie albo oddanie do bezpłatnego używania lokalu lub jego części bez wymaganej pisemnej zgody właściciela",
}


def _is_set(data, key):
    val = data.get(key)
    return val is not None and str(val).strip() != ""


def _letter_header(doc, data, sender_label, sender_name, sender_addr, recipient_label, recipient_name, recipient_addr):
    doc.paragraph(f"{_v(data, 'city')}, dnia {_v(data, 'date')}", size=10)
    doc.spacer(2)
    doc.paragraph(f"{sender_label}:", bold=True)
    doc.paragraph(sender_name if sender_name.strip() else "-")
    if sender_addr.strip():
        doc.paragraph(sender_addr)
    doc.spacer(2)
    doc.paragraph(f"{recipient_label}:", bold=True)
    doc.paragraph(recipient_name if recipient_name.strip() else "-")
    if recipient_addr.strip():
        doc.paragraph(recipient_addr)
    doc.spacer(4)


def generate_annex_pdf(data: dict) -> bytes:
    doc = PDFDoc("ANEKS DO UMOWY NAJMU")
    no = _v(data, "annex_no", "1")
    doc.heading(f"ANEKS NR {no} DO UMOWY NAJMU LOKALU")
    doc.paragraph(f"zawarty w dniu {_v(data, 'date')} w miejscowości {_v(data, 'city')} pomiędzy:")
    doc.paragraph(f"Wynajmującym: {_v(data, 'landlord_name')}", bold=True)
    doc.paragraph(f"a Najemcą: {_v(data, 'tenant_name')}", bold=True)
    doc.paragraph("zwanymi dalej łącznie Stronami.")
    doc.spacer(3)
    doc.paragraph(
        f"Strony zgodnie postanawiają zmienić umowę najmu lokalu położonego pod adresem {_v(data, 'address')}, "
        f"zawartą w dniu {_v(data, 'lease_date')} (dalej: Umowa), w następujący sposób:"
    )

    doc.section("§ 1. ZMIANY UMOWY")
    items = []
    if _is_set(data, "new_rent"):
        start = f"od dnia {_v(data, 'rent_from')}" if _is_set(data, "rent_from") else "od dnia podpisania niniejszego aneksu"
        items.append(f"Wysokość czynszu najmu wynosi {_v(data, 'new_rent')} PLN miesięcznie, {start}.")
    if _is_set(data, "new_end_date"):
        items.append(f"Okres obowiązywania Umowy zostaje przedłużony do dnia {_v(data, 'new_end_date')}.")
    if _is_set(data, "other_changes"):
        for line in str(data["other_changes"]).strip().splitlines():
            if line.strip():
                items.append(line.strip())
    if not items:
        items.append("(brak zmian)")
    for i, text in enumerate(items, 1):
        doc.paragraph(f"{i}. {text}")

    doc.section("§ 2. POSTANOWIENIA KOŃCOWE")
    doc.paragraph("1. Pozostałe postanowienia Umowy pozostają bez zmian.")
    doc.paragraph("2. Aneks wchodzi w życie z dniem podpisania przez obie Strony.")
    doc.paragraph("3. Aneks sporządzono w dwóch jednobrzmiących egzemplarzach, po jednym dla każdej ze Stron.")
    doc.spacer(4)
    doc.signature_block("Wynajmujący", "Najemca", data.get("landlord_signature"), data.get("tenant_signature"))
    return doc.save()


def generate_payment_demand_pdf(data: dict) -> bytes:
    warn = bool(data.get("warn_termination"))
    title = "WEZWANIE DO ZAPŁATY"
    doc = PDFDoc(title)
    _letter_header(
        doc, data,
        "Wynajmujący (nadawca)", _v(data, "landlord_name", ""), _v(data, "landlord_address", ""),
        "Najemca (adresat)", _v(data, "tenant_name", ""), _v(data, "tenant_address", "") or _v(data, "address", ""),
    )
    doc.heading(title)
    if warn:
        doc.paragraph("wraz z uprzedzeniem o zamiarze wypowiedzenia umowy najmu", bold=True)
        doc.spacer(2)

    doc.paragraph(
        f"Na podstawie umowy najmu lokalu położonego pod adresem {_v(data, 'address')}, zawartej w dniu "
        f"{_v(data, 'lease_date')}, wzywam do zapłaty kwoty <b>{_v(data, 'amount')} PLN</b> tytułem: {_v(data, 'title')}."
    )
    if data.get("interest", True):
        doc.paragraph(
            "Do wskazanej kwoty należy doliczyć odsetki ustawowe za opóźnienie, liczone od dnia wymagalności "
            "poszczególnych należności do dnia zapłaty."
        )
    if warn:
        doc.paragraph(
            "Zaległość obejmuje co najmniej trzy pełne okresy płatności. Jednocześnie, na podstawie art. 11 ust. 2 pkt 2 "
            f"{_ACT}, uprzedzam o zamiarze wypowiedzenia umowy najmu i wyznaczam dodatkowy, miesięczny termin "
            "do zapłaty zaległych i bieżących należności, liczony od dnia otrzymania niniejszego pisma."
        )
    else:
        days = _v(data, "due_days", "7")
        doc.paragraph(f"Zapłaty należy dokonać w terminie {days} dni od dnia otrzymania niniejszego wezwania.")
    if _is_set(data, "bank_account"):
        doc.paragraph(f"Wpłaty proszę dokonać przelewem na rachunek bankowy: <b>{_v(data, 'bank_account')}</b>.")
    if warn:
        doc.paragraph(
            "W razie bezskutecznego upływu wyznaczonego terminu umowa najmu zostanie wypowiedziana z zachowaniem "
            "terminu jednego miesiąca, na koniec miesiąca kalendarzowego. Dochodzenie zaległości na drodze sądowej "
            "pozostaje bez uszczerbku dla wypowiedzenia."
        )
    else:
        doc.paragraph(
            "W przypadku braku zapłaty w wyznaczonym terminie sprawa zostanie skierowana na drogę postępowania "
            "sądowego, co spowoduje dodatkowe koszty po stronie Najemcy."
        )
    doc.spacer(4)
    doc.signature_block("Podpis Wynajmującego", "Potwierdzenie odbioru (data i podpis)", data.get("landlord_signature"))
    return doc.save()


def generate_termination_pdf(data: dict) -> bytes:
    by_landlord = data.get("from_party", "landlord") != "tenant"
    title = "WYPOWIEDZENIE UMOWY NAJMU LOKALU"
    doc = PDFDoc(title)
    addr = _v(data, "address")
    if by_landlord:
        _letter_header(
            doc, data,
            "Wynajmujący (nadawca)", _v(data, "landlord_name", ""), _v(data, "landlord_address", ""),
            "Najemca (adresat)", _v(data, "tenant_name", ""), _v(data, "tenant_address", "") or _v(data, "address", ""),
        )
    else:
        _letter_header(
            doc, data,
            "Najemca (nadawca)", _v(data, "tenant_name", ""), _v(data, "tenant_address", "") or _v(data, "address", ""),
            "Wynajmujący (adresat)", _v(data, "landlord_name", ""), _v(data, "landlord_address", ""),
        )
    doc.heading(title)
    end = _v(data, "end_date")

    if by_landlord:
        reason_key = _v(data, "reason", "arrears")
        reason = _TERMINATION_REASONS.get(reason_key) or _v(data, "reason_text", "-")
        doc.paragraph(
            f"Na podstawie art. 11 {_ACT}, wypowiadam umowę najmu lokalu położonego pod adresem {addr}, "
            f"zawartą w dniu {_v(data, 'lease_date')}."
        )
        doc.paragraph(f"<b>Przyczyna wypowiedzenia:</b> {reason}.")
        if reason_key == "arrears" and _is_set(data, "warning_date"):
            doc.paragraph(
                f"Najemca został uprzedzony na piśmie z dnia {_v(data, 'warning_date')} o zamiarze wypowiedzenia umowy "
                "i otrzymał dodatkowy, miesięczny termin do zapłaty zaległych i bieżących należności "
                "(art. 11 ust. 2 pkt 2 ustawy). Zaległości nie zostały uregulowane."
            )
        if reason_key == "arrears" and _is_set(data, "arrears_info"):
            doc.paragraph(f"Zaległość: {_v(data, 'arrears_info')}.")
        doc.paragraph(f"Umowa najmu ulega rozwiązaniu z dniem <b>{end}</b>.")
        doc.paragraph(
            "Wzywam do opróżnienia i wydania lokalu najpóźniej w dniu rozwiązania umowy oraz do uzgodnienia terminu "
            "spisania protokołu zdawczo-odbiorczego. Kaucja zostanie rozliczona po odbiorze lokalu, zgodnie z umową."
        )
    else:
        doc.paragraph(f"Niniejszym wypowiadam umowę najmu lokalu położonego pod adresem {addr}, zawartą w dniu {_v(data, 'lease_date')}.")
        doc.paragraph(
            f"Umowa ulega rozwiązaniu z dniem <b>{end}</b>, z zachowaniem okresu wypowiedzenia przewidzianego "
            "w umowie lub w przepisach prawa."
        )
        doc.paragraph(
            "Zobowiązuję się opróżnić lokal i wydać klucze najpóźniej w dniu rozwiązania umowy. Proszę o uzgodnienie "
            "terminu spisania protokołu zdawczo-odbiorczego oraz o rozliczenie kaucji i opłat za media."
        )
    if _is_set(data, "extra"):
        doc.paragraph(str(data["extra"]).strip())
    doc.spacer(4)
    sender_sig = data.get("landlord_signature") if by_landlord else data.get("tenant_signature")
    doc.signature_block("Podpis", "Potwierdzenie odbioru (data i podpis)", sender_sig)
    return doc.save()


def generate_rent_increase_pdf(data: dict) -> bytes:
    title = "WYPOWIEDZENIE WYSOKOŚCI CZYNSZU"
    doc = PDFDoc(title)
    _letter_header(
        doc, data,
        "Wynajmujący (nadawca)", _v(data, "landlord_name", ""), _v(data, "landlord_address", ""),
        "Najemca (adresat)", _v(data, "tenant_name", ""), _v(data, "tenant_address", "") or _v(data, "address", ""),
    )
    doc.heading(title)
    doc.paragraph("(podwyżka czynszu)", bold=True)
    doc.spacer(2)
    old = f" (obecnie {_v(data, 'old_rent')} PLN miesięcznie)" if _is_set(data, "old_rent") else ""
    doc.paragraph(
        f"Na podstawie art. 8a {_ACT}, wypowiadam dotychczasową wysokość czynszu najmu lokalu położonego pod adresem "
        f"{_v(data, 'address')}, wynikającą z umowy najmu z dnia {_v(data, 'lease_date')}{old}."
    )
    doc.paragraph(
        f"Nowa wysokość czynszu wynosi <b>{_v(data, 'new_rent')} PLN miesięcznie</b> i obowiązuje od dnia "
        f"<b>{_v(data, 'rent_from')}</b>."
    )
    doc.paragraph(
        "Wypowiedzenie następuje z zachowaniem trzymiesięcznego terminu (lub dłuższego, jeśli przewiduje go umowa), "
        "na koniec miesiąca kalendarzowego."
    )
    if _is_set(data, "raise_reason"):
        doc.paragraph(f"<b>Przyczyna i kalkulacja podwyżki:</b> {_v(data, 'raise_reason')}")
    doc.paragraph(
        "Pouczenie: zgodnie z art. 8a ust. 5 ustawy, w ciągu 2 miesięcy od dnia otrzymania niniejszego wypowiedzenia "
        "Najemca może odmówić na piśmie przyjęcia podwyżki ze skutkiem rozwiązania najmu z upływem okresu wypowiedzenia "
        "albo wnieść do sądu pozew o ustalenie, że podwyżka jest nieuzasadniona lub została dokonana w wysokości wyższej "
        "niż uzasadniona.",
        size=9,
    )
    doc.spacer(4)
    doc.signature_block("Podpis Wynajmującego", "Potwierdzenie odbioru (data i podpis)", data.get("landlord_signature"))
    return doc.save()


_PROPERTY_LABELS = [
    ("address", "Adres"), ("city", "Miejscowość"), ("area", "Metraż (m²)"), ("rooms", "Liczba pokoi"),
    ("kw", "Księga wieczysta"), ("tenant", "Najemca"), ("rent", "Czynsz (PLN)"), ("deposit", "Kaucja (PLN)"),
    ("elec_num", "Licznik energii"), ("water_cold_num", "Licznik wody zimnej"), ("water_hot_num", "Licznik wody ciepłej"),
    ("gas_num", "Licznik gazu"), ("furniture", "Meble i wyposażenie"), ("appliances", "Sprzęt AGD/RTV"),
    ("keys_count", "Komplety kluczy"), ("remotes_count", "Piloty"), ("walls", "Ściany i sufity"), ("floors", "Podłogi"),
    ("doors_windows", "Okna i drzwi"), ("installations", "Instalacje"),
]


def _pl_datetime(value):
    try:
        return datetime.fromisoformat(str(value)).astimezone().strftime("%d.%m.%Y %H:%M")
    except (TypeError, ValueError):
        return str(value) if value else "-"


def generate_account_export_pdf(data: dict) -> bytes:
    doc = PDFDoc("MOJE DANE")
    doc.heading("MOJE DANE W SERWISIE LOKUM.PDF")
    doc.paragraph(f"Data pobrania: {_pl_datetime(data.get('exported_at'))}", size=9)
    doc.spacer(2)

    acc = data.get("account") or {}
    doc.section("1. DANE KONTA")
    doc.paragraph(f"Imię i nazwisko: {_v(acc, 'name')}")
    doc.paragraph(f"Adres e-mail: {_v(acc, 'email')}")
    doc.paragraph(f"Konto założone: {_pl_datetime(acc.get('created_at'))}")
    doc.paragraph(f"Plan: {_v(acc, 'plan')}")

    prof = data.get("profile") or {}
    doc.section("2. PROFIL WYNAJMUJĄCEGO")
    doc.paragraph(f"Imię i nazwisko / firma: {_v(prof, 'name')}")
    doc.paragraph(f"Identyfikator: {_v(prof, 'id_number')}")
    doc.paragraph(f"Miejscowość: {_v(prof, 'city')}")
    doc.paragraph(f"Adres korespondencyjny: {_v(prof, 'address')}")
    doc.paragraph(f"Numer rachunku do wpłat: {_v(prof, 'bank_account')}")

    props = data.get("properties") or []
    doc.section(f"3. ZAPISANE LOKALE ({len(props)})")
    if not props:
        doc.paragraph("Brak zapisanych lokali.")
    for n, p in enumerate(props, 1):
        doc.paragraph(f"Lokal {n}", bold=True)
        for key, label in _PROPERTY_LABELS:
            val = str(p.get(key) or "").strip()
            if val and not (key == "tenant" and val == "Brak najemcy") and not (key == "rent" and val == "0"):
                doc.paragraph(f"{label}: {val}", size=9, indent=4)
        doc.spacer(2)

    readings = data.get("meter_readings") or []
    addr = {p.get("id"): p.get("address") or "-" for p in props}
    doc.section(f"4. STANY LICZNIKÓW ({len(readings)})")
    if not readings:
        doc.paragraph("Brak zapisanych odczytów.")
    for r in readings:
        vals = [f"{lbl}: {r[k]:g}" for k, lbl in (("elec", "prąd"), ("water_cold", "woda zimna"), ("water_hot", "woda ciepła"), ("gas", "gaz")) if r.get(k) is not None]
        date = "-"
        try:
            date = datetime.fromisoformat(str(r.get("date"))).strftime("%d.%m.%Y")
        except ValueError:
            pass
        doc.paragraph(f"{date}, {addr.get(r.get('property_id'), '(usunięty lokal)')}: {', '.join(vals)}", size=9, indent=4)

    doc.spacer(2)
    doc.paragraph(
        "Wygenerowane dokumenty (umowy, protokoły, pisma) nie są przechowywane w serwisie. Pobierasz je na bieżąco "
        "przy tworzeniu. Ten dokument zawiera dane, które zapisałeś w profilu, w kartach lokali i w stanach liczników.",
        size=8,
    )
    return doc.save()


# ---------------------------------------------------------------------------
# Rozliczenie kaucji (art. 6 ustawy o ochronie praw lokatorów): waloryzacja + potrącenia + termin zwrotu
# ---------------------------------------------------------------------------
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import calendar


def _dec(value) -> Decimal:
    try:
        d = Decimal(str(value).replace(" ", "").replace(" ", "").replace(",", "."))
        return d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if d.is_finite() and d >= 0 else Decimal(0)
    except (InvalidOperation, ValueError, TypeError):
        return Decimal(0)


def _money(d: Decimal) -> str:
    q = d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    sign = "-" if q < 0 else ""
    whole, frac = f"{abs(q):.2f}".split(".")
    whole = f"{int(whole):,}".replace(",", " ")
    return f"{sign}{whole},{frac} PLN"


def _add_month(date_str: str) -> str:
    """DD.MM.RRRR + 1 miesiąc (dzień przycięty do długości miesiąca). Pusty wynik, gdy data niepoprawna."""
    try:
        day, month, year = (int(x) for x in str(date_str).strip().split("."))
        month += 1
        if month > 12:
            month, year = 1, year + 1
        day = min(day, calendar.monthrange(year, month)[1])
        return f"{day:02d}.{month:02d}.{year}"
    except (ValueError, TypeError):
        return ""


def compute_deposit_settlement(data: dict) -> dict:
    paid = _dec(data.get("deposit_paid"))
    rent_start = _dec(data.get("rent_start"))
    rent_now = _dec(data.get("rent_now"))
    valorize = data.get("valorize", True)
    base = paid
    multiple = None
    if valorize and rent_start > 0 and rent_now > 0:
        multiple = paid / rent_start
        base = max(paid, (rent_now * multiple))
    base = base.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    deductions = []
    for item in (data.get("deductions") or [])[:30]:
        if not isinstance(item, dict):
            continue
        amount = _dec(item.get("amount")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        label = str(item.get("label") or "").strip()[:300]
        if amount > 0 or label:
            deductions.append({"label": label or "Potrącenie", "amount": amount})
    total = sum((d["amount"] for d in deductions), Decimal(0))
    result = base - total
    return {
        "paid": paid.quantize(Decimal("0.01")),
        "multiple": multiple,
        "base": base,
        "deductions": deductions,
        "total": total,
        "result": result,
        "refund": result if result > 0 else Decimal(0),
        "shortfall": -result if result < 0 else Decimal(0),
        "deadline": _add_month(data.get("vacated_date", "")),
    }


def generate_deposit_settlement_pdf(data: dict) -> bytes:
    calc = compute_deposit_settlement(data)
    title = "ROZLICZENIE KAUCJI ZABEZPIECZAJĄCEJ"
    doc = PDFDoc(title)
    doc.heading(title)
    doc.paragraph(f"{_v(data, 'city')}, dnia {_v(data, 'date')}")
    doc.spacer(2)

    doc.section("1. STRONY I LOKAL")
    doc.paragraph(f"Wynajmujący: {_v(data, 'landlord_name')}")
    doc.paragraph(f"Najemca: {_v(data, 'tenant_name')}")
    doc.paragraph(f"Lokal: {_v(data, 'address')}")
    doc.paragraph(f"Umowa najmu z dnia: {_v(data, 'lease_date')}")
    doc.paragraph(f"Data opróżnienia i wydania lokalu: {_v(data, 'vacated_date')}")
    if _is_set(data, "protocol_date"):
        doc.paragraph(f"Protokół zdawczo-odbiorczy z dnia: {_v(data, 'protocol_date')}")

    doc.section("2. KAUCJA")
    doc.paragraph(f"Kaucja wpłacona przez Najemcę: {_money(calc['paid'])}")
    if calc["multiple"] is not None:
        doc.paragraph(
            f"Waloryzacja (art. 6 ust. 3 ustawy o ochronie praw lokatorów): czynsz przy zawarciu umowy "
            f"{_money(_dec(data.get('rent_start')))}, czynsz w dniu zwrotu {_money(_dec(data.get('rent_now')))}, "
            f"krotność czynszu przyjęta przy pobieraniu kaucji: {str(calc['multiple'].quantize(Decimal('0.01'))).replace('.', ',')}."
        )
        doc.paragraph(f"Kaucja po waloryzacji (nie mniej niż wpłacona): <b>{_money(calc['base'])}</b>")
    else:
        doc.paragraph(f"Kaucja do rozliczenia: <b>{_money(calc['base'])}</b> (bez waloryzacji)")

    doc.section("3. POTRĄCENIA Z KAUCJI")
    if not calc["deductions"]:
        doc.paragraph("Brak potrąceń.")
    for n, d in enumerate(calc["deductions"], 1):
        doc.paragraph(f"{n}. {d['label']} - {_money(d['amount'])}", indent=2)
    doc.paragraph(f"Suma potrąceń: <b>{_money(calc['total'])}</b>")

    doc.section("4. WYNIK ROZLICZENIA")
    if calc["shortfall"] > 0:
        doc.paragraph(
            f"Potrącenia przekraczają wysokość kaucji. Najemca jest zobowiązany do dopłaty: <b>{_money(calc['shortfall'])}</b>."
        )
    else:
        doc.paragraph(f"Kwota kaucji do zwrotu Najemcy: <b>{_money(calc['refund'])}</b>")
        if calc["deadline"]:
            doc.paragraph(f"Termin zwrotu (miesiąc od opróżnienia lokalu): do dnia {calc['deadline']}.")
        else:
            doc.paragraph("Termin zwrotu: w ciągu miesiąca od dnia opróżnienia lokalu.")
        if _is_set(data, "refund_account"):
            doc.paragraph(f"Zwrot nastąpi na rachunek: {_v(data, 'refund_account')}")
    if _is_set(data, "notes"):
        doc.paragraph(f"Uwagi: {_v(data, 'notes')}")
    doc.paragraph(
        "Podstawą potrąceń są protokół zdawczo-odbiorczy oraz dokumenty potwierdzające poniesione koszty "
        "(faktury, rachunki, rozliczenia mediów), które Wynajmujący udostępnia Najemcy na żądanie.",
        size=8,
    )
    doc.spacer(4)
    doc.signature_block(
        "Podpis Wynajmującego", "Najemca (zapoznałem się z rozliczeniem)",
        data.get("landlord_signature"), data.get("tenant_signature"),
    )
    return doc.save()


# ---------------- Najem okazjonalny: pakiet dla notariusza ----------------

def _fill(data, key, dots="……………………………"):
    """Wartość z formularza albo wykropkowane miejsce do ręcznego uzupełnienia."""
    val = data.get(key)
    if val is None or str(val).strip() == "":
        return dots
    return str(val).strip()


def _page_break(doc):
    doc.ensure_space(100000)  # wymusza nową stronę (stopka + showPage w PDFDoc)


def generate_notary_pack_pdf(data: dict) -> bytes:
    doc = PDFDoc("NAJEM OKAZJONALNY - PAKIET DLA NOTARIUSZA")
    address = _fill(data, "address")

    # --- Strona 1: lista kontrolna ---
    doc.heading("NAJEM OKAZJONALNY: LISTA KROKÓW I PAKIET DLA NOTARIUSZA")
    doc.paragraph(
        "Pakiet zawiera: (1) listę kontrolną, (2) projekt treści oświadczenia najemcy do aktu notarialnego, "
        "(3) wskazanie lokalu zastępczego, (4) oświadczenie właściciela lokalu zastępczego. "
        "To projekty pomocnicze. Akt notarialny sporządza notariusz w swojej formie, dlatego treść przed wizytą "
        "warto uzgodnić z kancelarią.",
        size=9,
    )
    doc.spacer(2)

    doc.section("1. Czy najem okazjonalny jest dla Ciebie?")
    doc.bullet("Wynajmujący jest osobą fizyczną, która nie prowadzi działalności gospodarczej w zakresie wynajmowania lokali.")
    doc.bullet("Lokal służy do zaspokajania potrzeb mieszkaniowych, a umowa jest zawarta na czas oznaczony, nie dłuższy niż 10 lat.")
    doc.bullet("Umowa i jej zmiany wymagają formy pisemnej pod rygorem nieważności.")
    doc.bullet("Kaucja nie może przekraczać sześciokrotności miesięcznego czynszu.")

    doc.section("2. Kolejność kroków")
    doc.bullet("Uzgodnij z najemcą treść umowy i datę jej zawarcia. Wpisz tę datę w projekcie oświadczenia najemcy.")
    doc.bullet("Najemca składa u notariusza oświadczenie w formie aktu notarialnego. Wskazuje lokal zastępczy, a jego właściciel "
               "(albo osoba z tytułem prawnym do lokalu) składa oświadczenie o zgodzie na zamieszkanie najemcy.")
    doc.bullet("Podpisz umowę najmu okazjonalnego i dołącz do niej: wypis aktu notarialnego, wskazanie lokalu zastępczego oraz zgodę jego właściciela. "
               "Kolejność i daty (akt przed umową albo tego samego dnia) uzgodnij z notariuszem.")
    doc.bullet("Wydaj lokal najemcy i spisz protokół zdawczo-odbiorczy.")
    doc.bullet("W ciągu 14 dni od rozpoczęcia najmu zgłoś zawarcie umowy najmu okazjonalnego w urzędzie skarbowym. "
               "Termin liczy się od faktycznego rozpoczęcia najmu, a nie od daty podpisania umowy. "
               "Aktualny formularz i sposób złożenia sprawdź na podatki.gov.pl lub w urzędzie.")
    doc.bullet("Włącz w aplikacji przypomnienie e-mail o tym terminie (zakładka Przypomnienia).")

    doc.section("3. Przed wizytą: co zabrać i o co zapytać")
    doc.bullet("Najemca zabiera dokument tożsamości, dane lokalu zastępczego i dane jego właściciela.")
    doc.bullet("Właściciel lokalu zastępczego składa oświadczenie o zgodzie. Możesz jako wynajmujący zażądać, aby jego podpis był poświadczony notarialnie. Warto to zrobić.")
    doc.bullet("Zadzwoń do kancelarii przed wizytą i zapytaj, czy wolą swój wzór. Oświadczenie najemcy notariusz sporządza jako akt w swojej formie "
               "(nasz projekt to ściąga), a zgodę właściciela lokalu zastępczego możesz podpisać na tym wydruku z notarialnym poświadczeniem podpisu.")
    doc.bullet("Zapytaj kancelarię o wynagrodzenie za akt (jest ustawowo ograniczone) i ustal z najemcą, kto je ponosi.")

    doc.section("4. Gdy najem się skończy, a najemca nie wyprowadza się")
    doc.paragraph(
        "Wygenerujesz w aplikacji „Żądanie opróżnienia lokalu” (zakładka Pakiet dla notariusza). Żądanie musi mieć formę pisemną "
        "z urzędowo poświadczonym podpisem wynajmującego i termin nie krótszy niż 7 dni od doręczenia. "
        "Po bezskutecznym upływie terminu wynajmujący składa do sądu wniosek o nadanie klauzuli wykonalności aktowi notarialnemu, "
        "dołączając m.in. żądanie z dowodem doręczenia lub wysłania listem poleconym oraz dokument potwierdzający tytuł prawny do lokalu. "
        "Szczegóły i terminy ustalaj z prawnikiem lub kancelarią notarialną.",
        size=9,
    )

    # --- Oświadczenie najemcy ---
    _page_break(doc)
    doc.heading("OŚWIADCZENIE NAJEMCY")
    doc.paragraph("Projekt treści do aktu notarialnego (art. 19a ust. 2 ustawy o ochronie praw lokatorów)", size=9)
    doc.spacer(2)
    doc.paragraph(
        f"Ja, {_fill(data, 'tenant_name')}, legitymujący/a się dokumentem tożsamości: {_fill(data, 'tenant_id')}, "
        f"zamieszkały/a: {_fill(data, 'tenant_address')}, działając dobrowolnie, oświadczam, co następuje:"
    )
    doc.paragraph(
        f"1. W związku z zawarciem w dniu {_fill(data, 'lease_date')} z wynajmującym: {_fill(data, 'landlord_name')}, umowy najmu okazjonalnego "
        f"lokalu mieszkalnego położonego pod adresem: {address}, na czas oznaczony od {_fill(data, 'start_date')} do {_fill(data, 'end_date')}."
    )
    doc.paragraph(
        "2. Poddaję się egzekucji i zobowiązuję się do opróżnienia i wydania wyżej wskazanego lokalu, używanego na podstawie umowy "
        "najmu okazjonalnego, w terminie wskazanym w żądaniu wynajmującego, o którym mowa w art. 19d ustawy z dnia 21 czerwca 2001 r. "
        "o ochronie praw lokatorów, mieszkaniowym zasobie gminy i o zmianie Kodeksu cywilnego (termin ten nie może być krótszy niż 7 dni "
        "od dnia doręczenia żądania)."
    )
    doc.paragraph(
        f"3. Obowiązek opróżnienia lokalu dotyczy mnie oraz osób zamieszkujących ze mną: {_fill(data, 'persons', '(brak innych osób)')}."
    )
    doc.paragraph(
        f"4. Wskazuję lokal, w którym będę mógł zamieszkać w przypadku wykonania egzekucji obowiązku opróżnienia lokalu: {_fill(data, 'alt_address')}. "
        "Zgodę właściciela (osoby posiadającej tytuł prawny do tego lokalu) na moje zamieszkanie, wraz z osobami ze mną zamieszkującymi, załączam."
    )
    doc.spacer(4)
    doc.paragraph(f"{_fill(data, 'city', '……………………')}, dnia {_fill(data, 'date', '……………………')}", size=9)
    doc.signature_block("Podpis najemcy (przed notariuszem)", "Notariusz")

    # --- Wskazanie lokalu zastępczego + zgoda właściciela ---
    _page_break(doc)
    doc.heading("WSKAZANIE LOKALU ZASTĘPCZEGO")
    doc.spacer(2)
    doc.paragraph(
        f"Ja, {_fill(data, 'tenant_name')}, najemca lokalu przy {address}, wskazuję lokal, w którym będę mógł zamieszkać "
        f"w przypadku wykonania egzekucji obowiązku opróżnienia lokalu:"
    )
    doc.paragraph(f"Adres lokalu zastępczego: {_fill(data, 'alt_address')}", bold=True)
    doc.paragraph(f"Właściciel lub osoba z tytułem prawnym: {_fill(data, 'alt_owner_name')}")
    doc.spacer(4)
    doc.signature_block("Podpis najemcy", "Data")

    _page_break(doc)
    doc.heading("OŚWIADCZENIE WŁAŚCICIELA LOKALU ZASTĘPCZEGO")
    doc.paragraph("o zgodzie na zamieszkanie najemcy (art. 19a ust. 2 ustawy o ochronie praw lokatorów)", size=9)
    doc.spacer(2)
    doc.paragraph(
        f"Ja, {_fill(data, 'alt_owner_name')}, legitymujący/a się dokumentem tożsamości: {_fill(data, 'alt_owner_id')}, "
        f"zamieszkały/a: {_fill(data, 'alt_owner_address')}, jako {_fill(data, 'alt_owner_title', 'właściciel / osoba posiadająca tytuł prawny')} "
        f"lokalu położonego pod adresem: {_fill(data, 'alt_address')}, oświadczam, że wyrażam zgodę na zamieszkanie w tym lokalu "
        f"najemcy: {_fill(data, 'tenant_name')}, oraz osób z nim/nią zamieszkujących, w przypadku wykonania egzekucji obowiązku opróżnienia "
        f"przez najemcę lokalu położonego pod adresem: {address}."
    )
    doc.spacer(4)
    doc.paragraph(f"{_fill(data, 'city', '……………………')}, dnia {_fill(data, 'date', '……………………')}", size=9)
    doc.signature_block("Podpis właściciela lokalu zastępczego", "Miejsce na notarialne poświadczenie podpisu")
    return doc.save()


def generate_vacate_demand_pdf(data: dict) -> bytes:
    try:
        days = max(7, int(str(data.get("days") or "7").strip()))
    except ValueError:
        days = 7
    expired = (data.get("basis") or "expired") == "expired"
    doc = PDFDoc("ŻĄDANIE OPRÓŻNIENIA LOKALU")
    _letter_header(
        doc, data,
        "Wynajmujący (właściciel lokalu)", _v(data, "landlord_name", ""), _v(data, "landlord_address", ""),
        "Najemca", _v(data, "tenant_name", ""), _v(data, "tenant_address", "") if _is_set(data, "tenant_address") else _v(data, "address", ""),
    )
    doc.heading("ŻĄDANIE OPRÓŻNIENIA I WYDANIA LOKALU")
    doc.paragraph("na podstawie art. 19d ustawy o ochronie praw lokatorów, mieszkaniowym zasobie gminy i o zmianie Kodeksu cywilnego", size=9)
    doc.spacer(2)
    if expired:
        basis = f"umowa najmu okazjonalnego lokalu zawarta w dniu {_v(data, 'lease_date')} wygasła z dniem {_v(data, 'end_date')}"
    else:
        basis = f"umowa najmu okazjonalnego lokalu zawarta w dniu {_v(data, 'lease_date')} została rozwiązana z dniem {_v(data, 'end_date')}"
    doc.paragraph(
        f"Wskazuję, że {basis}. Dotyczy ona lokalu mieszkalnego położonego pod adresem: {_v(data, 'address')}."
    )
    doc.paragraph(
        f"Wzywam Pana/Panią oraz osoby z Panem/Panią zamieszkujące do opróżnienia i wydania lokalu w terminie "
        f"{days} dni od dnia doręczenia niniejszego żądania."
    )
    doc.paragraph(
        "Informuję, że w razie bezskutecznego upływu tego terminu złożę do sądu wniosek o nadanie klauzuli wykonalności aktowi notarialnemu, "
        "w którym poddał/a się Pan/Pani egzekucji i zobowiązał/a do opróżnienia i wydania lokalu, a następnie wszcząć egzekucję, "
        "w tym do lokalu wskazanego przez Pana/Panią w oświadczeniu jako lokal, w którym będzie mógł/mogła Pan/Pani zamieszkać."
    )
    doc.spacer(8)
    doc.signature_block("Podpis wynajmującego", "Miejsce na urzędowe poświadczenie podpisu")
    doc.spacer(2)
    doc.paragraph(
        "Wskazówki: podpis wynajmującego pod żądaniem musi być urzędowo poświadczony (np. u notariusza). "
        "Żądanie doręcz najemcy za pokwitowaniem albo wyślij listem poleconym i zachowaj dowód doręczenia lub nadania. "
        "Do wniosku o klauzulę wykonalności dołącza się m.in. to żądanie z dowodem doręczenia oraz dokument potwierdzający tytuł prawny do lokalu. "
        "Przed wysłaniem skonsultuj treść z prawnikiem.",
        size=8,
    )
    return doc.save()


# ---------------------------------------------------------------------------
# Roczny raport lokalu: czynsz, liczniki, przychód i szacunek ryczałtu
# ---------------------------------------------------------------------------

_RENT_STATUS_PL = {"paid": "Opłacony", "unpaid": "Nie wpłynął", "pending": "Do potwierdzenia", "waiting": "Czeka na termin"}


def _zl(v) -> str:
    return f"{float(v or 0):,.2f}".replace(",", " ").replace(".", ",") + " zł"


def _n(v) -> str:
    if v is None:
        return "-"
    return f"{float(v):g}".replace(".", ",")


def _pl_date(iso) -> str:
    try:
        return datetime.fromisoformat(str(iso)).strftime("%d.%m.%Y")
    except ValueError:
        return "-"


def generate_property_report_pdf(data: dict) -> bytes:
    year = data["year"]
    prop = data.get("property") or {}
    doc = PDFDoc(f"RAPORT ROCZNY {year}")
    doc.heading(f"RAPORT ROCZNY LOKALU ZA {year} ROK")
    addr = prop.get("address") or "-"
    if prop.get("city"):
        addr += f", {prop['city']}"
    doc.paragraph(f"Lokal: <b>{addr}</b>")
    tenant = prop.get("tenant") if prop.get("tenant") and prop.get("tenant") != "Brak najemcy" else "-"
    doc.paragraph(f"Najemca: {tenant}  |  Wygenerowano: {_pl_date(data.get('generated_on'))}", size=9)
    doc.spacer(2)

    # 1. Czynsz
    doc.section("1. CZYNSZ MIESIĄC PO MIESIĄCU")
    months = data.get("months") or []
    if not data.get("tracking_used"):
        doc.paragraph("W tym roku śledzenie czynszu nie było włączone dla tego lokalu, więc nie ma zapisanych wpłat.", size=9)
    else:
        rows = []
        for m in months:
            if m.get("status") is None:
                rows.append([m["label"], "-", "-", "-", "Nie śledzono"])
                continue
            rows.append([
                m["label"],
                _zl(m.get("amount")),
                _zl(m.get("paid_amount")) if m.get("status") == "paid" else "-",
                _pl_date(m.get("paid_date")) if m.get("paid_date") else "-",
                _RENT_STATUS_PL.get(m["status"], m["status"]),
            ])
        doc.table(
            ["Miesiąc", "Należny czynsz", "Wpłacono", "Data wpłaty", "Status"], rows,
            [0.2, 0.2, 0.2, 0.18, 0.22], ["l", "r", "r", "r", "l"],
            total_row=["Razem", _zl(data.get("due_total")), _zl(data.get("paid_for_year")), "", ""],
        )
        arr = data.get("arrears") or {}
        if arr.get("count"):
            doc.paragraph(f"Zaległości za {year}: <b>{_zl(arr.get('total'))}</b> ({arr['count']} mies.).", size=9)
        else:
            doc.paragraph(f"Brak zaległości oznaczonych za {year} rok.", size=9)

    # 2. Liczniki
    doc.section("2. STANY LICZNIKÓW I ZUŻYCIE")
    readings = data.get("readings") or []
    meters = [k for k in ("elec", "water_cold", "water_hot", "gas") if any(r.get(k) is not None for r in readings)]
    labels = {"elec": "Prąd (kWh)", "water_cold": "Woda zimna (m³)", "water_hot": "Woda ciepła (m³)", "gas": "Gaz (m³)"}
    if not readings:
        doc.paragraph(f"Brak odczytów liczników zapisanych w {year} roku.", size=9)
    else:
        rows = []
        for r in readings:
            row = [_pl_date(r.get("date"))]
            for k in meters:
                v = r.get(k)
                u = (r.get("usage") or {}).get(k)
                row.append("-" if v is None else (f"{_n(v)} (+{_n(u)})" if u is not None else _n(v)))
            rows.append(row)
        usage = data.get("usage_totals") or {}
        w = 0.22
        rest = (1 - w) / max(1, len(meters))
        doc.table(
            ["Data odczytu"] + [labels[k] for k in meters], rows,
            [w] + [rest] * len(meters), ["l"] + ["r"] * len(meters),
            total_row=["Zużycie razem"] + [_n(usage.get(k, 0)) for k in meters],
        )
        doc.paragraph("W nawiasie zużycie od poprzedniego odczytu. Zużycie razem liczymy z odczytów zapisanych w tym roku.", size=8)

    # 3. Przychód i ryczałt
    doc.section("3. PRZYCHÓD I SZACUNEK RYCZAŁTU")
    tax = data.get("tax") or {}
    doc.paragraph(f"Czynsz otrzymany w {year} roku z tego lokalu (według daty wpłaty): <b>{_zl(tax.get('property_revenue'))}</b>")
    doc.paragraph(f"Czynsz otrzymany ze wszystkich lokali na koncie: {_zl(tax.get('account_revenue'))}", size=9)
    if tax.get("over_limit"):
        doc.paragraph(
            f"Łączny przychód przekracza 100 000 zł, więc od nadwyżki obowiązuje stawka 12,5%. Szacunkowy ryczałt dla wszystkich lokali: "
            f"<b>{_zl(tax.get('account_tax'))}</b>.", size=9)
    else:
        doc.paragraph(f"Szacunkowy ryczałt od tego lokalu (8,5%): <b>{_zl(tax.get('property_tax'))}</b>", size=10)
    doc.spacer(1)
    for line in (
        f"PIT-28 za {year} rok składa się od 15 lutego do 30 kwietnia {year + 1} roku.",
        "Ryczałt od najmu prywatnego wynosi 8,5% przychodu do 100 000 zł rocznie i 12,5% od nadwyżki. Kosztów, np. remontu, nie odlicza się.",
        "Małżonkowie mogą rozliczać przychód po połowie albo wskazać jedną osobę. Wtedy limit może wynosić 200 000 zł.",
        "Raport uwzględnia tylko wpłaty oznaczone w LOKUM.PDF. Ma charakter informacyjny i nie jest poradą podatkową. "
        "Przed złożeniem zeznania sprawdź kwoty z wyciągiem bankowym lub skonsultuj je z księgową.",
    ):
        doc.bullet(line, size=8.5)
    return doc.save()
