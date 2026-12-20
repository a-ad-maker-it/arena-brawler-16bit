// Contratto condiviso degli eventi Socket.io e delle costanti dell'arena.
// Modificando solo i file in shared/, Client e Server restano sincronizzati.

export const WORLD = {
  WIDTH: 800,
  HEIGHT: 450,
  PLAYER_SIZE: 40,       // Hitbox fissa: indipendente da sprite 8-bit o 16-bit!
  PLAYER_HALF: 20,
  BASE_SPEED: 185,       // px/sec
  QUICKSAND_MULT: 0.48,  // rallentamento sulle sabbie mobili
  ATTACK_RANGE: 66,
  ATTACK_DAMAGE: 2,
  ATTACK_COOLDOWN_MS: 650,
  ATTACK_LUNGE: 10,
  BLOCK_HOLD_MS: 140,
  BLOCK_MAX_MS: 1800,      // durata massima parata continua (anti-camper)
  BLOCK_COOLDOWN_MS: 1000, // pausa se si esaurisce la guardia
  PARRY_STUN_MS: 700,      // sbilanciamento per chi attacca contro una parata
  HIT_CHARGE_BONUS: 12,    // +% carica speciale su colpo andato a segno
  PARRY_CHARGE_BONUS: 15,  // +% carica speciale su parata riuscita
  ITEM_RADIUS: 18,
  ITEM_THROW_SPEED: 430,
  ITEM_CHARGED_SPEED: 620,
  ITEM_SPAWN_MS: 6200,
  MAX_GROUND_ITEMS: 3,
  TICK_MS: 50,             // 20 Hz server tick
  SPECIAL_HOLD_MS: 350,
  INVULN_DEFAULT_MS: 5000
};

export const EVENTS = {
  // Client -> Server
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
  SELECT_CHARACTER: 'select_character',
  UPDATE_SETTINGS: 'update_settings',
  START_MATCH: 'start_match',
  RETURN_LOBBY: 'return_lobby',
  PLAYER_INPUT: 'player_input',
  PLAYER_ATTACK: 'player_attack',
  PLAYER_SPECIAL_OR_ITEM: 'player_special_or_item',

  // Server -> Client
  ROOM_STATE: 'room_state',
  GAME_SNAPSHOT: 'game_snapshot',
  COMBAT_EVENT: 'combat_event',
  MATCH_OVER: 'match_over',
  ERROR_MSG: 'error_msg',
  // Presenza online e inviti
  PRESENCE_UPDATE: 'presence:update',
  ONLINE_USERS: 'presence:list',
  SEND_INVITE: 'invite:send',
  RECEIVE_INVITE: 'invite:receive',
  RESPOND_INVITE: 'invite:respond',
  INVITE_FEEDBACK: 'invite:feedback',
};

export const MODES = {
  DUEL: '1v1',
  FFA: 'ffa7'
};