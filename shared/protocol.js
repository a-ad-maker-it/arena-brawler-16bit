// Contratto condiviso degli eventi Socket.io e delle costanti dell'arena.
// Modificando solo i file in shared/, Client e Server restano sincronizzati.

export const WORLD = {
  WIDTH: 800,
  HEIGHT: 450,
  PLAYER_SIZE: 40,       // Hitbox fissa: indipendente da sprite 8-bit o 16-bit!
  PLAYER_HALF: 20,
  BASE_SPEED: 195,       // px/sec
  QUICKSAND_MULT: 0.48,  // rallentamento sulle sabbie mobili
  ATTACK_RANGE: 64,
  ATTACK_DAMAGE: 1,
  ATTACK_COOLDOWN_MS: 280,
  ATTACK_LUNGE: 18,
  ITEM_RADIUS: 18,
  ITEM_THROW_SPEED: 420,
  ITEM_CHARGED_SPEED: 620,
  ITEM_SPAWN_MS: 6500,
  MAX_GROUND_ITEMS: 3,
  TICK_MS: 50,           // 20 Hz server tick
  BLOCK_HOLD_MS: 140,
  SPECIAL_HOLD_MS: 350,
  INVULN_DEFAULT_MS: 4000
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
  ERROR_MSG: 'error_msg'
};

export const MODES = {
  DUEL: '1v1',
  FFA: 'ffa7'
};
