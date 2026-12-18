# 16-bit Beat-'em-up Sprite Sheet Pipeline (Phaser 3)

Pipeline locale in **Python + Pillow** (con supporto opzionale automatico a `rembg`) per trasformare una cartella di foto di persone in **sprite sheet 16-bit** (`48x48` o `32x32` px per frame, pixel art nitida con alpha binario 0/255 e zero antialiasing) pronti per un picchiaduro orizzontale in **Phaser 3**.

## Caratteristiche
- **Analisi foto + palette 16-bit**: rimozione sfondo automatica (`rembg` se installato, altrimenti segmentazione pure-PIL), estrazione automatica di carnagione, capelli, barba e maglia con rampe 16-bit hue-shifted (`highlight / base / shadow / outline`).
- **Tratti distintivi coerenti su tutti i frame**:
  - `build` / `corporatura`: `slim`, `average`, `athletic`, `stocky`, `heavy` (anche sinonimi in italiano: `esile`, `media`, `atletico`, `robusto`, `pesante`)
  - `hair` / `capelli`: `short`, `long`, `spiky`, `curly`, `bald`, `ponytail`, `mohawk`, `afro`, `bob`
  - `beard` / `barba`: `none`, `stubble`, `short`, `full`, `goatee`, `mustache`
  - `glasses` / `occhiali`: `none`, `square`, `round`, `sunglasses`, `visor`
  - `tattoos` / `tatuaggi`: `right_arm`, `left_arm`, `both_arms`, `forearm`, `neck`, `chest`, `face` (si muovono coerentemente con braccia e pose)
  - `head_mode`: `hybrid` (default, combina shading quantizzato dalla foto + tratti pixel art nitidi), `pixel_art` (100% stilizzato 16-bit), `photo_head` (testa dalla foto quantizzata su corpo 16-bit animato)
- **4 stati coerenti su sfondo trasparente** (7 frame orizzontali per personaggio):
  - `<id>_idle` (2 frame)
  - `<id>_walk` (2 frame)
  - `<id>_attack` (2 frame, caricamento + colpo in avanti)
  - `<id>_block` (1 frame, guardia/parata)
- **Export Phaser 3 + Variante Silhouette Scura**:
  - `<id>.png` + `<id>.json` (Phaser 3 JSONHash Atlas + dizionario `animations`)
  - `<id>_silhouette.png` + `<id>_silhouette.json` (silhouette scura pixel-perfect per effetti di impatto, hit-stop e K.O.)
  - `<id>_preview_4x.png` (contact sheet 4x nearest-neighbor per controllo visivo immediato)
  - `phaser_animations.json` (caricabile direttamente con `this.load.animation(...)`)
  - `manifest.json`

## Uso rapido

```powershell
cd sprite-pipeline

# 1. Metti le foto (.png/.jpg/.webp) in input/ e aggiorna input/roster.json
#    (puoi anche mettere un file <id>.json accanto a <id>.jpg)

# 2. Genera sprite sheet 48x48 (default)
.\.venv\Scripts\python.exe generate_sprites.py --input input --output output --size 48

# 3. Oppure genera versione compatta 32x32
.\.venv\Scripts\python.exe generate_sprites.py --input input --output output_32 --size 32
```

### Opzioni CLI principali
- `--size 48 | 32`: dimensione nativa dei frame (rig dedicati per entrambe le risoluzioni, nessun downscaling sfocato).
- `--head-mode hybrid | pixel_art | photo_head`: modalità rendering del volto.
- `--silhouette-style rimmed | flat` e `--silhouette-color #120f1c`: stile della silhouette scura per K.O./impatto.
- `--no-preview`: salta i file `*_preview_4x.png`.
- `--no-rembg`: forza il segmentatore pure-PIL anche se `rembg` è installato.

## Integrazione in Phaser 3
Vedi [phaser_loader_example.js](phaser_loader_example.js) per il caricamento completo di atlas, animazioni (`<id>_idle`, `<id>_walk`, `<id>_attack`, `<id>_block`) ed effetto impatto/K.O. con `<id>_silhouette`.

## Anteprima interattiva locale
```powershell
cd sprite-pipeline
.\.venv\Scripts\python.exe -m http.server 8000
# Apri http://localhost:8000/preview.html
```
