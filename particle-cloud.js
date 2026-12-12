// Each sample has a permanent 3D rest position. Only points are ever drawn.
const defaultCameraDistance = 950;
const textLayoutWidth = 195, textLayoutHeight = 90;
const peakExpansionPhase = 3 * Math.PI / 2;
const framesPerBeat = 5;
const frameCount = 20;
function createParticleHeart(canvas, maxHalo = 10000) {
  const nearClip = 16;
  let viewWidth, viewHeight, resolution;
  function resize(w, h, modelScale) {
    if (!modelScale) return;
    viewWidth = w / modelScale;
    viewHeight = h / modelScale;
    const dpr = Math.min(2, Math.max(1.5, window.devicePixelRatio), Math.sqrt(6000000 / (w * h)));
    const bufferWidth = Math.max(1, Math.round(w * dpr)), bufferHeight = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
    resolution = bufferWidth / viewWidth;
  }
  const tau = Math.PI * 2,
    depthRadius = 117,
    radius = 12.4;
  const segments = 144,
    stride = 5;
  // Rotate around the optical centre of the outline (its curve is shifted up by 2).
  const centreY = (2 + 0.833) * radius;
  const textCentreY = centreY - 2 * radius + 9;
  const halfWidth = textLayoutWidth / 2, halfHeight = textLayoutHeight / 2;
  const textCorners = [
    [-halfWidth, textCentreY + halfHeight], [halfWidth, textCentreY + halfHeight],
    [halfWidth, textCentreY - halfHeight], [-halfWidth, textCentreY - halfHeight],
  ];
  const tipY = -15 * radius; // outline(Math.PI)[1]
  const tipScatterHeight = 0.22 * -tipY;
  function outline(t) {
    return [
      radius * 16 * Math.sin(t) ** 3,
      radius * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2),
    ];
  }
  function sectionProfile(t) {
    const [x, y] = outline(t);
    const cleft = Math.exp(-6 * (1 - Math.cos(t)));
    return [x, y - 9 * cleft, 48 * Math.sin(t) * cleft, 33 * cleft];
  }
  function depthAt(y) {
    if (y >= 0) return depthRadius;
    const h = Math.max(0, (y - tipY) / -tipY);
    return depthRadius * Math.sqrt(h / (2 - h)) * (1 + h - h * h);
  }
  function crownRounding(sinA) { return 1 - Math.exp(-7 * sinA * sinA); }
  function surface(t, a) {
    const [x, y, dx, dy] = sectionProfile(t);
    const ca = Math.cos(a), sa = Math.sin(a), rounding = crownRounding(sa);
    const py = (y + dy * rounding) * ca;
    return [(x + dx * rounding) * ca, py, depthAt(py) * sa];
  }

  function vertex(t, a, lift, size, variation, smoothNormal = true) {
    const [x, y, z] = surface(t, a);
    const step = 0.001;
    const along = surface(t + step, a), before = surface(t - step, a);
    const across = surface(t, a + step), behind = surface(t, a - step);
    const tx = along[0] - before[0], ty = along[1] - before[1], tz = along[2] - before[2];
    const ax = across[0] - behind[0], ay = across[1] - behind[1], az = across[2] - behind[2];
    let nx = ay * tz - az * ty, ny = az * tx - ax * tz, nz = ax * ty - ay * tx;
    const length = Math.hypot(nx, ny, nz);
    if (length > 1e-12) {
      nx /= length;
      ny /= length;
      nz /= length;
    } else {
      nx = 0;
      ny = 0;
      nz = Math.sign(a);
    }
    // Narrow the scatter at the cleft so the last grains form a single point.
    const cleftFreedom = Math.min(1, Math.hypot(3 * Math.sin(t / 2), 2.5 * Math.sin(a)));
    lift *= cleftFreedom * Math.min(1, Math.max(0, (y - tipY) / tipScatterHeight));
    const soften = smoothNormal ? 0.78 * Math.abs(Math.sin(a)) : 0;
    const px = x + lift * nx, py = y + lift * ny, pz = z + lift * nz;
    nx = (1 - soften) * nx + soften * px / 200;
    ny = (1 - soften) * ny + soften * py / 200;
    nz = (1 - soften) * nz + soften * pz / depthRadius;
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    return [px, py, pz, nx / normalLength, ny / normalLength, nz / normalLength, size, variation * cleftFreedom];
  }

  const rimLengths = [0], faceAreas = [0];
  let previous = outline(0);
  for (let i = 1; i <= segments; i++) {
    const point = outline(i * tau / segments);
    rimLengths.push(rimLengths[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1]));
    const sector = Math.abs(previous[0] * point[1] - previous[1] * point[0]) / 2;
    faceAreas.push(faceAreas[i - 1] + sector);
    previous = point;
  }
  function sampleFraction(cumulative, fraction) {
    const distance = fraction * cumulative[segments];
    let low = 0, high = segments;
    while (high - low > 1) {
      const mid = (high + low) >> 1;
      if (cumulative[mid] > distance) high = mid;
      else low = mid;
    }
    return (low + (distance - cumulative[low]) / (cumulative[high] - cumulative[low])) / segments;
  }

  // s = 1 - cos(a)^2 measures projected area inward from the outline.
  // Near the rim it changes twice as fast as radial distance.
  function scatterMass(s, radialScale) {
    const areaScale = 2 * radialScale;
    return Math.expm1(-s / areaScale) / Math.expm1(-1 / areaScale);
  }
  const edgeMass = Array.from({length: segments + 1}, (_, i) => scatterMass(i / segments, 0.05));
  const centerMass = [0];
  for (let i = 1; i <= segments; i++) {
    // Each bin has equal projected area. Weight it by its distance inward
    // from the outline, using the Python centre-scatter scale of 0.17.
    const areaInset = (i - 0.5) / segments;
    const radialInset = 1 - Math.sqrt(1 - areaInset);
    const density = 0.015 + Math.exp(-radialInset / 0.17);
    centerMass.push(centerMass[i - 1] + density);
  }

  const baseSurfaceSamples = 10400;
  const baseEdgeCount = 4000;
  const maxEdgeCount = 2 * baseEdgeCount;
  const maxScatter = 0.92;
  const baseHaloCount = 5000;
  const maxSamples = 2 * baseSurfaceSamples;
  const outlinePoints = [0, tipY, 0, 0, -1, 0, 0, 0];
  const edgePoints = [], centerPoints = [];
  const cleftTip = surface(0, 0);
  outlinePoints.push(...cleftTip, 0, 1, 0, 0, 0);
  const angleSeed = Math.random(), depthSeed = Math.random();
  let faceIndex = 0;
  function addSurfacePoint(points, scatter) {
    let t, a;
    if (points !== outlinePoints) {
      // Scatter inward across the front/back surfaces from the projected rim.
      const nearEdge = points === edgePoints;
      faceIndex++;
      const sector = (angleSeed + faceIndex * 0.754877666 + Math.random() * .004) % 1;
      const quantile = (depthSeed + faceIndex * 0.569840291 + Math.random() * .004) % 1;
      t = tau * sampleFraction(faceAreas, sector);
      const insetArea = sampleFraction(nearEdge ? edgeMass : centerMass, quantile);
      a = (faceIndex % 2 ? 1 : -1) * Math.asin(Math.sqrt(insetArea));
    } else {
      points = outlinePoints;
      t = tau * sampleFraction(rimLengths, Math.random());
      // Give the outline a narrow 3D band while keeping its silhouette crisp.
      a = Math.asin(0.18 * (2 * Math.random() - 1));
    }
    const lift = scatter < 0.08 ? 4 + 12 * Math.random() : 7 * (Math.random() - 0.5);
    const size = Math.random() < 0.06 ? 2 : Math.floor(Math.random() * 2);
    points.push(...vertex(t, a, lift, size, Math.random()));
  }
  for (let i = 1; i < maxSamples; i++) {
    const scatter = Math.random();
    if (scatter > maxScatter) continue;
    let points = outlinePoints;
    if (Math.random() < 0.72) points = Math.random() < 0.38 ? edgePoints : centerPoints;
    addSurfacePoint(points, scatter);
  }

  function geometry(data, visible = true) {
    return { model: new Float32Array(data), view: new Float32Array((data.length / 8) * stride),
      count: data.length / 8, visible };
  }
  const maxHaloJitter = 14 * 0.30 * 0.75 * (radius / 11);
  const exposedAtPeak = 30;
  const haloTravelPerAmplitude = 6; // Full inward stroke in model units at unit amplitude.
  const haloModel = [];
  const haloFractions = new Float32Array(maxHalo);
  // Give equal stretches of the rim equal coverage. Each batch visits every
  // 3D cell once, with independent random positions throughout the cell.
  const arcBins = 96, depthBins = 4, thicknessBins = 4;
  const cells = Array.from({length: arcBins * depthBins * thicknessBins}, (_, i) => i);
  const arcOrigins = new Float64Array(depthBins * thicknessBins);
  // The sharp tip has a cone of outward normals. Sampling the adjoining
  // smooth surface alone misses every direction inside that cone.
  const tipDepthLimit = Math.atan(-tipY / depthRadius);
  const maxTipShare = 1 / 20;
  const tipSamples = Array.from({length: Math.ceil(maxHalo * maxTipShare)}, (_, tipIndex) => {
    // Cover the front-facing fan from left to right before adding depth.
    // The same low-discrepancy sequence as the shell keeps both shoulders
    // filled even when only a prefix of this pool is visible.
    const tilt = (angleSeed + 0.754877666 * tipIndex + Math.random() * 0.032) % 1;
    const radial = (depthSeed + 0.569840291 * tipIndex + Math.random() * 0.06) % 1;
    // Leave near-horizontal rays to the adjoining sides. Tilt around X
    // within the tip's normal cone, favouring the central plane at the apex.
    const angle = (tilt - 0.5) * Math.PI * 0.94;
    const depth = 2 * Math.random() - 1;
    const pitch = depth * Math.abs(depth) * tipDepthLimit;
    const down = Math.cos(angle);
    return [0, tipY, 0, Math.sin(angle), -down * Math.cos(pitch), down * Math.sin(pitch), radial ** 0.4];
  });
  for (let i = 0; i < maxHalo; i++) {
    const slot = i % cells.length;
    // Stagger each depth/thickness slice independently so adjacent slices
    // don't share radial boundaries when projected onto the screen.
    if (slot === 0) {
      for (let j = 0; j < arcOrigins.length; j++) arcOrigins[j] = Math.random();
    }
    // Draw without replacement so a partial batch (at any slider value)
    // is spread around the heart as well.
    const pick = slot + Math.floor(Math.random() * (cells.length - slot));
    [cells[slot], cells[pick]] = [cells[pick], cells[slot]];
    const cell = cells[slot];
    const arcBin = cell % arcBins;
    const slice = Math.floor(cell / arcBins);
    const depthBin = slice % depthBins;
    const thicknessBin = Math.floor(slice / depthBins);
    const arc = (arcOrigins[slice] + (arcBin + Math.random()) / arcBins) % 1;
    const depth = 2 * (depthBin + Math.random()) / depthBins - 1;
    const fraction = (thicknessBin + Math.random()) / thicknessBins;
    const t = tau * sampleFraction(rimLengths, arc);
    const a = Math.asin(Math.sign(depth) * Math.abs(depth) ** 1.8);
    const grain = vertex(t, a, 0, Math.random() < 0.35 ? 1 : 0, Math.random(), false);
    // The outer band covers more area, and projection stacks front/back
    // grains near the inner rim. Redistribute smoothly, keeping both bounds.
    haloFractions[i] = fraction + 0.7 * fraction * (1 - fraction);
    haloModel.push(...grain);
  }
  const halo = geometry(haloModel);
  function chamberAt(y) { return Math.max(0, Math.min(1, (y + 170) / 300)); }
  function stretchX(chamber) { return 0.04 + 0.055 * chamber; }
  function stretchZ(chamber) { return 0.09 + 0.1 * chamber; }
  const verticalStretch = 0.036;

  // Undo the heartbeat, then recover the depth slice from y and z. Each
  // half-outline is ordered by polar angle from the cleft to the bottom tip.
  const profileSteps = 1024;
  const profile = Array.from({length: profileSteps + 1}, (_, i) => sectionProfile(i * Math.PI / profileSteps));
  function insideShell(x, y, z, beat) {
    y /= 1 + verticalStretch * beat;
    if (y <= tipY) return false;
    const chamber = chamberAt(y);
    x = Math.abs(x) / (1 + stretchX(chamber) * beat);
    const sinA = z / ((1 + stretchZ(chamber) * beat) * depthAt(y));
    if (Math.abs(sinA) >= 1) return false;
    const rounding = crownRounding(sinA), ca = Math.sqrt(1 - sinA * sinA);
    let low = 0, high = profileSteps;
    while (high - low > 1) {
      const mid = (low + high) >> 1, p = profile[mid];
      if ((p[0] + p[2] * rounding) * y < (p[1] + p[3] * rounding) * x) low = mid;
      else high = mid;
    }
    const p = profile[low], q = profile[high];
    const x0 = p[0] + p[2] * rounding, y0 = p[1] + p[3] * rounding;
    const dx = q[0] + q[2] * rounding - x0, dy = q[1] + q[3] * rounding - y0;
    return dx * (y - ca * y0) < dy * (x - ca * x0);
  }

  // Walk a ray in two-unit steps, also testing the midplane so even a very
  // narrow gap between the two lobes is sampled. Refine each crossing.
  function nextProbe(d, midplane, end) {
    const next = Math.min(d + 2, end);
    return d < midplane && midplane < next ? midplane : next;
  }
  function exteriorBoundary(insideAt, low, high, insideLow) {
    for (let i = 0; i < 9; i++) {
      const mid = (low + high) / 2;
      if (insideAt(mid) === insideLow) low = mid;
      else high = mid;
    }
    return insideLow ? high : low;
  }
  function distanceToPeak(x, y, z, nx, ny, nz, amplitude) {
    if (!amplitude || !insideShell(x, y, z, amplitude)) return 0;
    const insideAt = d => insideShell(x + d * nx, y + d * ny, z + d * nz, amplitude);
    const midplane = -x / nx;
    let low = 0, high = nextProbe(0, midplane, Infinity);
    while (insideAt(high)) {
      low = high;
      high = nextProbe(low, midplane, Infinity);
    }
    return exteriorBoundary(insideAt, low, high, true);
  }

  function sampleExterior(x, y, z, nx, ny, nz, amplitude, reach, fraction) {
    // A ray at the cleft can enter the opposite lobe. Distribute grains only
    // over its exterior intervals, so the complete cloud is exposed at minimum.
    const insideAt = d => insideShell(x + d * nx, y + d * ny, z + d * nz, -amplitude);
    const midplane = -x / nx;
    const intervals = [];
    let start = 0, d = 0, inside = insideAt(0), available = 0;
    while (d < reach) {
      const next = nextProbe(d, midplane, reach);
      const nextInside = insideAt(next);
      if (nextInside !== inside) {
        const edge = exteriorBoundary(insideAt, d, next, inside);
        if (inside) start = edge;
        else {
          intervals.push(start, edge);
          available += edge - start;
        }
        inside = nextInside;
      }
      d = next;
    }
    if (!inside) {
      intervals.push(start, reach);
      available += reach - start;
    }
    let offset = fraction * available;
    for (let j = 0; j < intervals.length; j += 2) {
      const lo = intervals[j], hi = intervals[j + 1];
      if (offset <= hi - lo) return [lo, hi, lo + offset];
      offset -= hi - lo;
    }
    return [0, 0, 0]; // Degenerate point on the seam.
  }

  // Cache a fixed object-space ray per grain: contracted anchor, geometric
  // unit normal, exposed interval and stable position within that interval.
  const rayStride = 9, haloRays = new Float64Array(maxHalo * rayStride);
  let cachedAmplitude = -1, cachedRays = 0;
  function prepareHalo(amplitude, count, haloTravel) {
    if (amplitude !== cachedAmplitude) {
      cachedAmplitude = amplitude;
      cachedRays = 0;
    }
    // Reserve grains in proportion to the projected area beneath the tip.
    // At small amplitudes this avoids a bright knot in the much smaller cap.
    const tipTravel = -2 * tipY * verticalStretch + haloTravelPerAmplitude;
    const relativeReach = (exposedAtPeak + tipTravel * amplitude) / (exposedAtPeak + tipTravel * 2);
    const tipShare = maxTipShare * Math.min(1, relativeReach) ** 2;
    for (let i = cachedRays; i < count; i++) {
      const tipIndex = Math.floor(i * tipShare);
      const atTip = Math.floor((i + 1) * tipShare) > tipIndex;
      const src = atTip ? tipSamples[tipIndex] : halo.model;
      const a = atTip ? 0 : i * 8, k = i * rayStride;
      const fraction = atTip ? src[6] : haloFractions[i];
      const x = src[a], y = src[a + 1], z = src[a + 2], chamber = chamberAt(y);
      const sx = 1 - stretchX(chamber) * amplitude, sy = 1 - verticalStretch * amplitude;
      const sz = 1 - stretchZ(chamber) * amplitude;
      const nx = src[a + 3] / sx, nz = src[a + 5] / sz;
      // Inverse-transpose of the deformation Jacobian. Width and depth also vary with height.
      const shear = chamber > 0 && chamber < 1 ? amplitude * (0.055 * x * nx + 0.1 * z * nz) / 300 : 0;
      const ny = (src[a + 4] + shear) / sy, length = Math.hypot(nx, ny, nz);
      haloRays[k] = x * sx;
      haloRays[k + 1] = y * sy;
      haloRays[k + 2] = z * sz;
      haloRays[k + 3] = nx / length;
      haloRays[k + 4] = ny / length;
      haloRays[k + 5] = nz / length;
      // Sample the widest cloud at contraction. The inward stroke at peak
      // removes the extra travel and leaves exposedAtPeak beyond the shell.
      const reach = exposedAtPeak + haloTravel + distanceToPeak(x * sx, y * sy, z * sz, nx / length, ny / length, nz / length, amplitude);
      haloRays.set(sampleExterior(x * sx, y * sy, z * sz, nx / length, ny / length, nz / length,
        amplitude, reach, fraction), k + 6);
    }
    cachedRays = Math.max(cachedRays, count);
  }

  // Cache the same beat-keyed jitter, along each grain's own ray.
  const haloOffsets = Array.from({length: frameCount}, () =>
    Int8Array.from({length: maxHalo}, () => Math.floor(Math.random() * 29) - 14));
  // Small independent offsets for grains on the shell, in model space.
  const shellOffsets = Array.from({length: frameCount}, () =>
    Int8Array.from({length: 256 * 3}, () => Math.floor(Math.random() * 3) - 1));
  const shellJitter = new Float32Array(shellOffsets[0].length);

  // Extend the same diffusion sequence after sampling the other layers and jitter.
  // The slider reveals a stable prefix of this pool, up to 200% density.
  for (let i = edgePoints.length / 8; i < maxEdgeCount; i++) {
    addSurfacePoint(edgePoints, Math.random() * maxScatter);
  }
  const layers = {outline: geometry(outlinePoints), edge: geometry(edgePoints), center: geometry(centerPoints), halo, text: geometry([])};
  const bodyLayers = [layers.outline, layers.edge, layers.center];
  let letterScale = 1,
    rgb = [1, 0.28, 0.47];
  function setText(points, scale) {
    const data = [];
    letterScale = scale;
    // Lettering floats in the heart's middle plane and shares its camera rotation.
    for (const [px, py] of points) {
      data.push(px * scale, textCentreY - py * scale, 0, 0, 0, 1, 1, Math.random() * tau);
    }
    layers.text = geometry(data, layers.text.visible);
  }

  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
    preserveDrawingBuffer: true,
  });
  const software = gl ? null : canvas.getContext('2d');
  let cornerRadius = 0.5; // Fraction of a grain's side length.
  let cornerRadiusUniform;
  let program, buffer, baseColor, pixelRatio, cameraUniform, viewSizeUniform;
  function initGL() {
    function shader(type, source) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    program = gl.createProgram();
    gl.attachShader(
      program,
      shader(
        gl.VERTEX_SHADER,
        `attribute vec3 pos;
      attribute float tone, diameter;
      uniform float resolution;
      uniform vec2 camera, viewSize;
      varying float light;
      void main(){float depth=camera.x-pos.z;
        vec2 xy=vec2(pos.x,pos.y-camera.y);
        gl_Position=vec4(2.0*xy*${defaultCameraDistance.toFixed(1)}/viewSize,depth-2.0*${nearClip.toFixed(1)},depth);
        gl_PointSize=max(1.0,diameter*resolution*${defaultCameraDistance.toFixed(1)}/max(depth,${nearClip.toFixed(1)})); light=tone;}`,
      ),
    );
    gl.attachShader(
      program,
      shader(
        gl.FRAGMENT_SHADER,
        `precision mediump float;
      uniform vec3 tint; varying float light;
      uniform float cornerRadius;
      void main(){
        vec2 corner=max(abs(gl_PointCoord-vec2(.5))-vec2(.5-cornerRadius),vec2(0.0));
        if(dot(corner,corner)>cornerRadius*cornerRadius) discard;
        gl_FragColor=vec4(tint*light,1.0);}`,
      ),
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, size, offset] of [
      ['pos', 3, 0],
      ['tone', 1, 12],
      ['diameter', 1, 16],
    ]) {
      const loc = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 20, offset);
    }
    baseColor = gl.getUniformLocation(program, 'tint');
    cornerRadiusUniform = gl.getUniformLocation(program, 'cornerRadius');
    pixelRatio = gl.getUniformLocation(program, 'resolution');
    cameraUniform = gl.getUniformLocation(program, 'camera');
    viewSizeUniform = gl.getUniformLocation(program, 'viewSize');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // Leave the gaps between heart grains transparent to the dust layer below.
    gl.clearColor(0, 0, 0, 0);
  }
  if (gl) {
    initGL();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      initGL();
      drawHeart();
    });
  }
  function drawGL(parts, distance, cameraY) {
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(baseColor, rgb);
    gl.uniform1f(cornerRadiusUniform, cornerRadius);
    gl.uniform1f(pixelRatio, resolution);
    gl.uniform2f(cameraUniform, distance, cameraY);
    gl.uniform2f(viewSizeUniform, viewWidth, viewHeight);
    for (const part of parts) {
      if (!part.count) continue;
      gl.bufferData(gl.ARRAY_BUFFER, part.view.subarray(0, part.count * stride), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, part.count);
    }
  }

  const buckets = Array.from({ length: 128 }, () => []);
  function drawSoftware(parts, distance, cameraY) {
    const ctx = software;
    ctx.setTransform(resolution, 0, 0, canvas.height / viewHeight, 0, 0);
    ctx.clearRect(0, 0, viewWidth, viewHeight);
    function queue(data, length) {
      for (let i = 0; i < length; i += stride) {
        if (distance - data[i + 2] < nearClip) continue;
        const bucket = Math.max(0, Math.min(127, Math.floor(((data[i + 2] + 280) / 560) * 128)));
        buckets[bucket].push(data, i);
      }
    }
    for (const part of parts) queue(part.view, part.count * stride);
    for (const bucket of buckets) {
      for (let k = 0; k < bucket.length; k += 2) {
        const data = bucket[k], i = bucket[k + 1];
        const q = defaultCameraDistance / (distance - data[i + 2]);
        const light = data[i + 3];
        ctx.fillStyle = 'rgb(' + rgb.map(v => Math.round(255 * v * light)).join(',') + ')';
        const side = Math.max(1 / resolution, data[i + 4] * q);
        const x = viewWidth / 2 + data[i] * q, y = viewHeight / 2 - (data[i + 1] - cameraY) * q;
        ctx.beginPath();
        ctx.roundRect(x - side / 2, y - side / 2, side, side, cornerRadius * side);
        ctx.fill();
      }
      bucket.length = 0;
    }
  }
  function draw(phase, amplitude, yaw, pitch, countPercent, diameters, distance = defaultCameraDistance, rangeOutline = null, showHalo = true, showBody = true) {
    // Beat deformation is entirely in object space, before the camera rotation.
    const expansion = Math.cos(phase - peakExpansionPhase);
    const beat = expansion * amplitude;
    const expansionFraction = (1 + expansion) / 2;
    const haloTravel = haloTravelPerAmplitude * amplitude;
    const haloTipY = tipY * (1 + verticalStretch * amplitude) - exposedAtPeak - haloTravel * (1 - expansionFraction);
    const taperStartY = tipY * (1 - verticalStretch * amplitude) + 0.5 * tipScatterHeight;
    const sy = 1 + verticalStretch * beat;
    const cy = Math.cos(yaw),
      syaw = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const density = countPercent / 100;
    const lettering = layers.text;
    lettering.count = lettering.visible ? lettering.model.length / 8 : 0;
    for (const part of bodyLayers) {
      const capacity = part === layers.edge ? maxEdgeCount : part.model.length / 8;
      part.count = showBody && part.visible ? Math.min(capacity, Math.round(capacity * density / 2)) : 0;
    }
    halo.count = showHalo && halo.visible ? Math.min(maxHalo, Math.round(baseHaloCount * density)) : 0;
    if (halo.count) prepareHalo(amplitude, halo.count, haloTravel);
    const frame = phase * framesPerBeat / tau;
    const whole = Math.floor(frame);
    const key = (whole % frameCount + frameCount) % frameCount;
    const from = haloOffsets[key], to = haloOffsets[(key + 1) % frameCount];
    const fraction = frame - whole;
    const blend = fraction * fraction * (3 - 2 * fraction);
    const shellFrom = shellOffsets[key], shellTo = shellOffsets[(key + 1) % frameCount];
    const shellJitterScale = Math.min(1, amplitude);
    for (let i = 0; i < shellJitter.length; i++) {
      shellJitter[i] = (shellFrom[i] + blend * (shellTo[i] - shellFrom[i])) * shellJitterScale;
    }
    const jitterScale = maxHaloJitter / 14 * Math.min(1, amplitude);
    function rotateInto(dst, j, x, y, z) {
      const rotatedZ = z * cy - x * syaw;
      dst[j] = x * cy + z * syaw;
      dst[j + 1] = centreY + (y - centreY) * cp - rotatedZ * sp;
      dst[j + 2] = (y - centreY) * sp + rotatedZ * cp;
    }
    function pose(part, n) {
      const isText = part === lettering, isHalo = part === halo;
      // Lift the dimmer edge grains toward the selected color, preserving highlights.
      const edgeLift = part === layers.edge ? 0.55 : 0;
      const src = part.model,
        dst = part.view;
      for (let i = 0, a = 0; i < n; i++, a += 8) {
        const j = i * stride;
        let x = src[a],
          y = src[a + 1],
          z = src[a + 2];
        const rnd = src[a + 7];
        let nx = src[a + 3], ny = src[a + 4], nz = src[a + 5];
        if (isText) {
          x += 0.72 * Math.sin(phase * 2 + rnd);
          y += 0.72 * Math.cos(phase * 3 + rnd);
        } else if (isHalo) {
          const k = i * rayStride, lo = haloRays[k + 6], hi = haloRays[k + 7], base = haloRays[k + 8];
          const jitter = jitterScale * (from[i] + blend * (to[i] - from[i]));
          // Taper the jitter near interval boundaries to avoid piling points up at a cap.
          const room = Math.min(base - lo, hi - base);
          const restingDistance = base + jitter * Math.min(1, room / maxHaloJitter);
          // Move along the 3D normal opposite the heartbeat. Taper the
          // stroke at the anchor so the inner grains keep filling the band.
          const d = restingDistance - expansionFraction * Math.min(haloTravel, restingDistance * 0.5);
          nx = haloRays[k + 3]; ny = haloRays[k + 4]; nz = haloRays[k + 5];
          x = haloRays[k] + d * nx;
          y = haloRays[k + 1] + d * ny;
          z = haloRays[k + 2] + d * nz;
          // Narrow the halo around its moving apex before camera rotation.
          // Ease into the unchanged sides without a seam or a cut in the cloud.
          if (y < taperStartY) {
            const t = Math.max(0, (y - haloTipY) / (taperStartY - haloTipY));
            const taper = t * (2 - t);
            x *= taper;
            z *= taper;
          }
        } else {
          const chamber = chamberAt(y);
          const sx = 1 + stretchX(chamber) * beat, sz = 1 + stretchZ(chamber) * beat;
          const tipFreedom = Math.min(1, Math.max(0, (y - tipY) / tipScatterHeight));
          const extra = 3.5 * (beat + 2) * rnd * rnd * tipFreedom;
          const offset = (i % 256) * 3;
          const freedom = tipFreedom * Math.min(1, rnd * 16);
          x = x * sx + nx * extra + shellJitter[offset] * freedom;
          y = y * sy + ny * extra + shellJitter[offset + 1] * freedom;
          z = z * sz + nz * extra + shellJitter[offset + 2] * freedom;
          nx /= sx; ny /= sy; nz /= sz;
        }
        rotateInto(dst, j, x, y, z);
        const horizontal = nx * cy + nz * syaw,
          deep = nz * cy - nx * syaw;
        const vertical = ny * cp - deep * sp,
          facing = ny * sp + deep * cp;
        const diffuse = Math.max(
          0,
          (-0.45 * horizontal + 0.65 * vertical + 0.58 * facing) / Math.hypot(nx, ny, nz),
        );
        // Keep open black space between dots. Grazing-angle grains pick out
        // the rim; depth dims distant grains without hiding them behind a face.
        const rim = Math.max(0, 1 - Math.abs(facing) / Math.hypot(nx, ny, nz));
        const proximity = Math.max(0, Math.min(1, 0.5 + dst[j + 2] / 400));
        const light = Math.min(1, 0.13 + 0.76 * rim * rim + 0.14 * diffuse + 0.22 * rnd + 0.39 * proximity);
        dst[j + 3] = isText ? 0.96 + 0.04 * proximity : light + edgeLift * (1 - light);
        dst[j + 4] = diameters[src[a + 6] + 1] * (isText ? Math.max(0.8, Math.min(1.35, letterScale)) : 1);
      }
    }
    const parts = [...bodyLayers, lettering, halo];
    for (const part of parts) pose(part, part.count);
    // Track towards the orbit centre while retaining the original front framing.
    const cameraY = centreY * (1 - distance / defaultCameraDistance);
    if (rangeOutline) {
      const corner = [0, 0, 0];
      const points = textCorners.map(([x, y]) => {
        rotateInto(corner, 0, x, y, 0);
        const q = defaultCameraDistance / (distance - corner[2]);
        return [2 * q * corner[0] / viewWidth, -2 * q * (corner[1] - cameraY) / viewHeight].join(',');
      }).join(' ');
      if (rangeOutline.getAttribute('points') !== points) rangeOutline.setAttribute('points', points);
    }
    if (gl) drawGL(parts, distance, cameraY);
    else drawSoftware(parts, distance, cameraY);
  }
  return {
    resize,
    draw,
    setText,
    setLayerVisible(name, visible) {
      layers[name].visible = visible;
    },
    setCornerRadius(radius) {
      cornerRadius = radius;
    },
    setColor(color) {
      rgb = color.map((c) => c / 255);
    },
  };
}
