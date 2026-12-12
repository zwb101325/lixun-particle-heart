const heartCanvas = document.querySelector('#heart');
const particleHeart = createParticleHeart(heartCanvas);
const settingsMenu = document.querySelector('#settings-menu');
const fullTurn = 2 * Math.PI;
const tempoInput = document.querySelector('#tempo');
const amplitudeInput = document.querySelector('#amplitude');
const textInput = document.querySelector('#heart-text');
const textToggle = document.querySelector('#show-text');
const chineseFontSelect = document.querySelector('#chinese-font');
const englishFontSelect = document.querySelector('#english-font');
const rangeToggle = document.querySelector('#show-text-range');
const textRange = document.querySelector('#text-range');
const rangeOutline = textRange.querySelector('polygon');
const countInput = document.querySelector('#particle-count');
const grainInput = document.querySelector('#particle-size');
const roundnessInput = document.querySelector('#particle-roundness');
const stage = heartCanvas.parentElement;
let modelWidth;
function resizeViewport() {
  const w = stage.clientWidth, h = stage.clientHeight;
  modelWidth = Math.min(w * 1.18, h * 1.1, 1040);
  stage.style.setProperty('--heart-width', modelWidth + 'px');
  particleHeart.resize(w, h, modelWidth / 640);
}
resizeViewport();
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const baseFrameSeconds = .16;
const baseBpm = 75;
const beatAmplitudeScale = 0.85;
const peakExpansionFrame = framesPerBeat * peakExpansionPhase / fullTurn;

function randomInt(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

let textScale = 1;
const requestedFontSheets = new Set();
let bpm = baseBpm;
let audioClock;
let heartbeatGain;
let heartbeatLevel = 1;
const heartbeatSamples = new Map();
const heartbeatRecordings = {
  original: { wav: heartbeatWav, attackSeconds: .035, gain: 1.4 },
  shaker: { wav: shakerWav, attackSeconds: .148, gain: 1 },
};
let activeSample;
let beatVoices = [];
let audioRequest = 0;
let frameAnchor = 0;
let timeAnchor = performance.now() / 1000;
let scenePausedAt = null;

function clockSeconds() {
  return heartbeatGain ? audioClock.currentTime : performance.now() / 1000;
}

function framePosition(now = clockSeconds()) {
  if (scenePausedAt !== null) return frameAnchor;
  return frameAnchor + (now - timeAnchor) * (bpm / baseBpm) / baseFrameSeconds;
}

function visibleFramePosition(now = performance.now()) {
  const stamp = heartbeatGain && audioClock.getOutputTimestamp?.();
  if (!stamp || !stamp.performanceTime) return framePosition();
  const outputTime = stamp.contextTime + (now - stamp.performanceTime) / 1000;
  return framePosition(Math.min(outputTime, audioClock.currentTime));
}

function prepareHeartbeatSample(sample, attackSeconds, gain) {
  const start = Math.round(sample.sampleRate * attackSeconds);
  const fade = Math.round(sample.sampleRate * .002);
  // Each of two alternating voices repeats every other beat. Pad with silence
  // so even the slowest tempo can use the same buffer at its natural pitch.
  const paddedLength = Math.ceil(sample.sampleRate * 120 / Number(tempoInput.min));
  const clip = audioClock.createBuffer(sample.numberOfChannels, Math.max(sample.length - start, paddedLength), sample.sampleRate);
  for (let channel = 0; channel < sample.numberOfChannels; channel++) {
    const input = sample.getChannelData(channel).subarray(start);
    const output = clip.getChannelData(channel);
    for (let i = 0; i < input.length; i++) {
      output[i] = input[i] * gain * Math.min(1, i / fade);
    }
  }
  return clip;
}

function retireBeatVoices(now) {
  for (const { source, start } of beatVoices) {
    source.loop = false; // Let a beat already sounding finish at its original speed.
    if (start >= now) source.stop(now);
  }
  beatVoices = [];
}

function scheduleBeatVoices(now) {
  retireBeatVoices(now);
  const period = 60 / bpm;
  const framesUntilBeat = (peakExpansionFrame - framePosition(now) % framesPerBeat + framesPerBeat) % framesPerBeat;
  const first = now + framesUntilBeat * period / framesPerBeat;
  for (const start of [first, first + period]) {
    const source = audioClock.createBufferSource();
    source.buffer = activeSample;
    source.loop = true;
    source.loopEnd = 2 * period;
    source.connect(heartbeatGain);
    source.onended = () => source.disconnect();
    source.start(start);
    beatVoices.push({ source, start });
  }
}

async function enableHeartbeat(tone) {
  const request = ++audioRequest;
  audioClock ??= new AudioContext();
  const resumed = audioClock.resume();
  if (!heartbeatSamples.has(tone)) {
    const { wav, attackSeconds, gain } = heartbeatRecordings[tone];
    const bytes = Uint8Array.from(atob(wav), c => c.charCodeAt(0));
    const decoded = audioClock.decodeAudioData(bytes.buffer).then(buffer => prepareHeartbeatSample(buffer, attackSeconds, gain)).catch(error => {
      heartbeatSamples.delete(tone);
      throw error;
    });
    heartbeatSamples.set(tone, decoded);
  }
  let buffer;
  try {
    [buffer] = await Promise.all([heartbeatSamples.get(tone), resumed]);
  } catch (error) {
    if (request === audioRequest) throw error;
    return;
  }
  if (request !== audioRequest) return;
  const now = audioClock.currentTime;
  if (!heartbeatGain) {
    frameAnchor = framePosition();
    timeAnchor = now;
    heartbeatGain = audioClock.createGain();
    heartbeatGain.gain.value = .48 * heartbeatLevel;
    heartbeatGain.connect(audioClock.destination);
  }
  activeSample = buffer;
  scheduleBeatVoices(now);
}

function disableHeartbeat() {
  ++audioRequest;
  frameAnchor = framePosition();
  timeAnchor = performance.now() / 1000;
  if (heartbeatGain) {
    retireBeatVoices(audioClock.currentTime);
    heartbeatGain.disconnect();
  }
  heartbeatGain = null;
  activeSample = null;
}

function setHeartbeatLevel(level) {
  heartbeatLevel = level;
  if (heartbeatGain) heartbeatGain.gain.setTargetAtTime(.48 * level, audioClock.currentTime, .012);
}

function changeTempo(nextBpm) {
  if (nextBpm === bpm) return;
  const now = clockSeconds();
  frameAnchor = framePosition(now);
  timeAnchor = now;
  bpm = nextBpm;
  if (heartbeatGain) scheduleBeatVoices(now);
}

function requestTextFont(select, sample) {
  const option = select.selectedOptions[0];
  const name = option.dataset.sheet;
  if (!name || requestedFontSheets.has(name)) return;
  requestedFontSheets.add(name);
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = 'fonts/' + name + '.css';
  const retryOnNextEdit = () => {
    sheet.remove();
    requestedFontSheets.delete(name);
  };
  sheet.onerror = retryOnNextEdit;
  sheet.onload = () => {
    document.fonts.load('54px ' + option.dataset.family, sample).then(() => {
      if (select.selectedOptions[0] === option) updateText();
    }).catch(retryOnNextEdit);
  };
  document.head.append(sheet);
}

function fitTextBlock(inkWidth, inkHeight) {
  const inset = 0.03; // Leave room on each side for the moving particles.
  const usable = 1 - 2 * inset;
  return Math.min(
    1.5,
    usable * textLayoutWidth / Math.max(1, inkWidth),
    usable * textLayoutHeight / Math.max(1, inkHeight)
  );
}

// Keep Latin words, numbers and their combining marks together for shaping.
const westernRuns = /((?:[\p{Script=Latin}\p{Decimal_Number}\x20-\x7E]\p{Mark}*)+)/u;

function measureLetterLine(pen, value, latinFont, chineseFont) {
  const parts = chineseFont ? value.split(westernRuns) : [value];
  const runs = [];
  let advance = 0, left = Infinity, right = -Infinity;
  let ascent = -Infinity, descent = -Infinity;
  for (const [i, part] of parts.entries()) {
    if (!part) continue;
    // The captured (odd) parts of the split are the Western runs.
    pen.font = chineseFont && i % 2 === 0 ? chineseFont : latinFont;
    const metrics = pen.measureText(part);
    if (part.trim()) {
      runs.push({text: part, x: advance, font: pen.font});
      left = Math.min(left, advance - metrics.actualBoundingBoxLeft);
      right = Math.max(right, advance + metrics.actualBoundingBoxRight);
      ascent = Math.max(ascent, metrics.actualBoundingBoxAscent);
      descent = Math.max(descent, metrics.actualBoundingBoxDescent);
    }
    advance += metrics.width;
  }
  if (!runs.length) return {runs, left: 0, right: 0, ascent: 0, descent: 0};
  return {runs, left: -left, right, ascent, descent};
}

function letterPoints(text) {
  textScale = 1;
  if (!text.trim()) return [];
  const hasHan = /\p{Script=Han}/u.test(text);
  if (hasHan) requestTextFont(chineseFontSelect, '你');
  if (!hasHan || westernRuns.test(text)) requestTextFont(englishFontSelect, 'A');
  const mask = document.createElement('canvas');
  const pen = mask.getContext('2d');
  const designSize = hasHan ? 58 : 44;
  const latinFont = designSize + 'px ' + englishFontSelect.selectedOptions[0].dataset.family;
  const chineseFont = hasHan ? designSize + 'px ' + chineseFontSelect.selectedOptions[0].dataset.family : null;
  const lines = text.split('\n').map(value => measureLetterLine(pen, value, latinFont, chineseFont));
  const lineStep = designSize * 1.22;
  const firstInk = Math.min(...lines.map((line, i) => i * lineStep - line.ascent));
  const lastInk = Math.max(...lines.map((line, i) => i * lineStep + line.descent));
  const blockWidth = Math.max(1, ...lines.map(line => line.left + line.right));
  const fit = fitTextBlock(blockWidth, lastInk - firstInk);
  // Sample at the base font size, reducing the canvas only for long text.
  const sampleScale = Math.min(1, fit * 3);
  const points = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [i, line] of lines.entries()) {
    if (!line.runs.length) continue;
    mask.width = Math.ceil((line.left + line.right) * sampleScale) + 8;
    mask.height = Math.ceil((line.ascent + line.descent) * sampleScale) + 8;
    pen.scale(sampleScale, sampleScale);
    for (const run of line.runs) {
      pen.font = run.font;
      pen.fillText(run.text, line.left + run.x + 4 / sampleScale, line.ascent + 4 / sampleScale);
    }
    const pixels = pen.getImageData(0, 0, mask.width, mask.height).data;
    const inside = (x, y) => pixels[(y * mask.width + x) * 4 + 3] > 55;
    const center = 4 + (line.left + line.right) * sampleScale / 2;
    const top = (i * lineStep - line.ascent) * sampleScale - 4;
    for (let y = 1; y < mask.height - 1; y++) {
      for (let x = 1; x < mask.width - 1; x++) {
        if (inside(x, y) && !(inside(x-1, y) && inside(x+1, y) && inside(x, y-1) && inside(x, y+1))) {
          const px = x - center, py = y + top;
          points.push([px, py]);
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
    }
  }
  if (!points.length) return points;
  // Font metrics can differ from the rasterized ink. Fit the actual outline
  // as one block, counting the full pixel at the ends of each span.
  textScale = fitTextBlock(maxX - minX + 1, maxY - minY + 1);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  for (const point of points) {
    point[0] -= cx;
    point[1] -= cy;
  }
  return points;
}
let lastFrame = -1;
let animationFrame = 0;

function averageGrainWithOffset(offset) {
  return .47*Math.max(1,1+offset) + .47*Math.max(1,2+offset) + .06*Math.max(1,3+offset);
}
const baseGrainMean = averageGrainWithOffset(0);
const grainDiameters = [0, 1, 2, 3];

let targetYaw = 0, targetPitch = 0, lastCameraTime = 0;
let yaw = 0, pitch = 0;
let cameraDistance = defaultCameraDistance, targetDistance = defaultCameraDistance;
let cameraDirty = false;
let activePointer = null;
let pointerX = 0, pointerY = 0;

function setView(horizontal, vertical, distance = targetDistance) {
  targetYaw = horizontal;
  targetPitch = vertical;
  targetDistance = distance;
  cameraDirty = true;
  if (motionPreference.matches || scenePausedAt !== null) { stepCamera(1); drawHeart(); }
}

function stepCamera(blend) {
  yaw += (targetYaw - yaw) * blend;
  pitch += (targetPitch - pitch) * blend;
  cameraDistance *= (targetDistance / cameraDistance) ** blend;
  cameraDirty = Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) + Math.abs(1 - cameraDistance / targetDistance) > .0005;
  if (!cameraDirty) { yaw = targetYaw; pitch = targetPitch; cameraDistance = targetDistance; }
}

stage.addEventListener('pointerdown', event => {
  if (activePointer !== null || !event.isPrimary || event.button !== 0) return;
  activePointer = event.pointerId;
  pointerX = event.clientX;
  pointerY = event.clientY;
  stage.setPointerCapture(event.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', event => {
  if (event.pointerId !== activePointer) return;
  const sensitivity = Math.PI / Math.max(150, modelWidth * .55);
  setView(targetYaw + (event.clientX - pointerX) * sensitivity, targetPitch + (event.clientY - pointerY) * sensitivity);
  pointerX = event.clientX;
  pointerY = event.clientY;
});
function endDrag(event) {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  stage.classList.remove('dragging');
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, endDrag);
stage.addEventListener('wheel', event => {
  if (event.ctrlKey || event.metaKey) return;
  const mode = event.deltaMode;
  if (!event.deltaY) return;
  event.preventDefault();
  let distance = event.deltaY;
  if (mode === WheelEvent.DOM_DELTA_LINE) distance *= 16;
  if (mode === WheelEvent.DOM_DELTA_PAGE) distance *= stage.clientHeight;
  const nextDistance = targetDistance * Math.exp(distance * 0.0015);
  setView(targetYaw, targetPitch, Math.max(defaultCameraDistance / 6, Math.min(defaultCameraDistance * 5, nextDistance)));
}, {passive: false});

function resetView() {
  // Wrap only on reset so dragging across full turns stays continuous.
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  pitch = Math.atan2(Math.sin(pitch), Math.cos(pitch));
  setView(0, 0, defaultCameraDistance);
}
stage.addEventListener('dblclick', resetView);

function updateGrainSize() {
  const size = grainInput.valueAsNumber;
  // Keep the original variation between grains, tapering it at both endpoints.
  const spread = Math.min((size - 1) / (baseGrainMean - 1), (3 - size) / (3 - baseGrainMean));
  for (let i = 1; i <= 3; i++) {
    grainDiameters[i] = Math.min(3, Math.max(1, size + (i - baseGrainMean) * spread));
    stage.style.setProperty('--grain-' + i, grainDiameters[i]);
  }
  const label = size.toFixed(1) + ' 像素';
  document.querySelector('#grain-value').value = label;
  grainInput.setAttribute('aria-valuetext', label);
}

function updateRoundness() {
  const percent = roundnessInput.valueAsNumber;
  document.querySelector('#roundness-value').value = percent + '%';
  roundnessInput.setAttribute('aria-valuetext', percent + '%');
  particleHeart.setCornerRadius(percent / 200);
  stage.style.setProperty('--grain-radius', (percent / 2) + '%');
}

function drawHeart(position = motionPreference.matches ? 0 : visibleFramePosition() % frameCount, now = performance.now()) {
  updateGradient(scenePausedAt ?? now);
  const amplitude = (amplitudeInput.valueAsNumber / 100) * beatAmplitudeScale;
  particleHeart.draw(fullTurn * position / framesPerBeat, amplitude,
    yaw, pitch, countInput.valueAsNumber, grainDiameters, cameraDistance,
    rangeToggle.checked ? rangeOutline : null);
  lastFrame = position;
}

function animateHeart(now = performance.now()) {
  const elapsed = Math.max(0, Math.min(64, now - lastCameraTime));
  lastCameraTime = now;
  const moving = cameraDirty;
  if (moving) stepCamera(1 - Math.exp(-elapsed / 65));
  const position = Math.floor((visibleFramePosition(now) % frameCount) * 8) / 8;
  if (moving || position !== lastFrame) drawHeart(position, now);
  animationFrame = requestAnimationFrame(animateHeart);
}

function updateMotion() {
  cancelAnimationFrame(animationFrame);
  if (document.hidden) return;
  if (motionPreference.matches || scenePausedAt !== null) { stepCamera(1); drawHeart(); }
  else animateHeart();
}

function setScenePaused(paused) {
  if (paused === (scenePausedAt !== null)) return;
  const now = performance.now();
  if (paused) {
    frameAnchor = visibleFramePosition(now);
    scenePausedAt = now;
  } else {
    colorEpoch += now - scenePausedAt;
    timeAnchor = clockSeconds();
    scenePausedAt = null;
  }
  stage.toggleAttribute('data-paused', paused);
  updateMotion();
}

const palette = [
  ['玫瑰粉', '#ff4779'], ['珊瑚红', '#ff5152'], ['薰衣草紫', '#b785ff'],
  ['冰川蓝', '#5be0f7'], ['琥珀金', '#ffc35b'],
];
const colorList = document.querySelector('#color-list');
const rowTemplate = document.querySelector('#color-row');
const colorListKey = 'particle-heart-color-list';
const colorFormat = /^#[0-9a-f]{6}$/i;
const defaultColors = ['#ff321e', '#ff6469', '#ff96b4'];

function loadColorList() {
  let legacyColors;
  try {
    const legacyKeys = ['particle-heart-color', 'particle-heart-color-end'];
    legacyKeys.forEach((key, index) => {
      const saved = localStorage.getItem(key);
      if (!colorFormat.test(saved)) return;
      // Older saved gradients have only a start and an end color.
      legacyColors ??= [defaultColors[0], defaultColors[defaultColors.length - 1]];
      legacyColors[index] = saved;
    });
    const savedList = JSON.parse(localStorage.getItem(colorListKey));
    if (Array.isArray(savedList) && savedList.length &&
        savedList.every(hex => typeof hex === 'string' && colorFormat.test(hex))) return savedList;
  } catch { /* Fall back to the previous colors if the list is unavailable. */ }
  return legacyColors ?? defaultColors;
}

function colorStop(hex) {
  return { hex: hex.toLowerCase(), rgb: hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)) };
}
let colorStops = loadColorList().map(colorStop);
const periodInput = document.querySelector('#color-period');
const periodOutput = document.querySelector('#color-period-value');
const periodKey = 'particle-heart-color-period';
try {
  const saved = Number(localStorage.getItem(periodKey));
  if (saved >= Number(periodInput.min) && saved <= Number(periodInput.max)) periodInput.value = saved;
} catch { /* The default works without storage. */ }
let periodMs, colorEpoch;
let lastTint = '';

function colorPhase(now) {
  return (Math.max(0, now - colorEpoch) % periodMs) / periodMs;
}

function updateGradient(now) {
  // One period visits each stop once, including the last-to-first transition.
  const position = motionPreference.matches ? 0 : colorPhase(now) * colorStops.length;
  const index = Math.floor(position);
  const from = colorStops[index].rgb;
  const to = colorStops[(index + 1) % colorStops.length].rgb;
  const amount = (1 - Math.cos(Math.PI * (position - index))) / 2;
  const rgb = from.map((start, i) => Math.round(start + (to[i] - start) * amount));
  const tint = 'rgb(' + rgb.join(',') + ')';
  if (tint === lastTint) return;
  lastTint = tint;
  particleHeart.setColor(rgb);
  stage.style.setProperty('--dust-color', tint);
}

function saveColors() {
  try { localStorage.setItem(colorListKey, JSON.stringify(colorStops.map(stop => stop.hex))); }
  catch { /* Keep the session colors when storage is unavailable. */ }
  drawHeart();
}

function labelColorRows() {
  const single = colorStops.length === 1;
  periodInput.disabled = single;
  Array.from(colorList.children).forEach((row, index) => {
    const label = '颜色 ' + (index + 1);
    row.querySelector('.custom-color span').textContent = label;
    row.querySelector('.presets').setAttribute('aria-label', label + ' 预设');
    const remove = row.querySelector('.remove-color');
    remove.title = '删除' + label;
    remove.setAttribute('aria-label', remove.title);
    remove.disabled = single;
  });
}

function appendColorRow(stop) {
  const row = rowTemplate.content.firstElementChild.cloneNode(true);
  const input = row.querySelector('input');
  const presets = row.querySelector('.presets');
  input.value = stop.hex;
  function changeColor() {
    Object.assign(stop, colorStop(input.value));
    for (const button of presets.children) {
      button.setAttribute('aria-pressed', String(button.dataset.color === input.value));
    }
    saveColors();
  }
  for (const [name, color] of palette) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.dataset.color = color;
    button.style.setProperty('--swatch', color);
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', String(color === stop.hex));
    button.addEventListener('click', () => {
      input.value = color;
      changeColor();
    });
    presets.append(button);
  }
  input.addEventListener('input', changeColor);
  row.querySelector('.remove-color').addEventListener('click', () => {
    const index = colorStops.indexOf(stop);
    colorStops.splice(index, 1);
    row.remove();
    labelColorRows();
    saveColors();
    colorList.children[Math.min(index, colorStops.length - 1)].querySelector('input').focus();
  });
  colorList.append(row);
}

document.querySelector('#add-color').addEventListener('click', () => {
  const last = colorStops[colorStops.length - 1].hex;
  const next = (palette.findIndex(([, hex]) => hex === last) + 1) % palette.length;
  const stop = colorStop(palette[next][1]);
  colorStops.push(stop);
  appendColorRow(stop);
  labelColorRows();
  saveColors();
  colorList.lastElementChild.querySelector('input').focus();
});

function showPeriod() {
  const label = periodInput.valueAsNumber + ' 秒';
  periodOutput.value = label;
  periodInput.setAttribute('aria-valuetext', label);
}
periodInput.addEventListener('input', () => {
  const now = scenePausedAt ?? performance.now(), phase = colorPhase(now);
  periodMs = periodInput.valueAsNumber * 1000;
  colorEpoch = now - phase * periodMs;
  showPeriod();
  drawHeart();
  try { localStorage.setItem(periodKey, periodInput.value); } catch { /* Keep the session choice. */ }
});

function applyHeartSettings() {
  changeTempo(tempoInput.valueAsNumber);
  document.querySelector('#tempo-value').value = bpm + ' 次/分';
  const countLabel = countInput.value + '%';
  document.querySelector('#count-value').value = countLabel;
  countInput.setAttribute('aria-valuetext', countLabel);
  updateGrainSize();
  updateRoundness();
  drawHeart();
}

textInput.parentElement.addEventListener('click', () => textInput.focus());
const rangeKey = 'particle-heart-show-text-range';
try { rangeToggle.checked = localStorage.getItem(rangeKey) === 'true'; } catch { /* Storage is optional. */ }
rangeToggle.addEventListener('change', () => {
  textRange.toggleAttribute('hidden', !rangeToggle.checked);
  drawHeart();
  try { localStorage.setItem(rangeKey, String(rangeToggle.checked)); } catch { /* Keep the session choice. */ }
});

const layerToggles = document.querySelectorAll('.particle-layers [data-layer]');
for (const toggle of layerToggles) {
  const layer = toggle.dataset.layer;
  const key = 'particle-heart-' + toggle.id;
  try {
    let saved = localStorage.getItem(key);
    if (saved === null && ['outline', 'edge', 'center'].includes(layer)) saved = localStorage.getItem('particle-heart-show-body');
    toggle.checked = saved !== 'false';
  } catch { /* Keep the visible default. */ }
  toggle.addEventListener('change', () => {
    particleHeart.setLayerVisible(layer, toggle.checked);
    if (toggle === textToggle) updateHeartLabel();
    drawHeart();
    try { localStorage.setItem(key, String(toggle.checked)); } catch { /* Keep the session choice. */ }
  });
}

function updateHeartLabel() {
  const text = textToggle.checked ? textInput.value.trim() : '';
  heartCanvas.setAttribute('aria-label', '由发光粒子组成的跳动爱心' + (text ? '，中央拼出 ' + text : ''));
}

function updateText() {
  const outline = letterPoints(textInput.value.trim());
  particleHeart.setText(outline, textScale);
  updateHeartLabel();
  drawHeart();
}

for (const select of [chineseFontSelect, englishFontSelect]) {
  const key = 'particle-heart-' + select.id;
  try {
    const saved = localStorage.getItem(key);
    if (select === englishFontSelect && saved === 'impact') {
      select.value = 'courier-new';
      localStorage.setItem(key, select.value);
    } else if (Array.from(select.options).some(option => option.value === saved)) {
      select.value = saved;
    }
  } catch { /* Keep the default font when storage is unavailable. */ }
  select.addEventListener('change', () => {
    updateText();
    try { localStorage.setItem(key, select.value); } catch { /* Use the session choice. */ }
  });
}

for (const input of [textInput, tempoInput, amplitudeInput, countInput, grainInput, roundnessInput]) {
  const key = 'particle-heart-' + input.id + (input === grainInput ? '-px' : '');
  try {
    let stored = localStorage.getItem(key);
    if (input === grainInput && stored === null) {
      const oldOffset = localStorage.getItem('particle-heart-particle-size');
      if (oldOffset !== null && Number.isFinite(Number(oldOffset))) {
        stored = String(Math.min(3, averageGrainWithOffset(Number(oldOffset))).toFixed(1));
      }
    }
    if (stored !== null) input.value = input === textInput ? stored.slice(0, textInput.maxLength) : stored;
  } catch { /* Private browsing may disable storage. */ }
  input.addEventListener('input', () => {
    if (input === textInput) updateText();
    else if (input === amplitudeInput) updateAmplitude();
    else applyHeartSettings();
    try { localStorage.setItem(key, input.value); } catch { /* Optional persistence. */ }
  });
}
function updateAmplitude() {
  const label = amplitudeInput.value + '%';
  document.querySelector('#amplitude-value').value = label;
  amplitudeInput.setAttribute('aria-valuetext', label);
  drawHeart();
}

function applyAllHeartSettings() {
  colorList.replaceChildren();
  colorStops.forEach(appendColorRow);
  labelColorRows();
  periodMs = periodInput.valueAsNumber * 1000;
  colorEpoch = scenePausedAt ?? performance.now();
  showPeriod();
  textRange.toggleAttribute('hidden', !rangeToggle.checked);
  for (const toggle of layerToggles) {
    particleHeart.setLayerVisible(toggle.dataset.layer, toggle.checked);
  }
  updateAmplitude();
  updateText();
  applyHeartSettings();
}
applyAllHeartSettings();

document.querySelector('#reset-parameters').addEventListener('click', () => {
  settingsMenu.reset();
  try {
    // Include legacy preferences so they cannot be restored on the next visit.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('particle-heart-')) localStorage.removeItem(key);
    }
  } catch { /* Reset the current session even when storage is unavailable. */ }
  colorStops = defaultColors.map(colorStop);
  applyAllHeartSettings();
  // The native reset event fires before the controls have their default values.
  settingsMenu.dispatchEvent(new Event('settingsreset'));
});

motionPreference.addEventListener('change', updateMotion);
document.addEventListener('visibilitychange', updateMotion);
new ResizeObserver(() => { resizeViewport(); drawHeart(); }).observe(stage);
updateMotion();
