"""The building schedule: which family of wall each campus building belongs to.

scripts/campus.py imports this and writes each row into the campus data as style.
src/walls.js draws the families and src/glazing.js holds the materials.

A row is: family, wall, trim, roof, bay width in metres, and optionally a few options.

family  gothic     Collegiate Gothic, Tudor and Romanesque: grouped lights in stone
                   surrounds, buttresses, gables, dormers, chimneys and battlements
        georgian   sash windows in even bays under a cornice
        classical  pilasters and an entablature
        brick      a modern range with single windows in a grid
        ribbon     bands of glazing between solid spandrels
        glass      a curtain wall
        precast    a concrete frame with a window to each bay
        colonnade  tall columns in front of a glass wall
        house, shop, deck, plain
wall, trim  a material in masonry in src/glazing.js
roof    a material in roofing in src/glazing.js, used where the survey measured a pitched
        roof, or flat to keep the roof flat whatever the survey says
options head    pointed or round window heads on a Gothic wall, which are otherwise square
        tall    one tall window to each bay, as in a chapel or a dining hall
        pitch   the roof's slope, where the survey could not tell that it is pitched
        floor   storey height in metres

Rows are keyed by the building's name on OpenStreetMap, or by its id where two share a
name. Families and materials were assigned from general knowledge of each building and
have not yet been checked one by one against photographs. A building without a row takes
the row of the nearest scheduled building with the same kind of roof within 90 m, since
most unnamed footprints are wings of a named neighbour. A small pitched building with no
row is a house.
"""

ARGILLITE = ("gothic", "argillite", "limestone", "slate", 3.4)
RED_GOTHIC = ("gothic", "redbrick", "limestone", "slate", 3.3)
RED_MODERN = ("brick", "redbrick", "limestone", "flat", 3.6)
BROWN_MODERN = ("brick", "brownbrick", "limestone", "flat", 3.4)
GREY_MODERN = ("brick", "greybrick", "limestone", "flat", 3.3)
CURTAIN = ("glass", "metal", "metal", "flat", 3.2)
SPELMAN = ("precast", "precast", "precast", "flat", 3.0)
GARAGE = ("deck", "concrete", "concrete", "flat", 6)
LEWIS_ARTS = ("precast", "limestone", "limestone", "flat", 3.6)
E_QUAD = ("brick", "brownbrick", "limestone", "flat", 3.4)
BROWNSTONE = ("gothic", "brownstone", "brownstone", "slate", 3.2)

SCHEDULE = {
    # The old campus around Nassau Hall.
    "Nassau Hall": ("georgian", "sandstone", "sandstone", "slate", 2.15),
    "Stanhope Hall": ("georgian", "sandstone", "sandstone", "slate", 2.6),
    "Morrison Hall": ("georgian", "sandstone", "sandstone", "slate", 2.6),
    "Maclean House": ("georgian", "ochre", "white", "slate", 2.4),
    "Henry House": ("georgian", "ochre", "white", "slate", 2.4),
    "Clio Hall": ("classical", "marble", "marble", "slate", 3.0, {"pitch": 0.4}),
    "Whig Hall": ("classical", "marble", "marble", "slate", 3.0, {"pitch": 0.4}),
    "Chancellor Green": (*BROWNSTONE, {"head": "pointed"}),
    "East Pyne Hall": BROWNSTONE,
    "Alexander Hall": (*BROWNSTONE, {"head": "round", "tall": 1}),
    "Witherspoon Hall": ("gothic", "greystone", "brownstone", "slate", 3.0, {"head": "pointed"}),
    "Edwards Hall": (*BROWNSTONE, {"head": "round"}),
    "Dod Hall": ("gothic", "greystone", "limestone", "slate", 3.0, {"head": "round"}),
    "Brown Hall": ("georgian", "buffbrick", "limestone", "slate", 3.0),
    "Murray Theater": (*BROWNSTONE, {"head": "pointed"}),
    "Dodge Hall": (*BROWNSTONE, {"head": "pointed"}),
    "Prospect House": ("georgian", "sandstone", "sandstone", "slate", 3.0),
    "Scheide Caldwell House": ("georgian", "redbrick", "limestone", "slate", 3.0),
    "Bainbridge House": ("georgian", "redbrick", "white", "shingle", 2.6),
    "Lowrie House": ("georgian", "stucco", "white", "slate", 3.0),
    "Palmer Guest House": ("georgian", "white", "white", "slate", 3.0),
    # Collegiate Gothic in local stone.
    "Blair Hall": ARGILLITE,
    "Buyers Hall": ARGILLITE,
    "Little Hall": ARGILLITE,
    "Campbell Hall": ARGILLITE,
    "Joline Hall": ARGILLITE,
    "Hamilton Hall": ARGILLITE,
    "Holder Hall": ARGILLITE,
    "Madison Hall": (*ARGILLITE, {"tall": 1, "head": "pointed"}),
    "Lockhart Hall": ARGILLITE,
    "Foulke Hall": ARGILLITE,
    "Henry Hall": ARGILLITE,
    "Laughlin/1901 Hall": ARGILLITE,
    "Pyne Hall": ARGILLITE,
    "Cuyler Hall": ARGILLITE,
    "1903 Hall": ARGILLITE,
    "Walker Hall": ARGILLITE,
    "Patton Hall": ARGILLITE,
    "Wright Hall": ARGILLITE,
    "McCosh Health Center": ARGILLITE,
    "Dickinson Hall": ARGILLITE,
    "20 Washington Road": ARGILLITE,
    "48 University Place": ARGILLITE,
    "Firestone Library": ("gothic", "argillite", "limestone", "slate", 4.0),
    "Old Graduate College": ARGILLITE,
    "Wyman House": ARGILLITE,
    "Wyman Cottage": ARGILLITE,
    "West Lodge": ARGILLITE,
    "The Dinky Bar & Kitchen": ("gothic", "argillite", "limestone", "slate", 3.0),
    "Roots Ocean Prime": ("gothic", "argillite", "limestone", "slate", 3.0),
    "McCosh Hall": ("gothic", "limestone", "limestone", "slate", 3.6, {"head": "pointed"}),
    "Princeton University Chapel": (
        "gothic", "chapelstone", "limestone", "slate", 5.2, {"tall": 1, "head": "pointed"},
    ),
    "Dillon Gymnasium": ("gothic", "fieldstone", "limestone", "slate", 4.5, {"tall": 1, "head": "pointed"}),
    "Hobey Baker Memorial Ice Rink": ("gothic", "fieldstone", "limestone", "slate", 4.5),
    "McCarter Theater Center": ("gothic", "fieldstone", "limestone", "slate", 4.0),
    "Class of 1887 Boathouse": ("gothic", "fieldstone", "limestone", "slate", 4.0),
    # Whitman College, 2007, in bluestone.
    "w210147338": ("gothic", "bluestone", "limestone", "slate", 3.4),
    # Collegiate Gothic and Tudor in brick.
    "1879 Hall": RED_GOTHIC,
    "Jones Hall": RED_GOTHIC,
    "Frist Campus Center": ("gothic", "redbrick", "limestone", "slate", 3.6),
    "Green Hall": RED_GOTHIC,
    "Eric and Wendy Schmidt Hall": ("gothic", "redbrick", "limestone", "slate", 3.6),
    "Eno Hall": RED_GOTHIC,
    "Aaron Burr Hall": ("gothic", "redbrick", "brownstone", "slate", 3.0),
    "Princeton University Press": RED_GOTHIC,
    "Campus Club": RED_GOTHIC,
    # Georgian and Colonial Revival.
    "185 Nassau Street": ("georgian", "redbrick", "limestone", "slate", 3.2),
    "Forbes College": ("georgian", "redbrick", "white", "slate", 3.0),
    "Colonial Club": ("georgian", "white", "white", "slate", 3.0),
    "Bobst Hall": ("georgian", "redbrick", "limestone", "slate", 3.0),
    "Carl A. Fields Center": ("georgian", "stucco", "limestone", "slate", 3.0),
    "Center for Statistics and Machine Learning": ("georgian", "redbrick", "limestone", "slate", 3.0),
    "Center for Jewish Life": ("brick", "redbrick", "limestone", "slate", 3.4),
    # Modern brick.
    "Corwin Hall": RED_MODERN,
    "Bendheim Hall": RED_MODERN,
    "w40718029": RED_MODERN,  # Fisher Hall, economics
    "Wallace Hall": RED_MODERN,
    "Hoyt Lab": RED_MODERN,
    "Bowen Hall": RED_MODERN,
    "Computer Science Building": RED_MODERN,
    "Schultz Laboratory": RED_MODERN,
    "Moffett Laboratory": RED_MODERN,
    "Scully Hall": ("brick", "redbrick", "limestone", "flat", 3.4),
    "Lewis Thomas Laboratory": ("brick", "orangebrick", "limestone", "flat", 3.4),
    "Wu Hall": ("brick", "orangebrick", "limestone", "flat", 3.4),
    "Architecture School": ("brick", "brownbrick", "concrete", "flat", 3.6),
    "Bloomberg Hall": BROWN_MODERN,
    "Feinberg Hall": ("brick", "brownbrick", "limestone", "slate", 3.2),
    "New Graduate College": BROWN_MODERN,
    "Caldwell Field House": ("brick", "brownbrick", "concrete", "flat", 5),
    "200 Elm": BROWN_MODERN,
    "Chilled Water Plant": ("brick", "brownbrick", "concrete", "flat", 5),
    "Cogeneration Plant": ("brick", "brownbrick", "concrete", "flat", 5),
    "MacMillan": ("brick", "brownbrick", "concrete", "flat", 5),
    "MacMillan Annex": ("brick", "brownbrick", "concrete", "flat", 5),
    "Mudd Library": ("brick", "buffbrick", "limestone", "flat", 4.5),
    "Garden Theater": ("brick", "buffbrick", "limestone", "flat", 4.0),
    "Woolworth Hall": ("brick", "argillite", "limestone", "flat", 3.6),
    "A Wing": E_QUAD,
    "B Wing": E_QUAD,
    "C Wing": E_QUAD,
    "D Wing": E_QUAD,
    "E Wing": E_QUAD,
    "F Wing": E_QUAD,
    "G Wing": E_QUAD,
    "J Wing": E_QUAD,
    "Von Neumann Lab": E_QUAD,
    "Andlinger Center": ("brick", "greybrick", "greybrick", "flat", 4.2),
    "Maeder Hall": ("brick", "greybrick", "greybrick", "flat", 4.2),
    # The colleges south of Poe Field, 2022.
    "Addy & Aliya Kanji": GREY_MODERN,
    "Fu": GREY_MODERN,
    "Grousbeck": GREY_MODERN,
    "Hariri": GREY_MODERN,
    "Mannion": GREY_MODERN,
    "Jose Enrique Feliciano Hall": GREY_MODERN,
    "Kwanza Jones": GREY_MODERN,
    "Frist Health Center": GREY_MODERN,
    "Building A": ("brick", "buffbrick", "concrete", "flat", 3.2),
    "Building B": ("brick", "buffbrick", "concrete", "flat", 3.2),
    "Building C": ("brick", "buffbrick", "concrete", "flat", 3.2),
    # Concrete, precast and stone panels.
    "Robertson Hall": ("colonnade", "precast", "precast", "flat", 2.9),
    "Jadwin Hall": ("ribbon", "brownbrick", "concrete", "flat", 6.5),
    "McDonnell Hall": ("ribbon", "brownbrick", "concrete", "flat", 6),
    "Fine Hall": ("precast", "granite", "granite", "flat", 3.2),
    "Peyton Hall": ("precast", "concrete", "concrete", "flat", 3.0),
    "New South": ("precast", "concrete", "concrete", "flat", 3.0),
    "Jadwin Gymnasium": ("precast", "concrete", "concrete", "membrane", 6),
    "DeNunzio Pool": ("ribbon", "concrete", "concrete", "flat", 6),
    "Embodied Computation Lab": ("ribbon", "concrete", "concrete", "flat", 5),
    "Princeton University Art Museum": ("precast", "granite", "granite", "flat", 4.5),
    "Arts Tower": LEWIS_ARTS,
    "Wallace Dance Building and Theater": LEWIS_ARTS,
    "Effron Music Building": LEWIS_ARTS,
    "1": SPELMAN,
    "2": SPELMAN,
    "3": SPELMAN,
    "4": SPELMAN,
    "5": SPELMAN,
    "6": SPELMAN,
    "7": SPELMAN,
    "8": SPELMAN,
    # Glass and metal.
    "Lewis Library": ("ribbon", "orangebrick", "metal", "metalroof", 5),
    "Carl Icahn Laboratory": CURTAIN,
    "Frick Chemistry Laboratory": ("glass", "metal", "metal", "flat", 3.6),
    "Friend Center": CURTAIN,
    "Sherrerd Hall": CURTAIN,
    "Briger Hall": ("glass", "metal", "metal", "flat", 3.6),
    "Commons": ("glass", "metal", "metal", "flat", 3.6),
    "T.I.G.E.R.": CURTAIN,
    "Racquet and Recreation Fieldhouse": ("ribbon", "metal", "metal", "flat", 6),
    "Wawa": ("glass", "darkmetal", "darkmetal", "flat", 3.0),
    "Princeton": ("glass", "darkmetal", "darkmetal", "flat", 3.0),
    # Parking.
    "Prospect Avenue Garage": GARAGE,
    "Lakeside Garage": GARAGE,
    "Theater Drive Garage": GARAGE,
    "Stadium Drive Garage": GARAGE,
    "Meadow Drive Garage": GARAGE,
}

HOMES = {"house", "detached", "residential", "semidetached_house", "terrace", "bungalow"}
UTILITY = {"storage_tank", "shed", "utility", "garage", "stadium", "roof"}


def pitched(b):
    share, slope = b.get("pitch", (0, 0))
    return share >= 0.42 and slope >= 0.2


def apply(buildings, polygon):
    """Give every campus building a style. polygon(b) is its footprint as a shape."""
    campus = [b for b in buildings if b.get("campus")]
    rows = [(b, SCHEDULE.get(b["id"]) or SCHEDULE.get(b["name"])) for b in campus]
    listed = [(polygon(b), b, row) for b, row in rows if row]
    counts = {"scheduled": len(listed), "neighbour": 0, "house": 0, "rule": 0}
    for b, row in rows:
        if row:
            b["style"] = list(row)
            continue
        if b.get("style"):
            # Set where the building was measured, as the stadium's wall is.
            counts["rule"] += 1
            continue
        shape = polygon(b)
        if b.get("kind") in UTILITY:
            counts["rule"] += 1
            continue
        if b.get("kind") in HOMES or (shape.area < 420 and pitched(b) and not b["name"][:1].isalpha()):
            b["style"] = ["house"]
            counts["house"] += 1
            continue
        near = [
            (shape.distance(other), row)
            for other, peer, row in listed
            if pitched(peer) == pitched(b) and row[0] not in ("deck", "colonnade", "classical")
        ]
        distance, row = min(near, key=lambda pair: pair[0], default=(1e9, None))
        if distance <= 90:
            # A wing shares its neighbour's fabric but not its chapel windows.
            b["style"] = list(row[:5])
            counts["neighbour"] += 1
        elif shape.area < 420 and pitched(b):
            b["style"] = ["house"]
            counts["house"] += 1
        else:
            counts["rule"] += 1
    missing = sorted(set(SCHEDULE) - {b["name"] for b in campus} - {b["id"] for b in campus})
    return counts, missing
