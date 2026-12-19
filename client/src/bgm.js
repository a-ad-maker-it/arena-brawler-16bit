const STORAGE_KEY = 'arena_bgm_muted';

class BgmManager {
  constructor() {
    this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    this.currentTrack = null;
    this.pendingTrack = null;

    this.tracks = {
      intro: new Audio('/audio/03_Rock_Anthem_Heavy_Intro.wav'),
      menu: new Audio('/audio/02_Rock_Anthem_Pop_Punk.wav')
    };

    for (const audio of Object.values(this.tracks)) {
      audio.preload = 'auto';
    }

    this.tracks.intro.loop = false;
    this.tracks.intro.volume = 0.55;
    this.tracks.menu.loop = true;
    this.tracks.menu.volume = 0.35;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(mute) {
    this.muted = Boolean(mute);
    localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    if (this.muted) {
      this._pauseAll();
    } else if (this.currentTrack) {
      this._playTrack(this.currentTrack);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlockAndPlayPending() {
    if (!this.muted && this.pendingTrack) {
      const name = this.pendingTrack;
      this.pendingTrack = null;
      this._playTrack(name);
    }
  }

  playIntro() {
    this.currentTrack = 'intro';
    this._stopOther('intro');
    if (this.muted) return;
    this._playTrack('intro');
  }

  playMenu() {
    this.currentTrack = 'menu';
    this._stopOther('menu');
    if (this.muted) return;
    this._playTrack('menu');
  }

  stopAll() {
    this.currentTrack = null;
    this.pendingTrack = null;
    this._pauseAll();
  }

  _stopOther(keep) {
    for (const [name, audio] of Object.entries(this.tracks)) {
      if (name !== keep) {
        audio.pause();
        audio.currentTime = 0;
      }
    }
  }

  _pauseAll() {
    for (const audio of Object.values(this.tracks)) {
      audio.pause();
    }
  }

  _playTrack(name) {
    const audio = this.tracks[name];
    if (!audio) return;
    audio.play().then(() => {
      this.pendingTrack = null;
    }).catch(() => {
      this.pendingTrack = name;
    });
  }
}

export const bgm = new BgmManager();