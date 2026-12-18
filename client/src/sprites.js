// Grafica 8-bit (16x16) generata via codice.
// Per passare al 16-bit (32x32 PNG), carica gli sprite sheet in Phaser mantenendo
// le stesse chiavi: `${id}_idle`, `${id}_walk`, `${id}_attack`, `${id}_block`.

export const CHARACTERS_ART = {
  "sasha": {
    "palette": {
      "O": "#18141c",
      "H": "#2b211d",
      "h": "#4e3b33",
      "S": "#efc09a",
      "s": "#cf946a",
      "E": "#111118",
      "B": "#211713",
      "T": "#c92a2a",
      "t": "#941c1c",
      "K": "#223344",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#2f3542",
      "F": "#4a3228"
    },
    "idle": [
      "................",
      "....OOOOOOOO....",
      "...OHHHhhHHHO...",
      "...OHHHHHHHHO...",
      "...OSSSSSSSSO...",
      "...OSESSSSESO...",
      "...OBBBBBBBBO...",
      "..OOBBBBBBBBOO..",
      ".OTTOBBBBBBOTTO.",
      ".OSSOTTTTTTOSSO.",
      ".OSSOTTTTTTOSSO.",
      ".OssOttttttOssO.",
      "..OOOPPPPPPOOO..",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ],
    "walk": [
      "................",
      "....OOOOOOOO....",
      "...OHHHhhHHHO...",
      "...OHHHHHHHHO...",
      "...OSSSSSSSSO...",
      "...OSESSSSESO...",
      "...OBBBBBBBBO...",
      "..OOBBBBBBBBOO..",
      ".OTTOBBBBBBOTTO.",
      ".OSSOTTTTTTOSSO.",
      ".OssOTTTTTTOssO.",
      "..OOOttttttOOO..",
      "..OPPPPPPPPPPO..",
      "..OPPP....PPPO..",
      "..OFFF....FFFO..",
      "................"
    ],
    "attack": [
      "................",
      "....OOOOOOOO....",
      "...OHHHhhHHHO...",
      "...OHHHHHHHHO...",
      "...OSSSSSSSSO...",
      "...OSESSSSESO...",
      "...OBBBBBBBBO...",
      "..OOBBBBBBBBOO..",
      ".OTTOBBBBBBOTOO.",
      ".OSSOTTTTTTTSSSO",
      ".OSSOTTTTTTTOOOO",
      ".OssOttttttO....",
      "..OOOPPPPPPOOO..",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ],
    "block": [
      "................",
      "....OOOOOOOO....",
      "...OHHHhhHHHO...",
      "...OHHHHHHHHO...",
      "...OSSSSSSSSO...",
      "...OSESSSSESO...",
      "...OBBBBBBBBO...",
      "...OBBBBBBBBO...",
      "..OOTBBBBBBTOO..",
      "..OOTTTSSSTTTO..",
      "..OOTTTsssTTTO..",
      "...OOttttttOO...",
      "...OPPPPPPPPO...",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ]
  },
  "stefano": {
    "palette": {
      "O": "#18141c",
      "H": "#4e342e",
      "h": "#7d584d",
      "S": "#f1c29b",
      "s": "#b87a52",
      "E": "#111118",
      "B": "#5d4037",
      "T": "#2f9e44",
      "t": "#1e6e2e",
      "K": "#223344",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#2f3e46",
      "F": "#f1f3f5"
    },
    "idle": [
      "...OOOOOOOOOO...",
      "..OHHhHHHHhHHO..",
      ".OHhHHHHHHHHhHO.",
      ".OHHHHHHHHHHHHO.",
      ".OHHSSSSSSSSHO..",
      "..OHSSSESSESO...",
      "..OHSSSSSssSOO..",
      "...OSSSSSSsSOO..",
      "...OSSSSssSSOO..",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOSSO..",
      "..OSSOTTTTOssO..",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "walk": [
      "...OOOOOOOOOO...",
      "..OHHhHHHHhHHO..",
      ".OHhHHHHHHHHhHO.",
      ".OHHHHHHHHHHHHO.",
      ".OHHSSSSSSSSHO..",
      "..OHSSSESSESO...",
      "..OHSSSSSssSOO..",
      "...OSSSSSSsSOO..",
      "...OSSSSssSSOO..",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOssO..",
      "...OOOttttOOO...",
      "...OPPPPPPPPO...",
      "...OPP....PPO...",
      "...OFF....FFO...",
      "................"
    ],
    "attack": [
      "...OOOOOOOOOO...",
      "..OHHhHHHHhHHO..",
      ".OHhHHHHHHHHhHO.",
      ".OHHHHHHHHHHHHO.",
      ".OHHSSSSSSSSHO..",
      "..OHSSSESSESO...",
      "..OHSSSSSssSOO..",
      "...OSSSSSSsSOO..",
      "...OSSSSssSSOO..",
      "...OTTTTTTTTOO..",
      "..OTTOTTTTTTSSSO",
      "..OSSOttttOOOOO.",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "block": [
      "...OOOOOOOOOO...",
      "..OHHhHHHHhHHO..",
      ".OHhHHHHHHHHhHO.",
      ".OHHHHHHHHHHHHO.",
      ".OHHSSSSSSSSHO..",
      "..OHSSSESSESO...",
      "..OHSSSSSssSOO..",
      "...OSSSSSSsSOO..",
      "...OSSSSssSSOO..",
      "....OTTTTTTTO...",
      "...OOTTSSSTTO...",
      "...OOTTsssTTO...",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ]
  },
  "giovi": {
    "palette": {
      "O": "#18141c",
      "H": "#5c3d2e",
      "h": "#c9a059",
      "S": "#f2c9a0",
      "s": "#d19c70",
      "E": "#111118",
      "B": "#4a3222",
      "T": "#1971c2",
      "t": "#114d85",
      "K": "#223344",
      "G": "#1a1f29",
      "g": "#d8f5fc",
      "P": "#343a40",
      "F": "#e9ecef"
    },
    "idle": [
      "...OOO....OOO...",
      "..OhHHhhhhHHhO..",
      "..OHhO....OhHO..",
      "..OHHHHHHHHHHO..",
      "...OGGGSSGGGO...",
      "..OGgEgGGgEgGO..",
      "..OGgggGGgggGO..",
      "...OGGGSSGGGO...",
      "...OSSSSSSSSO...",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOSSO..",
      "..OSSOTTTTOssO..",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "walk": [
      "...OOO....OOO...",
      "..OhHHhhhhHHhO..",
      "..OHhO....OhHO..",
      "..OHHHHHHHHHHO..",
      "...OGGGSSGGGO...",
      "..OGgEgGGgEgGO..",
      "..OGgggGGgggGO..",
      "...OGGGSSGGGO...",
      "...OSSSSSSSSO...",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOssO..",
      "...OOOttttOOO...",
      "...OPPPPPPPPO...",
      "...OPP....PPO...",
      "...OFF....FFO...",
      "................"
    ],
    "attack": [
      "...OOO....OOO...",
      "..OhHHhhhhHHhO..",
      "..OHhO....OhHO..",
      "..OHHHHHHHHHHO..",
      "...OGGGSSGGGO...",
      "..OGgEgGGgEgGO..",
      "..OGgggGGgggGO..",
      "...OGGGSSGGGO...",
      "...OSSSSSSSSO...",
      "...OTTTTTTTTOO..",
      "..OTTOTTTTTTSSSO",
      "..OSSOttttOOOOO.",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "block": [
      "...OOO....OOO...",
      "..OhHHhhhhHHhO..",
      "..OHhO....OhHO..",
      "..OHHHHHHHHHHO..",
      "...OGGGSSGGGO...",
      "..OGgEgGGgEgGO..",
      "..OGgggGGgggGO..",
      "...OGGGSSGGGO...",
      "...OSSSSSSSSO...",
      "....OTTTTTTTO...",
      "...OOTTSSSTTO...",
      "...OOTTsssTTO...",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ]
  },
  "fede": {
    "palette": {
      "O": "#18141c",
      "H": "#1c1818",
      "h": "#3a3232",
      "S": "#be8252",
      "s": "#98613a",
      "E": "#111118",
      "B": "#1c1818",
      "T": "#d9480f",
      "t": "#9e3106",
      "K": "#1a2b36",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#2b2d42",
      "F": "#f8f9fa"
    },
    "idle": [
      "................",
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      "...OOsSSSSsOO...",
      "..OOSOTTTTOOSO..",
      ".OSKSOTTTTOSKSO.",
      ".OSSKOTTTTOKSSO.",
      ".OSsOOTTTTOSsSO.",
      "..OOOPPPPPPOOO..",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ],
    "walk": [
      "................",
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      "...OOsSSSSsOO...",
      "..OOSOTTTTOOSO..",
      ".OSKSOTTTTOSKSO.",
      ".OsSOOTTTTOssSO.",
      "..OOOttttttOOO..",
      "..OPPPPPPPPPPO..",
      "..OPPP....PPPO..",
      "..OFFF....FFFO..",
      "................"
    ],
    "attack": [
      "................",
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      "...OOsSSSSsOO...",
      "..OOSOTTTTOOOOO.",
      ".OSKSOTTTTSSKSSO",
      ".OSSKOTTTTOOOOO.",
      ".OSsOOttttO.....",
      "..OOOPPPPPPOOO..",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ],
    "block": [
      "................",
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      "...OOsSSSSsOO...",
      "...OOTTTTTTOO...",
      "..OSKSSKSKSSKO..",
      "..OSsSKssKssSO..",
      "...OOttttttOO...",
      "...OPPPPPPPPO...",
      "...OPPP..PPPO...",
      "...OPPP..PPPO...",
      "...OFFF..FFFO..."
    ]
  },
  "mattia": {
    "palette": {
      "O": "#18141c",
      "H": "#3e2723",
      "h": "#6d4c41",
      "S": "#f6d2b6",
      "s": "#d6a481",
      "E": "#111118",
      "B": "#4e342e",
      "T": "#7048e8",
      "t": "#4f2eb5",
      "K": "#1f3a47",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#2b2f36",
      "F": "#dee2e6"
    },
    "idle": [
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OsSSsO.....",
      "...OOTTTTTTOO...",
      "..OSKOTTTTOKSO..",
      "..OSSOTTTTOSSO..",
      "..OsSOTTTTOSsO..",
      "...OOOttttOOO...",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "walk": [
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OsSSsO.....",
      "...OOTTTTTTOO...",
      "..OSKOTTTTOKSO..",
      "..OsSOTTTTOssO..",
      "...OOOttttOOO...",
      "...OPPPPPPPPO...",
      "...OPP....PPO...",
      "...OPP....PPO...",
      "...OFF....FFO...",
      "................"
    ],
    "attack": [
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OsSSsO.....",
      "...OOTTTTTTOOO..",
      "..OSKOTTTTSKSSSO",
      "..OSSOTTTTOOOOO.",
      "..OsSOTTTTO.....",
      "...OOOttttO.....",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "block": [
      ".....OOOOOO.....",
      "....OHHhhHHO....",
      "....OHHHHHHO....",
      "....OSSSSSSO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OsSSsO.....",
      "....OTTTTTTO....",
      "...OSKSKSKSKO...",
      "...OsSSKssSsO...",
      "....OOttttOO....",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ]
  },
  "garo": {
    "palette": {
      "O": "#18141c",
      "H": "#181822",
      "h": "#3a3a4c",
      "S": "#edc29c",
      "s": "#cf9d74",
      "E": "#111118",
      "B": "#46424a",
      "T": "#0b7285",
      "t": "#08505e",
      "K": "#223344",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#343a40",
      "F": "#f1f3f5"
    },
    "idle": [
      "....OOOOOOOO....",
      "..OOHhHHHHhHOO..",
      ".OHhHHhHHhHHhHO.",
      ".OHHHHHHHHHHHHO.",
      "..OHOSSSSSSOHO..",
      "..OOOSESSESOOO..",
      "...OSSSSSSSSO...",
      "...OOSBSBSBOO...",
      "....OOBSSBOO....",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOSSO..",
      "..OSSOTTTTOssO..",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "walk": [
      "....OOOOOOOO....",
      "..OOHhHHHHhHOO..",
      ".OHhHHhHHhHHhHO.",
      ".OHHHHHHHHHHHHO.",
      "..OHOSSSSSSOHO..",
      "..OOOSESSESOOO..",
      "...OSSSSSSSSO...",
      "...OOSBSBSBOO...",
      "....OOBSSBOO....",
      "...OTTTTTTTTO...",
      "..OTTOTTTTOssO..",
      "...OOOttttOOO...",
      "...OPPPPPPPPO...",
      "...OPP....PPO...",
      "...OFF....FFO...",
      "................"
    ],
    "attack": [
      "....OOOOOOOO....",
      "..OOHhHHHHhHOO..",
      ".OHhHHhHHhHHhHO.",
      ".OHHHHHHHHHHHHO.",
      "..OHOSSSSSSOHO..",
      "..OOOSESSESOOO..",
      "...OSSSSSSSSO...",
      "...OOSBSBSBOO...",
      "....OOBSSBOO....",
      "...OTTTTTTTTOO..",
      "..OTTOTTTTTTSSSO",
      "..OSSOttttOOOOO.",
      "...OOOPPPPOOO...",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "block": [
      "....OOOOOOOO....",
      "..OOHhHHHHhHOO..",
      ".OHhHHhHHhHHhHO.",
      ".OHHHHHHHHHHHHO.",
      "..OHOSSSSSSOHO..",
      "..OOOSESSESOOO..",
      "...OSSSSSSSSO...",
      "...OOSBSBSBOO...",
      "....OOBSSBOO....",
      "....OTTTTTTTO...",
      "...OOTTSSSTTO...",
      "...OOTTsssTTO...",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ]
  },
  "alessandro": {
    "palette": {
      "O": "#18141c",
      "H": "#cfd8e3",
      "h": "#ffffff",
      "S": "#f4ccb0",
      "s": "#d4a585",
      "E": "#111118",
      "B": "#9aa4b0",
      "T": "#c2255c",
      "t": "#8d1841",
      "K": "#223344",
      "G": "#111118",
      "g": "#a5f3fc",
      "P": "#2b303a",
      "F": "#f8f9fa"
    },
    "idle": [
      ".....OOOOOO.....",
      "....OhhhhhhO....",
      "....OHHhHHHO....",
      "....OHSSSSHO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OSBSBO.....",
      "....OTTTTTTO....",
      "...OOTTTTTTOO...",
      "...OSOTTTTOSO...",
      "...OsOTTTTOSO...",
      "....OOttttOO....",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "walk": [
      ".....OOOOOO.....",
      "....OhhhhhhO....",
      "....OHHhHHHO....",
      "....OHSSSSHO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OSBSBO.....",
      "....OTTTTTTO....",
      "...OOTTTTTTOO...",
      "...OsOTTTTOSO...",
      "....OOttttOO....",
      "....OPPPPPPO....",
      "...OPP....PPO...",
      "...OPP....PPO...",
      "...OFF....FFO...",
      "................"
    ],
    "attack": [
      ".....OOOOOO.....",
      "....OhhhhhhO....",
      "....OHHhHHHO....",
      "....OHSSSSHO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OSBSBO.....",
      "....OTTTTTTO....",
      "...OOTTTTTTOOO..",
      "...OSOTTTTTSSSO.",
      "...OsOTTTTOOOOO.",
      "....OOttttO.....",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ],
    "block": [
      ".....OOOOOO.....",
      "....OhhhhhhO....",
      "....OHHhHHHO....",
      "....OHSSSSHO....",
      "....OSESSESO....",
      "....OSSSSSSO....",
      ".....OSBSBO.....",
      "....OTTTTTTO....",
      "....OTTSSSTTO...",
      "....OTTsssTTO...",
      "....OOttttOO....",
      "....OPPPPPPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OPP..PPO....",
      "....OFF..FFO...."
    ]
  }
};

export const ITEMS_ART = {
  "hamburger": {
    "palette": {
      "O": "#221811",
      "B": "#e8a848",
      "b": "#c87d28",
      "L": "#40c057",
      "C": "#ffd43b",
      "M": "#7a3b1f"
    },
    "pixels": [
      "................",
      "................",
      "....OOOOOOOO....",
      "..OOBBBBBBBBOO..",
      ".OBBBBBbBBBBbBO.",
      ".OBBBBBBBBBBBBO.",
      "..OOOOOOOOOOOO..",
      ".OLLLCLCCLCLLLO.",
      ".OMMMMMMMMMMMMO.",
      "..OOOOOOOOOOOO..",
      ".ObbbbbbbbbbbbO.",
      "..OOOOOOOOOOOO..",
      "................",
      "................",
      "................",
      "................"
    ]
  },
  "caffe": {
    "palette": {
      "O": "#1a1414",
      "W": "#f1f3f5",
      "w": "#ced4da",
      "C": "#5c3d2e",
      "S": "#dbe4ee"
    },
    "pixels": [
      ".....S...S......",
      "....S...S.......",
      ".....S...S......",
      "................",
      "..OOOOOOOOOO....",
      "..OCCCCCWCCOOO..",
      "..OWWWWWWWWOwO..",
      "..OWWWWWWWWO.O..",
      "..OWWWWWWWWO.O..",
      "..OWWWWWWWWOwO..",
      "..OwwwwwwwwOOO..",
      "...OOOOOOOO.....",
      ".OOOOOOOOOOOO...",
      "..OwwwwwwwwO....",
      "...OOOOOOOO.....",
      "................"
    ]
  },
  "birra": {
    "palette": {
      "O": "#1d1510",
      "F": "#ffffff",
      "f": "#e9ecef",
      "G": "#f59f00",
      "g": "#d97706",
      "H": "#ffe066"
    },
    "pixels": [
      "...OOOOOOOO.....",
      "..OFFFFFFFfO....",
      "..OFFFFFFFFOOO..",
      "..OGGGGGGGGOHO..",
      "..OGHGGGGgGO.O..",
      "..OGHGGGGgGO.O..",
      "..OGGGGGGGGO.O..",
      "..OGGGGGGGGOHO..",
      "..OGgGGGGgGOOO..",
      "..OggggggggO....",
      "..OOOOOOOOOO....",
      "................",
      "................",
      "................",
      "................",
      "................"
    ]
  },
  "ciabatta": {
    "palette": {
      "O": "#141c24",
      "S": "#f4d38c",
      "s": "#b07d3b",
      "B": "#1c7ed6",
      "b": "#1864ab",
      "W": "#d0ebff"
    },
    "pixels": [
      "................",
      ".....OOOOOO.....",
      "....OSSSSSSO....",
      "...OSSSSSSSSO...",
      "...OSSBBBBSSO...",
      "....OSBWWBBSO...",
      "....OSBBBBbSO...",
      "....OSSSSSSSO...",
      ".....OSSSSsO....",
      ".....OSSSSsO....",
      "......OsssO.....",
      "......OOOOO.....",
      "................",
      "................",
      "................",
      "................"
    ]
  },
  "scarpe": {
    "palette": {
      "O": "#18141c",
      "W": "#f8f9fa",
      "w": "#ced4da",
      "R": "#fa5252",
      "r": "#c92a2a",
      "L": "#ffd43b"
    },
    "pixels": [
      "................",
      "................",
      "................",
      "......OOOOO.....",
      ".....ORLLRRO....",
      "....ORRLRRRRO...",
      "...ORRLLRRRRRO..",
      "..ORRRRRRRRRRRO.",
      ".OOWWWWWWWWWWWWO",
      ".OWWWWWWWWWWWWWO",
      ".OrrrrwwwwrrrrrO",
      "..OOOOOOOOOOOOOO",
      "................",
      "................",
      "................",
      "................"
    ]
  },
  "peperoncino": {
    "palette": {
      "O": "#1a1414",
      "G": "#2f9e44",
      "R": "#e03131",
      "r": "#a61e1e",
      "H": "#ff8787"
    },
    "pixels": [
      ".........OO.....",
      "........OGGO....",
      ".......OGGO.....",
      "......OOOOOO....",
      ".....ORHRRRRO...",
      "....ORHRRRRRrO..",
      "...ORRRRRRRrO...",
      "..ORRRRRRRrO....",
      "..ORRRRRrrO.....",
      "...ORrrrOO......",
      "...OrrOO........",
      "....OO..........",
      "................",
      "................",
      "................",
      "................"
    ]
  }
};

const SPRITE_16BIT_BASE = '/sprites/16bit';
const ANIM_DEFS_16BIT = [
  { state: 'idle', count: 2, frameRate: 4, repeat: -1 },
  { state: 'walk', count: 2, frameRate: 8, repeat: -1 },
  { state: 'attack', count: 2, frameRate: 12, repeat: 0 },
  { state: 'block', count: 1, frameRate: 6, repeat: 0 }
];
const _thumb16BitCache = new Map();

export function preload16BitSprites(scene, charIds) {
  for (const id of charIds) {
    if (!scene.textures.exists(id)) {
      scene.load.atlas(id, `${SPRITE_16BIT_BASE}/${id}.png`, `${SPRITE_16BIT_BASE}/${id}.json`);
    }
    const silKey = `${id}_silhouette`;
    if (!scene.textures.exists(silKey)) {
      scene.load.atlas(silKey, `${SPRITE_16BIT_BASE}/${silKey}.png`, `${SPRITE_16BIT_BASE}/${silKey}.json`);
    }
  }
}

export function has16BitSprite(scene, charId) {
  return scene.textures.exists(charId) && scene.textures.get(charId).has(`${charId}_idle_0`);
}

export function register16BitAnimations(scene, charIds) {
  for (const id of charIds) {
    if (has16BitSprite(scene, id)) {
      for (const def of ANIM_DEFS_16BIT) {
        const key = `${id}_${def.state}`;
        if (scene.anims.exists(key)) continue;
        const frames = [];
        for (let i = 0; i < def.count; i++) {
          frames.push({ key: id, frame: `${id}_${def.state}_${i}` });
        }
        scene.anims.create({
          key,
          frames,
          frameRate: def.frameRate,
          repeat: def.repeat
        });
      }
    }

    const silKey = `${id}_silhouette`;
    if (scene.textures.exists(silKey) && scene.textures.get(silKey).has(`${silKey}_idle_0`)) {
      for (const def of ANIM_DEFS_16BIT) {
        const key = `${silKey}_${def.state}`;
        if (scene.anims.exists(key)) continue;
        const frames = [];
        for (let i = 0; i < def.count; i++) {
          frames.push({ key: silKey, frame: `${silKey}_${def.state}_${i}` });
        }
        scene.anims.create({
          key,
          frames,
          frameRate: def.frameRate,
          repeat: def.repeat
        });
      }
    }
  }
}

export function registerAllTextures(scene) {
  for (const [charId, data] of Object.entries(CHARACTERS_ART)) {
    for (const anim of ['idle', 'walk', 'attack', 'block']) {
      const key = `${charId}_${anim}`;
      if (scene.textures.exists(key)) continue;
      createPixelTexture(scene, key, data[anim], data.palette);
    }
  }
  for (const [itemId, data] of Object.entries(ITEMS_ART)) {
    const key = `item_${itemId}`;
    if (scene.textures.exists(key)) continue;
    createPixelTexture(scene, key, data.pixels, data.palette);
  }
}

function createPixelTexture(scene, key, rows, palette) {
  const h = rows.length;
  const w = rows[0].length;
  const tex = scene.textures.createCanvas(key, w, h);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.' || !palette[ch]) continue;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  tex.refresh();
}

function draw8BitFallbackThumbnail(canvas, charId, scale = 3) {
  const data = CHARACTERS_ART[charId];
  if (!data) return;
  canvas.width = 16 * scale;
  canvas.height = 16 * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const rows = data.idle;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ch = rows[y][x];
      if (ch === '.' || !data.palette[ch]) continue;
      ctx.fillStyle = data.palette[ch];
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
}

function draw16BitIdleFrame(canvas, img) {
  const frameSize = img.naturalHeight || 48;
  canvas.width = frameSize;
  canvas.height = frameSize;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, frameSize, frameSize);
  ctx.drawImage(img, 0, 0, frameSize, frameSize, 0, 0, frameSize, frameSize);
}

export function renderCharacterThumbnail(canvas, charId, scale = 3) {
  // Draw instant fallback first, then replace with crisp 16-bit idle_0 frame from /sprites/16bit/
  draw8BitFallbackThumbnail(canvas, charId, scale);

  let cached = _thumb16BitCache.get(charId);
  if (!cached) {
    const img = new Image();
    img.src = `${SPRITE_16BIT_BASE}/${charId}.png`;
    cached = { img, loaded: false, failed: false, listeners: [] };
    img.onload = () => {
      cached.loaded = true;
      for (const fn of cached.listeners) fn();
      cached.listeners = [];
    };
    img.onerror = () => {
      cached.failed = true;
      cached.listeners = [];
    };
    _thumb16BitCache.set(charId, cached);
  }

  if (cached.loaded) {
    draw16BitIdleFrame(canvas, cached.img);
  } else if (!cached.failed) {
    cached.listeners.push(() => {
      if (canvas.isConnected) draw16BitIdleFrame(canvas, cached.img);
    });
  }
}