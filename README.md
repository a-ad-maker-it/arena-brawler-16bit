# Arena Brawler 8-Bit (pronto per l'upgrade a 16-Bit)

Prototipo giocabile del picchiaduro ad arena mobile/browser per i **7 amici**:
Sasha, Stefano, Giovi, Fede, Mattia, Garo e Alessandro.

## Avvio Rapido in Locale (Windows PowerShell / VS Code)

1. Estrai questa cartella fuori da OneDrive, ad esempio: `C:\Progetti\arena-brawler-16bit`
2. Apri la cartella in **VS Code** e apri il terminale (`Ctrl + ò` oppure `Terminal > New Terminal`)
3. Installa le dipendenze una sola volta:
   ```powershell
   npm install
   ```
4. Avvia client (Vite + Phaser 3) e server multiplayer (Node + Socket.io) insieme:
   ```powershell
   npm run dev
   ```
5. Apri nel browser del PC: `http://localhost:5173`

## Test dal Telefono in Wi-Fi

Con PC e smartphone sulla stessa rete Wi-Fi:
1. Nel terminale guarda l'indirizzo **`Network:`** stampato da Vite (es. `http://192.168.1.45:5173`).
2. Apri quell'indirizzo su Chrome/Safari dal telefono e ruotalo in **orizzontale**.
3. Se Windows Firewall chiede conferma per Node.js su rete privata, clicca **Consenti**.

## Struttura per Lavorare in Parallelo (3 Branch Git)

| Binario | Cartella | Branch consigliato | Cosa puoi modificare |
| :--- | :--- | :--- | :--- |
| **Client & Touch** | `client/` | `feat/client-core` | Pad virtuale, animazioni, suoni, effetti grafici, HUD |
| **Server Multiplayer** | `server/` | `feat/multiplayer` | Lobby, stanze, bilanciamento sync, lag compensation |
| **Personaggi & Contenuti** | `shared/` + `client/src/sprites.js` | `feat/art-and-data` | Sprite 8-bit/16-bit, mosse speciali, oggetti variabili, arene |

## Come migliorare gli sprite oggi e passare al 16-Bit domani

- Oggi ogni personaggio è definito in `client/src/sprites.js` come matrice `16×16` con 4 stati (`idle`, `walk`, `attack`, `block`).
- La hitbox fisica (`shared/protocol.js` -> `PLAYER_SIZE: 40`) è separata dalla grafica.
- Quando avrai sprite **16-bit** `32×32` PNG, ti basterà caricarli con le stesse chiavi (`${id}_idle`, `${id}_walk`, `${id}_attack`, `${id}_block`) e cambiare `setScale(3)` in `setScale(1.5)` dentro `client/src/scenes/ArenaScene.js`.

## Comandi

- **Smartphone (Landscape):**
  - Lato sinistro: **Pad virtuale**
  - Pulsante rosso **ATT/PAR**: tocco rapido = colpo (1 danno + avvicinamento); tieni premuto = parata
  - Pulsante blu/arancio **SPEC/OGG**: tocco = usa oggetto o speciale; tieni premuto = lancio potenziato
- **Tastiera PC:** `WASD`/Frecce per muoverti • `Spazio`/`J` tap attacca / hold parata • `K`/`E` oggetto o speciale
