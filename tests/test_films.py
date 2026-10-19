from scripts.shared.films import clean_text, detect_format, parse_director, parse_runtime, smart_title, split_title_year, stable_id


def test_split_title_year():
    assert split_title_year("Chinatown (1974)") == ("Chinatown", 1974)
    assert split_title_year("Heat") == ("Heat", None)
    assert split_title_year("  Drácula [1931] ") == ("Drácula", 1931)
    assert split_title_year("Blade Runner (Final Cut)") == ("Blade Runner (Final Cut)", None)


def test_detect_format_prefers_film_gauges():
    assert detect_format("new 35mm print") == "35mm"
    assert detect_format("70MM!", "digital trailers") == "70mm"
    assert detect_format("4K DCP restoration") == "dcp"
    assert detect_format("screening in digital") == "digital"
    assert detect_format("projected from VHS") == "video"
    assert detect_format("nothing here", None) is None


def test_detect_format_imax():
    assert detect_format("Oppenheimer in IMAX 70mm") == "imax70"
    assert detect_format("70mm IMAX presentation") == "imax70"
    assert detect_format("IMAX with Laser") == "imax"
    assert detect_format("IMAX 3D") == "imax"
    assert detect_format("IMAX", "35mm print") == "35mm"     # a film gauge still wins
    assert detect_format("Maximal") is None


def test_parse_runtime():
    assert parse_runtime("1h 52m") == 112
    assert parse_runtime("Color, 100 min. NR.") == 100
    assert parse_runtime("Run Time: 99 Minutes") == 99
    assert parse_runtime("no numbers") is None
    assert parse_runtime(None) is None


def test_parse_director():
    assert parse_director("Directed by Delmer Daves. Color, 100 min.") == "Delmer Daves"
    assert parse_director("dir. Agnès Varda | 1962") == "Agnès Varda"
    assert parse_director("a film by Chantal Akerman, 1975") == "Chantal Akerman"
    assert parse_director("no credits") is None


def test_clean_text_and_stable_id():
    assert clean_text("<p>Hello &amp;  <b>world</b></p>") == "Hello & world"
    assert clean_text("") is None
    assert stable_id("a", 1, None) == stable_id("a", "1", "")
    assert len(stable_id("x")) == 16


def test_smart_title():
    assert smart_title("INVASION OF THE BODY SNATCHERS") == "Invasion of the Body Snatchers"
    assert smart_title("THE EXORCIST III") == "The Exorcist III"
    assert smart_title("COYOTE VS. ACME") == "Coyote vs. Acme"
    assert smart_title("KEN RUSSELL'S THE DEVILS") == "Ken Russell's The Devils"
    assert smart_title("BLUES IN THE NIGHT") == "Blues in the Night"
    assert smart_title("ALIEN: THE DIRECTOR'S CUT") == "Alien: The Director's Cut"
    # Angelika lists its titles in capitals
    assert smart_title("E.T. THE EXTRA-TERRESTRIAL") == "E.T. the Extra-Terrestrial"
    assert smart_title("WALLACE & GROMIT: THE CURSE OF THE WERE-RABBIT") == "Wallace & Gromit: The Curse of the Were-Rabbit"
    assert smart_title("DR. SEUSS' THE GRINCH") == "Dr. Seuss' The Grinch"
    assert smart_title("BTS WORLD TOUR 'ARIRANG' IN SÃO PAULO") == "BTS World Tour 'Arirang' in São Paulo"
    assert smart_title("MEET ME IN ST. LOUIS") == "Meet Me in St. Louis"
    assert smart_title("CRUNCHYROLL ANIME NIGHTS: 10TH ANNIVERSARY") == "Crunchyroll Anime Nights: 10th Anniversary"
