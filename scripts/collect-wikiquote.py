#!/usr/bin/env python3
"""collect-wikiquote.py — amplía boxes/frasee/frases.json desde es.wikiquote.org.

Uso:  python3 scripts/collect-wikiquote.py
Es idempotente: solo AGREGA frases nuevas (dedupe por texto normalizado).
Respeta rate-limit (429) con espera; si te limita, correlo más tarde.
"""
import json, re, sys, time, urllib.request, urllib.parse
from pathlib import Path

TITLES = [
    "Séneca", "Marco Aurelio", "Epicuro", "Epicteto", "Sócrates", "Platón", "Aristóteles",
    "Friedrich Nietzsche", "Immanuel Kant", "René Descartes", "Arthur Schopenhauer",
    "Lao Tse", "Confucio", "Buda", "Jean-Paul Sartre", "Albert Camus", "Baruch Spinoza",
    "Voltaire", "David Hume", "Blaise Pascal", "Michel de Montaigne",
    "Søren Kierkegaard", "Simone de Beauvoir", "Diógenes de Sínope", "Heráclito",
    "Demócrito", "Plotino", "Tomás de Aquino", "Agustín de Hipona", "John Locke",
    "Thomas Hobbes", "Karl Marx", "Ludwig Wittgenstein", "Martin Heidegger",
    "Hannah Arendt", "José Ortega y Gasset", "Miguel de Unamuno", "Nicolás Maquiavelo",
    "John Stuart Mill", "Fiódor Dostoyevski", "León Tolstói", "Oscar Wilde",
]
OUT = Path(__file__).resolve().parent.parent / "boxes" / "frasee" / "frases.json"
UA = {"User-Agent": "lin-yue-bot-quote-collector/1.0 (hobby bot)"}

def wikitext(title):
    q = urllib.parse.urlencode({"action": "parse", "page": title, "prop": "wikitext",
                                "format": "json", "formatversion": "2"})
    req = urllib.request.Request(f"https://es.wikiquote.org/w/api.php?{q}", headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.loads(r.read().decode())
    return None if "error" in data else data["parse"]["wikitext"]

def clean(s):
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"'''?|\[|\]|''", "", s)
    return re.sub(r"\s+", " ", s).strip(" ,;.")

def extract(wt):
    wt = re.split(r"==+\s*Citas sobre[^=]*==+", wt)[0]
    out = []
    for m in re.finditer(r"«([^«»]{15,400})»", wt):
        t = clean(m.group(1))
        if 15 <= len(t) <= 350 and len(t.split()) >= 3 and not re.search(r"https?://|wikiquote|wikipedia", t, re.I):
            out.append(t)
    return out

def norm(s): return re.sub(r"[^a-z0-9áéíóúñü]+", "", s.lower())

def main():
    items = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else []
    seen = {norm(q["t"]) for q in items}
    added = 0
    for title in TITLES:
        try:
            wt = wikitext(title)
        except Exception as e:
            print(f"  ! {title}: {e}", file=sys.stderr)
            time.sleep(5)
            continue
        if wt is None:
            continue
        for t in extract(wt):
            n = norm(t)
            if n in seen:
                continue
            seen.add(n)
            items.append({"a": title, "t": t})
            added += 1
        print(f"  ✓ {title}")
        time.sleep(2.5)  # cortesía: evita el429
    OUT.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"+{added} nuevas → total {len(items)}")

if __name__ == "__main__":
    main()
