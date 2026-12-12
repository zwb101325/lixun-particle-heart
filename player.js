const volumeInput = document.querySelector('#volume');
const musicVolumeInput = document.querySelector('#music-volume');
const musicVolumeOutput = document.querySelector('#music-volume-value');
const beatVolumeInput = document.querySelector('#heartbeat-volume');
const beatVolumeOutput = document.querySelector('#heartbeat-volume-value');
const muteButton = document.querySelector('#mute');
const volumeButton = document.querySelector('#volume-button');
const volumePanel = document.querySelector('#volume-panel');
const beatToggle = document.querySelector('#heartbeat');
const beatTone = document.querySelector('#heartbeat-tone');
const beatMessage = document.querySelector('#heartbeat-message');
const musicBank = document.querySelector('#music-bank');
const uploadAudio = document.querySelector('#bgm-upload');
let music = document.querySelector('#bgm');
const trackSelect = document.querySelector('#tracks');
const musicToggle = document.querySelector('#music-enabled');
const playerStatus = document.querySelector('#player-status');
const playButton = document.querySelector('#play');
const sceneButton = document.querySelector('#scene-play');
const uploadInput = document.querySelector('#upload');
const uploadMessage = document.querySelector('#upload-message');

const tracks = new Map([
  ['original', { audio: music }],
  ['alternate', { audio: document.querySelector('#bgm-alternate') }],
  ['falling-you', { audio: document.querySelector('#bgm-falling-you') }],
  ['lost-heartbeat', { audio: document.querySelector('#bgm-lost-heartbeat') }],
]);
let activeTrackId = 'original';
let playRequest = 0;
let playbackRequested = false;
let waitingForGesture = false;
let startingScene = false;
let uploadNumber = 0;

let muted = false;
function applyMusicVolume() {
  music.volume = musicVolumeInput.valueAsNumber / 100 * .38;
  music.muted = muted;
  musicVolumeOutput.value = musicVolumeInput.value + '%';
  volumeInput.value = musicVolumeInput.value;
  volumeInput.setAttribute('aria-valuetext', musicVolumeOutput.value);
  volumeInput.style.setProperty('--level', musicVolumeOutput.value);
}

function applyBeatVolume() {
  setHeartbeatLevel(muted ? 0 : beatVolumeInput.valueAsNumber / 100);
  beatVolumeOutput.value = beatVolumeInput.value + '%';
}

function bindVolumeSlider(input, key, apply) {
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null && saved.trim() && Number.isFinite(Number(saved))) input.value = saved;
  } catch { /* Storage is optional. */ }
  function update() {
    input.setAttribute('aria-valuetext', input.value + '%');
    apply();
  }
  update();
  settingsMenu.addEventListener('settingsreset', update);
  input.addEventListener('input', () => {
    update();
    try { localStorage.setItem(key, input.value); } catch { /* Keep the session level. */ }
  });
}
bindVolumeSlider(musicVolumeInput, 'particle-heart-music-volume', applyMusicVolume);
volumeInput.addEventListener('input', () => {
  musicVolumeInput.value = volumeInput.value;
  musicVolumeInput.dispatchEvent(new Event('input'));
});
bindVolumeSlider(beatVolumeInput, 'particle-heart-effect-volume', applyBeatVolume);
muteButton.addEventListener('click', () => {
  muted = !muted;
  applyMusicVolume();
  applyBeatVolume();
  muteButton.setAttribute('aria-pressed', String(muted));
  muteButton.setAttribute('aria-label', muted ? '取消全部静音' : '全部静音');
  muteButton.dataset.tip = muted ? 'Unmute all' : 'Mute all';
});

function showVolume(open) {
  volumePanel.hidden = !open;
  volumeButton.setAttribute('aria-expanded', String(open));
  volumeButton.dataset.tip = open ? 'Hide BGM volume' : 'BGM volume';
}
volumeButton.addEventListener('click', () => showVolume(volumePanel.hidden));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !volumePanel.hidden) {
    showVolume(false);
    volumeButton.focus();
  }
});
settingsMenu.addEventListener('beforetoggle', event => {
  if (event.newState === 'open') showVolume(false);
});

for (const button of document.querySelectorAll('.controls button[data-tip]')) {
  button.addEventListener('click', () => button.classList.add('tip-dismissed'));
  button.addEventListener('pointerenter', () => button.classList.remove('tip-dismissed'));
  button.addEventListener('focus', () => button.classList.remove('tip-dismissed'));
  button.addEventListener('keydown', event => {
    if (event.key === 'Escape') button.classList.add('tip-dismissed');
  });
}

function showMessage(target, message) {
  target.textContent = message;
  target.hidden = !message;
}

beatToggle.checked = beatToggle.defaultChecked;
musicToggle.checked = musicToggle.defaultChecked;
const toneKey = 'particle-heart-heartbeat-tone';
try {
  const saved = localStorage.getItem(toneKey);
  const tone = saved === 'rustle' || saved === 'shaker-2' ? 'shaker' : saved;
  if (Array.from(beatTone.options).some(option => option.value === tone)) beatTone.value = tone;
} catch { /* Use the default tone without storage. */ }

function updateHeartbeat() {
  showMessage(beatMessage, '');
  const tone = beatTone.value;
  if (!beatToggle.checked || scenePausedAt !== null) {
    disableHeartbeat();
    return;
  }
  enableHeartbeat(tone).catch(error => {
    if (!beatToggle.checked || beatTone.value !== tone || error.name === 'AbortError') return;
    beatToggle.checked = false;
    disableHeartbeat();
    showMessage(beatMessage, '跳动音效播放失败，请重新开启。');
  });
}
beatToggle.addEventListener('change', updateHeartbeat);
beatTone.addEventListener('change', () => {
  try { localStorage.setItem(toneKey, beatTone.value); } catch { /* Use the session choice. */ }
  updateHeartbeat();
});

function updateSceneButton() {
  const active = startingScene || scenePausedAt === null;
  const label = active ? '暂停' : '开始';
  sceneButton.classList.toggle('is-playing', active);
  sceneButton.setAttribute('aria-label', label);
  sceneButton.dataset.tip = label;
}

function updatePlayer(state) {
  waitingForGesture = state === 'blocked';
  if (state === 'error') musicToggle.checked = false;
  if (startingScene && state !== 'idle' && state !== 'loading') {
    startingScene = false;
    setScenePaused(false);
    updateHeartbeat();
    updateSceneButton();
  }
  const playing = state === 'playing' || state === 'loading';
  trackSelect.value = activeTrackId;
  const label = playing ? '暂停背景音乐' : '播放背景音乐';
  playButton.classList.toggle('is-playing', playing);
  playButton.setAttribute('aria-label', label);
  playButton.dataset.tip = playing ? 'Pause' : 'Play';
  const descriptions = {
    idle: '背景音乐 · 待播放',
    playing: '背景音乐 · 播放中',
    paused: '背景音乐 · 已暂停',
    loading: '正在加载音乐…',
    blocked: '点击页面即可播放背景音乐。',
    error: '音乐无法播放，请切换曲目',
  };
  playerStatus.textContent = descriptions[state];
  playerStatus.className = state === 'blocked' || state === 'error' ? 'feedback' : 'visually-hidden';
  playerStatus.title = descriptions[state];
}

async function playMusic() {
  const request = ++playRequest;
  playbackRequested = true;
  updatePlayer('loading');
  try {
    if (music.error) music.load();
    await music.play();
    if (request === playRequest) updatePlayer('playing');
  } catch (error) {
    if (request !== playRequest) return;
    if (music.error && error.name !== 'NotAllowedError') {
      skipFailedTrack();
      return;
    }
    playbackRequested = false;
    updatePlayer(error.name === 'NotAllowedError' ? 'blocked' : 'error');
  }
}

function setActiveTrack(id) {
  if (activeTrackId === id) return;
  music.pause();
  if (music.currentTime > 0 && !music.error) music.currentTime = 0;
  activeTrackId = id;
  const track = tracks.get(id);
  music = track.audio ?? uploadAudio;
  if (track.local && music.src !== track.url) music.src = track.url;
  applyMusicVolume();
}

function selectTrack(id) {
  setActiveTrack(id);
  if (playbackRequested || waitingForGesture) void playMusic();
  else updatePlayer('idle');
}

function syncMusicPlayback() {
  if (musicToggle.checked && (scenePausedAt === null || startingScene)) {
    failedTracks.clear();
    void playMusic();
  } else {
    ++playRequest;
    playbackRequested = false;
    music.pause();
    updatePlayer('paused');
  }
}
sceneButton.addEventListener('click', () => {
  if (scenePausedAt !== null && !startingScene) {
    if (musicToggle.checked) {
      startingScene = true;
      // Unlock the beat during the gesture while waiting for the music.
      if (beatToggle.checked) {
        audioClock ??= new AudioContext();
        audioClock.resume().catch(() => {});
      }
    } else {
      setScenePaused(false);
      updateHeartbeat();
    }
  } else {
    startingScene = false;
    setScenePaused(true);
    updateHeartbeat();
  }
  syncMusicPlayback();
  updateSceneButton();
});
playButton.addEventListener('click', () => {
  musicToggle.checked = !musicToggle.checked;
  syncMusicPlayback();
});
musicToggle.addEventListener('change', syncMusicPlayback);
trackSelect.addEventListener('change', () => {
  const id = trackSelect.value;
  if (id === 'upload') {
    trackSelect.value = activeTrackId;
    uploadInput.click();
  } else {
    failedTracks.clear();
    selectTrack(id);
  }
});
function skipTrack(direction, excluded = new Set()) {
  const ids = [...tracks.keys()];
  const current = ids.indexOf(activeTrackId);
  for (let step = 1; step <= ids.length; step++) {
    const id = ids[(current + direction * step + ids.length) % ids.length];
    if (!excluded.has(id)) {
      selectTrack(id);
      return true;
    }
  }
  return false;
}
document.querySelector('#previous').addEventListener('click', () => skipTrack(-1));
document.querySelector('#next').addEventListener('click', () => skipTrack(1));
musicBank.addEventListener('ended', event => {
  if (event.target === music && music.ended && playbackRequested) skipTrack(1);
}, true);
const failedTracks = new Set();
musicBank.addEventListener('playing', event => {
  if (event.target === music && !music.paused) failedTracks.clear();
}, true);
musicBank.addEventListener('pause', event => {
  if (event.target === music && music.paused && !music.ended && music.currentTime > 0 && !music.error) {
    playbackRequested = false;
    updatePlayer('paused');
  }
}, true);
function skipFailedTrack() {
  const activeTrack = tracks.get(activeTrackId);
  if (activeTrack.local) showMessage(uploadMessage, '已跳过无法播放的音乐：' + activeTrack.title);
  failedTracks.add(activeTrackId);
  if (!skipTrack(1, failedTracks)) {
    playbackRequested = false;
    updatePlayer('error');
  }
}
musicBank.addEventListener('error', event => {
  if (event.target === music && playbackRequested && music.error) skipFailedTrack();
}, true);

uploadInput.addEventListener('change', () => {
  const files = [...uploadInput.files];
  uploadInput.value = '';
  if (!files.length) return;
  const musicFiles = files.filter(file => file.size && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|opus|m4a|aac|flac|webm)$/i.test(file.name)));
  const addedIds = [];
  for (const file of musicFiles) {
    const id = `upload-${++uploadNumber}`;
    const title = file.name.replace(/\.[^.]+$/, '') || file.name;
    tracks.set(id, { title, url: URL.createObjectURL(file), local: true });
    trackSelect.add(new Option(title, id), trackSelect.querySelector('option[value="upload"]'));
    addedIds.push(id);
  }
  if (!addedIds.length) {
    showMessage(uploadMessage, '请选择可播放的音频文件，例如 MP3 或 WAV。');
    return;
  }
  const skipped = files.length - addedIds.length;
  showMessage(uploadMessage, `已添加 ${addedIds.length} 首音乐。${skipped ? `另有 ${skipped} 个文件无法添加。` : ''}`);
  failedTracks.clear();
  selectTrack(addedIds[0]);
});

settingsMenu.addEventListener('settingsreset', () => {
  updateHeartbeat();
  setActiveTrack(trackSelect.value);
  if (uploadAudio.hasAttribute('src')) {
    uploadAudio.removeAttribute('src');
    uploadAudio.load();
  }
  for (const option of Array.from(trackSelect.options)) {
    const track = tracks.get(option.value);
    if (!track?.local) continue;
    URL.revokeObjectURL(track.url);
    tracks.delete(option.value);
    option.remove();
  }
  uploadNumber = 0;
  showMessage(uploadMessage, '');
  failedTracks.clear();
  syncMusicPlayback();
});

// Some browsers require a user gesture before the first audible playback.
function retryBlockedMusic(event) {
  if (!waitingForGesture || !event.isTrusted || !musicToggle.checked || scenePausedAt !== null) return;
  if (event.target.closest('#scene-play, #play, #music-enabled, label[for="music-enabled"]')) return;
  syncMusicPlayback();
}
document.addEventListener('click', retryBlockedMusic);
document.addEventListener('keydown', retryBlockedMusic);
syncMusicPlayback();
