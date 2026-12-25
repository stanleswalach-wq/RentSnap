"""Nowy wygląd protokołu zdawczo-odbiorczego LOKUM.PDF (ReportLab).

    from protokol_pdf import zbuduj_protokol
    pdf_bytes = zbuduj_protokol(dane)            # wypełniony protokół
    pdf_bytes = zbuduj_protokol({}, pusty=True)  # pusty wzór do druku

`dane` ma te same klucze, które kreator wysyła do /documents/protocol
(city, date, address, elec_num, photos, landlord_signature...).
Zdjęcia i podpisy to data URL (base64), tak jak w przeglądarce.
"""
import base64
import io
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from PIL import Image as PILImage, ImageOps
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (CondPageBreak, Image, KeepTogether, Paragraph,
                                SimpleDocTemplate, Spacer, Table, TableStyle)

FONTY = Path(__file__).parent / "fonts"
for nazwa, plik in (("Archivo", "Archivo-Regular"), ("ArchivoSB", "Archivo-SemiBold"),
                    ("ArchivoBlack", "ArchivoBlack-Regular"), ("Zapas", "LiberationSans-Regular")):
    pdfmetrics.registerFont(TTFont(nazwa, str(FONTY / f"{plik}.ttf")))
_ZNAKI = pdfmetrics.getFont("Archivo").face.charToGlyph

TUSZ, SZARY = HexColor("#1A1917"), HexColor("#6B665C")
LINIA, TLO, CEGLA = HexColor("#D9D3C7"), HexColor("#F7F5F0"), HexColor("#B83820")
MARGINES = 17 * mm
SZER = A4[0] - 2 * MARGINES


def _styl(nazwa, font="Archivo", size=9.8, lead=13.2, kolor=TUSZ, **kw):
    return ParagraphStyle(nazwa, fontName=font, fontSize=size, leading=lead, textColor=kolor, **kw)


S = {
    "tytul": _styl("tytul", "ArchivoBlack", 23, 26),
    "pod": _styl("pod", size=11, lead=15, kolor=SZARY),
    "h": _styl("h", "ArchivoBlack", 12, 15),
    "et": _styl("et", size=8.2, lead=11, kolor=SZARY),
    "txt": _styl("txt"),
    "sb": _styl("sb", "ArchivoSB", 10.4, 13.6),
    "duzy": _styl("duzy", "ArchivoBlack", 15, 18),
    "liczba": _styl("liczba", "ArchivoSB", 11, 14, alignment=2),
    "etp": _styl("etp", size=8.2, lead=11, kolor=SZARY, alignment=2),
    "brak": _styl("brak", kolor=SZARY),
    "ust": _styl("ust", "ArchivoSB", 10.4, 13.6, CEGLA),
}


def _tekst(x):
    """Zabezpiecza tekst użytkownika; znaki spoza Archivo (np. cyrylica) dostają font zapasowy."""
    wynik, zapas = [], False
    for z in str(x):
        inny = z not in "\n\r\t" and ord(z) not in _ZNAKI
        if inny != zapas:
            wynik.append('<font name="Zapas">' if inny else "</font>")
            zapas = inny
        wynik.append("<br/>" if z == "\n" else escape(z))
    return "".join(wynik) + ("</font>" if zapas else "")


def _obraz(data_url, max_px=1500):
    surowe = base64.b64decode(data_url.split(",", 1)[-1])
    im = ImageOps.exif_transpose(PILImage.open(io.BytesIO(surowe)))
    im.thumbnail((max_px, max_px))
    return im


def _plik(im, jpg):
    b = io.BytesIO()
    if jpg:
        im.convert("RGB").save(b, "JPEG", quality=82)
    else:
        im.save(b, "PNG")
    b.seek(0)
    return b


class _Plotno(Canvas):
    """Dopisuje nagłówek i stopkę, gdy znana jest już liczba stron."""

    def __init__(self, *a, stopka="", prawy="", **k):
        super().__init__(*a, **k)
        self._strony, self._stopka, self._prawy = [], stopka, prawy

    def showPage(self):
        self._strony.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        ile = len(self._strony)
        for nr, stan in enumerate(self._strony, 1):
            self.__dict__.update(stan)
            self._rama(nr, ile)
            super().showPage()
        super().save()

    def _rama(self, nr, ile):
        w, h = A4
        y = h - 14 * mm
        self.setFillColor(CEGLA)
        p = self.beginPath()
        x0, y0, s = MARGINES, y - 1.2 * mm, 5 * mm
        p.moveTo(x0, y0); p.lineTo(x0 + s * .8, y0); p.lineTo(x0 + s * .8, y0 + s * .68)
        p.lineTo(x0 + s * .5, y0 + s); p.lineTo(x0, y0 + s); p.close()
        self.drawPath(p, stroke=0, fill=1)
        self.setStrokeColor(white); self.setLineWidth(.7)
        for i in (.25, .45):
            self.line(x0 + s * .18, y0 + s * i, x0 + s * .62, y0 + s * i)
        self.setFillColor(TUSZ); self.setFont("ArchivoBlack", 10.5)
        self.drawString(x0 + 6 * mm, y, "LOKUM.PDF")
        self.setFillColor(SZARY); self.setFont("Archivo", 8.2)
        self.drawRightString(w - MARGINES, y, self._prawy)
        self.drawString(MARGINES, 10 * mm, self._stopka)
        self.drawRightString(w - MARGINES, 10 * mm, f"Strona {nr} z {ile}")


def zbuduj_protokol(dane, pusty=False, teraz=None):
    """Zwraca PDF jako bajty. Bez zdjęć próbuje zmieścić protokół na jednej stronie."""
    pdf, stron = _zbuduj(dane, pusty, teraz, 1)
    if stron == 2 and not pusty and not any(dane.get("photos") or []):
        for odstepy in (.55, .3):
            ciasny, ile = _zbuduj(dane, pusty, teraz, odstepy)
            if ile == 1:
                return ciasny
    return pdf


def _zbuduj(dane, pusty, teraz, g_odst):
    d = {k: (v.strip() if isinstance(v, str) else v) for k, v in dane.items()}
    teraz = teraz or datetime.now(ZoneInfo("Europe/Warsaw"))
    P = lambda t, s="txt": Paragraph(t, S[s])

    def w(klucz, styl="txt", po=""):
        """Wartość pola; puste pole daje „nie podano” albo miejsce na wpis."""
        if pusty:
            return P("&nbsp;", styl)
        return P(_tekst(d[klucz]) + po, styl) if d.get(klucz) else P("nie podano", "brak")

    def tab(wiersze, kol, *styl, **kw):
        return Table(wiersze, colWidths=kol, style=TableStyle([
            ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 2.2 * mm * g_odst),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2 * mm * g_odst),
            ("VALIGN", (0, 0), (-1, -1), "TOP"), *styl]), **kw)

    LINIE = ("LINEBELOW", (0, 0), (-1, -1), .6, LINIA)
    wys = lambda v: v * mm if pusty else None
    el = []

    def sekcja(tytul, *reszta):
        # Nagłówek nigdy nie zostaje sam na dole strony.
        el.append(CondPageBreak(38 * mm))
        el.extend([Spacer(1, 6 * mm * g_odst), P(tytul, "h"), Spacer(1, 1.5 * mm), *reszta])

    # --- Tytuł i najważniejsze dane
    el.append(P("Protokół zdawczo-odbiorczy", "tytul"))
    el.append(Spacer(1, 3 * mm))
    met = P(f'{_tekst(d["area"])} m²' if d.get("area") else ("&nbsp;" if pusty else "nie podano"),
            "sb" if d.get("area") or pusty else "brak")
    fakty = [
        [P("Adres lokalu", "et"), P("Metraż (m²)" if pusty else "Metraż", "et"), P("Liczba pokoi", "et")],
        [w("address", "sb"), met, w("rooms", "sb")],
        [P("Podstawa przekazania", "et"), P("Miejscowość", "et"), P("Data", "et")],
        [w("contract_ref", "sb"), w("city", "sb"), w("date", "sb")]]
    el.append(tab(fakty, [SZER * .52, SZER * .26, SZER * .22],
                  ("BACKGROUND", (0, 0), (-1, -1), TLO), ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
                  ("BOTTOMPADDING", (0, 0), (-1, 0), 0), ("BOTTOMPADDING", (0, 2), (-1, 2), 0),
                  ("TOPPADDING", (0, 1), (-1, 1), .6 * mm), ("TOPPADDING", (0, 3), (-1, 3), .6 * mm),
                  ("TOPPADDING", (0, 0), (-1, 0), 3.4 * mm), ("BOTTOMPADDING", (0, 3), (-1, 3), 3.6 * mm),
                  rowHeights=[None, wys(9), None, wys(10)]))

    def strona(rola, im, ident):
        w1 = [P(rola, "et")], [w(im, "sb")]
        if pusty:
            return [*w1, [P("Identyfikator (opcjonalnie)", "et")], [P("&nbsp;")]]
        if not (d.get("landlord_id") or d.get("tenant_id")):
            return w1
        return [*w1, [P(_tekst(d[ident])) if d.get(ident) else ""]]
    a, b = strona("Przekazujący (wynajmujący)", "landlord_name", "landlord_id"), \
        strona("Przejmujący (najemca)", "tenant_name", "tenant_id")
    g = 8 * mm
    ostatni = len(a) - 1
    kreski = [("LINEBELOW", (k, r), (k, r), .6, LINIA)
              for k in (0, 2) for r in ((1, 3) if pusty else (ostatni,))]
    el += [Spacer(1, 4 * mm), tab([[x[0], "", y[0]] for x, y in zip(a, b)],
                                  [(SZER - g) / 2, g, (SZER - g) / 2],
                                  ("TOPPADDING", (0, 0), (-1, -1), .6 * mm),
                                  ("BOTTOMPADDING", (0, 0), (-1, -2), .4 * mm), *kreski,
                                  rowHeights=[None, 8 * mm, None, 8 * mm] if pusty else None)]

    # --- Liczniki
    wiersze = [[P("Medium", "et"), P("Nr licznika", "et"), P("Odczyt", "etp")]]
    for etyk, nr, odczyt, jedn in (
            ("Energia elektryczna", "elec_num", "elec_val", "kWh"),
            ("Woda zimna", "water_cold_num", "water_cold_val", "m³"),
            ("Woda ciepła", "water_hot_num", "water_hot_val", "m³"),
            ("Gaz", "gas_num", "gas_val", "m³")):
        if not pusty and not d.get(nr) and not d.get(odczyt):
            continue
        if pusty:
            o = P(jedn, "etp")
        else:
            o = P(f"{_tekst(d[odczyt])} {jedn}", "liczba") if d.get(odczyt) else P("nie podano", "etp")
        wiersze.append([P(etyk), w(nr), o])
    if pusty or d.get("heating_val"):
        wiersze.append([P("Ogrzewanie (stan / podzielniki)" if pusty else "Ogrzewanie"), w("heating_val"), ""])
    t = tab(wiersze, [SZER * .42, SZER * .33, SZER * .25], LINIE,
            ("LINEBELOW", (0, 0), (-1, 0), 1, TUSZ), ("TOPPADDING", (0, 0), (-1, 0), 0),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 1.2 * mm), repeatRows=1,
            rowHeights=[None] + [wys(9)] * (len(wiersze) - 1))
    if len(wiersze) > 1:
        sekcja("Liczniki", t)
    else:
        sekcja("Liczniki", P("Nie podano stanów liczników.", "brak"))

    # --- Stan techniczny
    def opisy(pola, h=14):
        return tab([[P(e, "sb"), w(k)] for e, k in pola], [SZER * .27, SZER * .73], LINIE,
                   rowHeights=[wys(h)] * len(pola), splitInRow=1)
    sekcja("Stan techniczny", opisy([("Ściany i sufity", "walls"), ("Podłogi", "floors"),
                                     ("Okna i drzwi", "doors_windows"), ("Instalacje", "installations")]))
    ust = P("&nbsp;") if pusty else P(_tekst(d["defects"]) if d.get("defects") else "Nie wpisano żadnych usterek.")
    el += [Spacer(1, 3 * mm), tab([[P("Usterki i zniszczenia", "ust")], [ust]], [SZER],
                                  ("BACKGROUND", (0, 0), (-1, -1), TLO),
                                  ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
                                  ("TOPPADDING", (0, 0), (-1, 0), 3 * mm), ("BOTTOMPADDING", (0, 0), (-1, 0), 0),
                                  ("TOPPADDING", (0, 1), (-1, 1), 1 * mm), ("BOTTOMPADDING", (0, 1), (-1, 1), 3.4 * mm),
                                  rowHeights=[None, wys(20)], splitInRow=1)]

    # --- Wyposażenie i klucze
    sekcja("Wyposażenie i klucze", opisy([("Meble", "furniture"), ("Sprzęt AGD i RTV", "appliances")], 42))
    kl = [("Komplety kluczy", "keys_count"), ("Piloty", "remotes_count")]
    if pusty or d.get("access_codes"):
        kl.append(("Kody dostępu", "access_codes"))
    kaf = [[P(e, "et") for e, _ in kl], [w(k, "duzy") for _, k in kl]]
    el += [Spacer(1, 3 * mm), KeepTogether(tab(
        kaf, [SZER / len(kl)] * len(kl), ("BACKGROUND", (0, 0), (-1, -1), TLO),
        ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm), ("TOPPADDING", (0, 0), (-1, 0), 3 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 0), ("TOPPADDING", (0, 1), (-1, 1), .6 * mm),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 3.4 * mm), rowHeights=[None, wys(12)]))]

    # --- Zdjęcia: po 3 w rzędzie, numerowane
    zdjecia = [] if pusty else [z for z in d.get("photos") or [] if z]
    if zdjecia:
        odst, kw = 4 * mm, (SZER - 8 * mm) / 3
        rzedy = []
        for i in range(0, len(zdjecia), 3):
            r = []
            for j, u in enumerate(zdjecia[i:i + 3], i + 1):
                try:
                    im = _obraz(u)
                    sk = min(kw / im.width, 62 * mm / im.height)
                    ob = Image(_plik(im, True), im.width * sk, im.height * sk, hAlign="LEFT")
                except Exception:  # uszkodzony plik nie może zablokować całego protokołu
                    ob = P("Nie udało się wczytać zdjęcia.", "brak")
                r.append([ob, Spacer(1, 1.2 * mm), P(f"Zdjęcie {j}", "et")])
            r += [""] * (3 - len(r))
            rzedy.append(tab([[r[0], "", r[1], "", r[2]]], [kw, odst, kw, odst, kw]))
        el.append(CondPageBreak(85 * mm))
        sekcja("Zdjęcia", *rzedy)

    # --- Oświadczenie i podpisy zawsze razem na jednej stronie
    n = len(zdjecia)
    osw = ("Strony potwierdzają, że opis stanu lokalu i odczyty liczników zgadzają się ze stanem faktycznym "
           "w dniu sporządzenia protokołu.")
    if not pusty:
        osw += (" Pola oznaczone jako „nie podano” lub „nie wpisano” nie były przedmiotem ustaleń Stron."
                " Wiążąca jest data sporządzenia protokołu podana na początku dokumentu.")
    if n:
        osw += f" Częścią protokołu {'jest 1 zdjęcie' if n == 1 else f'są zdjęcia 1–{n}'}."
    if pusty:
        osw += " Protokół sporządzono w dwóch jednakowych egzemplarzach, po jednym dla każdej strony."

    def podpis(k):
        if not pusty and d.get(k):
            try:
                im = _obraz(d[k], 900)
                sk = min(66 * mm / im.width, (20 if g_odst == 1 else 15) * mm / im.height)
                return Image(_plik(im, False), im.width * sk, im.height * sk, hAlign="LEFT")
            except Exception:
                pass
        return ""
    pod = tab([[podpis("landlord_signature"), "", podpis("tenant_signature")],
               [P("Podpis przekazującego", "et"), "", P("Podpis przejmującego", "et")],
               ["" if pusty else w("landlord_name"), "", "" if pusty else w("tenant_name")]],
              [(SZER - g) / 2, g, (SZER - g) / 2], ("VALIGN", (0, 0), (-1, 0), "BOTTOM"),
              ("LINEBELOW", (0, 0), (0, 0), .8, TUSZ), ("LINEBELOW", (2, 0), (2, 0), .8, TUSZ),
              ("TOPPADDING", (0, 1), (-1, -1), 1 * mm), ("BOTTOMPADDING", (0, 1), (-1, -1), 0),
              rowHeights=[24 * mm if g_odst == 1 else 19 * mm, None, None])
    el.append(KeepTogether([Spacer(1, 6 * mm * g_odst), P("Oświadczenie i podpisy", "h"), Spacer(1, 1.5 * mm), P(osw), pod]))

    buf = io.BytesIO()
    # Ramka ReportLab ma własne 6 pt wcięcia, stąd „- 6”.
    dok = SimpleDocTemplate(buf, pagesize=A4, leftMargin=MARGINES - 6, rightMargin=MARGINES - 6,
                            topMargin=23 * mm, bottomMargin=18 * mm,
                            title="Protokół zdawczo-odbiorczy", author="LOKUM.PDF")
    if pusty:
        stopka, prawy = "Ogólny wzór, nie porada prawna. Wypełnij go na telefonie: lokumpdf.pl", "Wzór do wypełnienia"
    else:
        stopka = f"Przygotowano w LOKUM.PDF, {teraz:%d.%m.%Y, %H:%M}"
        prawy = d.get("address") or ""
        prawy = prawy if len(prawy) <= 70 and all(ord(z) in _ZNAKI for z in prawy) else ""
    dok.build(el, canvasmaker=lambda *a, **k: _Plotno(*a, stopka=stopka, prawy=prawy, **k))
    return buf.getvalue(), dok.page
