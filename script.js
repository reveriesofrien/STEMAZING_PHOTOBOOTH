/* STEMAZING Photobooth */

const FRAME_OPTIONS = {
  3: [
    { name: "Frame 1", file: "assets/3/1.png" },
    { name: "Frame 2", file: "assets/3/2.png" }
  ],
  4: [
    { name: "Frame 1", file: "assets/4/3.png" },
    { name: "Frame 2", file: "assets/4/4.png" },
    { name: "Frame 3", file: "assets/4/5.png" },
    { name: "Frame 4", file: "assets/4/6.png" },
    { name: "Frame 5", file: "assets/4/7.png" }
  ]
};

const SHOT_TOTAL = 6;
const COUNTDOWN_SECONDS = 5;
const FRAME_W = 600;
const FRAME_H = 1800;

let chosenLayout = 3;
let photos = [];
let selectedPhotos = [];
let selectedFrame = 0;
let stream = null;
let capturing = false;
let cancelCapture = false;
let frameCache = {};
let detectedSlotsCache = {};

const $ = id => document.getElementById(id);

const video = $("cameraVideo");
const countdown = $("countdown");
const shotCount = $("shotCount");
const shotThumbnails = $("shotThumbnails");
const captureButton = $("captureButton");
const finishShotsButton = $("finishShotsButton");
const photoSelection = $("photoSelection");
const favoritesInstruction = $("favoritesInstruction");
const continueToFramesButton = $("continueToFramesButton");
const frameOptions = $("frameOptions");
const makeStripButton = $("makeStripButton");
const finalCanvas = $("finalCanvas");
const finalCtx = finalCanvas.getContext("2d");

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.remove("active");
  });

  $(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Back buttons
document.querySelectorAll("[data-back]").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.back === "layoutScreen") {
      cancelCapture = true;
      stopCamera();
    }

    showScreen(button.dataset.back);
  });
});

// Navigation
$("startButton").addEventListener("click", () => {
  showScreen("layoutScreen");
});

$("navHome").addEventListener("click", event => {
  event.preventDefault();
  goHome();
});

$("navHomeLink").addEventListener("click", event => {
  event.preventDefault();
  goHome();
});

$("navAbout").addEventListener("click", event => {
  event.preventDefault();
  openInfo(
    "About",
    "STEMAZING Photobooth is a little photo corner made for Caravaan '26. Take your shots, choose your favorites, and keep a pink little memory."
  );
});

$("navPrivacy").addEventListener("click", event => {
  event.preventDefault();
  openInfo(
    "Privacy policy",
    "Your photos are captured in your browser and used to create your photostrip. This page does not upload your photos to a server. Camera access is used while the photobooth is open. Close the page to end the camera session."
  );
});

$("navContact").addEventListener("click", event => {
  event.preventDefault();
  openInfo(
    "Contact",
    "For event or photobooth questions, please contact the STEMAZING / Pink Innovators organizers."
  );
});

$("closeModal").addEventListener("click", () => {
  $("infoModal").classList.remove("open");
});

$("infoModal").addEventListener("click", event => {
  if (event.target === $("infoModal")) {
    $("infoModal").classList.remove("open");
  }
});

function openInfo(title, message) {
  $("modalTitle").textContent = title;
  $("modalText").textContent = message;
  $("infoModal").classList.add("open");
}

function goHome() {
  cancelCapture = true;
  stopCamera();
  showScreen("homeScreen");
}

// Choose 3-photo or 4-photo layout
document.querySelectorAll(".layout-card").forEach(card => {
  card.addEventListener("click", async () => {
    chosenLayout = Number(card.dataset.layout);

    resetSession();
    showScreen("cameraScreen");

    await startCamera();
  });
});

// Camera
async function startCamera() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera is not supported by this browser.");
    }

    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 960 }
        },
        audio: false
      });
    }

    video.srcObject = stream;
    await video.play();

  } catch (error) {
    countdown.textContent = "";

    $("cameraScreen").querySelector(".muted").textContent =
      "Please allow camera access in your browser settings, then try again.";

    console.error("Camera error:", error);
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }

  stream = null;
  video.srcObject = null;
}

// Capture controls
captureButton.addEventListener("click", capturePhotos);

finishShotsButton.addEventListener("click", () => {
  if (capturing) {
    cancelCapture = true;
  } else if (photos.length >= chosenLayout) {
    goToFavorites();
  }
});

async function capturePhotos() {
  if (capturing) return;

  if (!stream) {
    await startCamera();
  }

  if (!stream) return;

  if (video.readyState < 2) {
    await new Promise(resolve => {
      video.addEventListener("loadeddata", resolve, { once: true });
    });
  }

  photos = [];
  selectedPhotos = [];
  cancelCapture = false;
  capturing = true;

  captureButton.disabled = true;
  finishShotsButton.disabled = false;
  captureButton.textContent = "TAKING PHOTOS...";

  renderShotThumbnails();

  for (let i = 0; i < SHOT_TOTAL; i++) {
    if (cancelCapture) break;

    $("cameraScreen").querySelector(".muted").textContent =
      `Shot ${i + 1} of ${SHOT_TOTAL} · get ready!`;

    for (let sec = COUNTDOWN_SECONDS; sec > 0; sec--) {
      if (cancelCapture) break;

      countdown.textContent = sec;
      await wait(1000);
    }

    if (cancelCapture) break;

    countdown.textContent = "♡";
    await wait(180);

    takePhoto();
    renderShotThumbnails();

    countdown.textContent = "";
    await wait(450);
  }

  capturing = false;
  captureButton.disabled = false;
  captureButton.textContent = "TAKE AGAIN";

  finishShotsButton.disabled = photos.length < chosenLayout;
  finishShotsButton.textContent = "STOP & CHOOSE PHOTOS";

  if (photos.length >= chosenLayout) {
    $("cameraScreen").querySelector(".muted").textContent =
      `You have ${photos.length} shots. Choose ${chosenLayout} favorites for your strip.`;

    goToFavorites();
  } else {
    $("cameraScreen").querySelector(".muted").textContent =
      `You need at least ${chosenLayout} shots. Tap START PHOTO SESSION to try again.`;
  }
}

// Capture image and mirror it to match the live preview
function takePhoto() {
  const canvas = document.createElement("canvas");

  canvas.width = 800;
  canvas.height = 600;

  const ctx = canvas.getContext("2d");

  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);

  ctx.drawImage(
    video,
    0,
    0,
    canvas.width,
    canvas.height
  );

  photos.push(canvas.toDataURL("image/png"));
}

// Shot thumbnails
function renderShotThumbnails() {
  shotCount.textContent = photos.length;
  shotThumbnails.innerHTML = "";

  for (let i = 0; i < SHOT_TOTAL; i++) {
    const tile = document.createElement("div");
    tile.className = "shot-thumb";

    if (photos[i]) {
      const img = document.createElement("img");
      img.src = photos[i];
      img.alt = `Shot ${i + 1}`;

      tile.appendChild(img);
    } else {
      tile.textContent = String(i + 1).padStart(2, "0");
    }

    shotThumbnails.appendChild(tile);
  }
}

// Reset session
function resetSession() {
  cancelCapture = true;

  photos = [];
  selectedPhotos = [];
  selectedFrame = 0;

  countdown.textContent = "";

  captureButton.disabled = false;
  captureButton.textContent = "START PHOTO SESSION";

  finishShotsButton.disabled = true;
  finishShotsButton.textContent = "STOP & CHOOSE PHOTOS";

  $("cameraScreen").querySelector(".muted").textContent =
    "The camera automatically takes 6 shots.";

  renderShotThumbnails();
}

// Favorites selection
function goToFavorites() {
  if (photos.length < chosenLayout) return;

  cancelCapture = true;

  favoritesInstruction.textContent =
    `Choose ${chosenLayout} photos from your ${photos.length} shots.`;

  selectedPhotos = [];
  continueToFramesButton.disabled = true;
  photoSelection.innerHTML = "";

  photos.forEach((src, index) => {
    const card = document.createElement("button");

    card.type = "button";
    card.className = "photo-choice";

    const img = document.createElement("img");
    img.src = src;
    img.alt = `Photo ${index + 1}`;

    const label = document.createElement("span");
    label.className = "photo-number";
    label.textContent = `PHOTO ${index + 1}`;

    const check = document.createElement("span");
    check.className = "photo-check";
    check.textContent = "✓";

    card.append(img, check, label);

    card.addEventListener("click", () => {
      const found = selectedPhotos.indexOf(index);

      if (found >= 0) {
        selectedPhotos.splice(found, 1);
        card.classList.remove("selected");
      } else {
        if (selectedPhotos.length >= chosenLayout) return;

        selectedPhotos.push(index);
        card.classList.add("selected");
      }

      favoritesInstruction.textContent =
        `${selectedPhotos.length} / ${chosenLayout} selected. Choose ${chosenLayout} photos.`;

      continueToFramesButton.disabled =
        selectedPhotos.length !== chosenLayout;
    });

    photoSelection.appendChild(card);
  });

  showScreen("favoritesScreen");
}

continueToFramesButton.addEventListener("click", () => {
  selectedPhotos.sort((a, b) => a - b);

  selectedFrame = 0;

  renderFrameOptions();
  drawPhotostrip(finalCanvas, finalCtx);

  showScreen("frameScreen");
});

// Frame selection
function renderFrameOptions() {
  frameOptions.innerHTML = "";

  FRAME_OPTIONS[chosenLayout].forEach((frame, index) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className =
      "frame-option" + (index === selectedFrame ? " selected" : "");

    const imageWrap = document.createElement("div");
    imageWrap.className = "frame-thumb";

    const img = document.createElement("img");
    img.src = frame.file;
    img.alt = frame.name;

    img.onerror = () => {
      imageWrap.textContent = "Frame image not found";
    };

    imageWrap.appendChild(img);

    const name = document.createElement("span");
    name.className = "frame-name";
    name.textContent = frame.name;

    button.append(imageWrap, name);

    button.addEventListener("click", async () => {
      selectedFrame = index;

      frameOptions.querySelectorAll(".frame-option").forEach(el => {
        el.classList.remove("selected");
      });

      button.classList.add("selected");

      await drawPhotostrip(finalCanvas, finalCtx);
    });

    frameOptions.appendChild(button);
  });
}

// Create final strip
makeStripButton.addEventListener("click", async () => {
  await drawPhotostrip(finalCanvas, finalCtx);
  showScreen("previewScreen");
});

// Download
$("downloadButton").addEventListener("click", async () => {
  await drawPhotostrip(finalCanvas, finalCtx);

  const link = document.createElement("a");

  link.download = "STEMAZING-photostrip.png";
  link.href = finalCanvas.toDataURL("image/png");

  link.click();
});

// Start again
$("retakeButton").addEventListener("click", () => {
  resetSession();
  showScreen("layoutScreen");
});

// Draw photos and selected frame
async function drawPhotostrip(canvas, ctx) {
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;

  ctx.clearRect(0, 0, FRAME_W, FRAME_H);

  const frame = FRAME_OPTIONS[chosenLayout][selectedFrame];
  const frameImage = await loadImage(frame.file);

  const slots = await getPhotoSlots(
    frameImage,
    frame.file,
    chosenLayout
  );

  ctx.fillStyle = "#fff4f8";
  ctx.fillRect(0, 0, FRAME_W, FRAME_H);

  for (let i = 0; i < chosenLayout; i++) {
    const photo = await loadImage(photos[selectedPhotos[i]]);
    const slot = slots[i];

    drawImageCover(
      ctx,
      photo,
      slot.x,
      slot.y,
      slot.width,
      slot.height
    );
  }

  // Create a frame overlay and make its black photo openings transparent.
  const overlayCanvas = document.createElement("canvas");

  overlayCanvas.width = FRAME_W;
  overlayCanvas.height = FRAME_H;

  const overlayCtx = overlayCanvas.getContext("2d", {
    willReadFrequently: true
  });

  overlayCtx.drawImage(frameImage, 0, 0, FRAME_W, FRAME_H);

  const imageData = overlayCtx.getImageData(
    0, 0, FRAME_W, FRAME_H
  );

  const pixels = imageData.data;

  for (const slot of slots) {
    const left = Math.max(0, Math.floor(slot.x));
    const top = Math.max(0, Math.floor(slot.y));
    const right = Math.min(
      FRAME_W,
      Math.ceil(slot.x + slot.width)
    );
    const bottom = Math.min(
      FRAME_H,
      Math.ceil(slot.y + slot.height)
    );

    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const p = (y * FRAME_W + x) * 4;

        if (
          pixels[p] < 32 &&
          pixels[p + 1] < 32 &&
          pixels[p + 2] < 32
        ) {
          pixels[p + 3] = 0;
        }
      }
    }
  }

  overlayCtx.putImageData(imageData, 0, 0);
  ctx.drawImage(overlayCanvas, 0, 0);
}

// Detect the black photo openings in the frame PNG.
async function getPhotoSlots(frameImage, framePath, count) {
  if (detectedSlotsCache[framePath]) {
    return detectedSlotsCache[framePath];
  }

  const scan = document.createElement("canvas");
  const scale = 4;

  scan.width = Math.ceil(FRAME_W / scale);
  scan.height = Math.ceil(FRAME_H / scale);

  const sctx = scan.getContext("2d", {
    willReadFrequently: true
  });

  sctx.drawImage(
    frameImage,
    0, 0,
    scan.width,
    scan.height
  );

  const data = sctx.getImageData(
    0, 0,
    scan.width,
    scan.height
  ).data;

  const w = scan.width;
  const h = scan.height;

  const black = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;

      if (
        data[p] < 32 &&
        data[p + 1] < 32 &&
        data[p + 2] < 32 &&
        data[p + 3] > 220
      ) {
        black[y * w + x] = 1;
      }
    }
  }

  const seen = new Uint8Array(w * h);
  const components = [];
  const queue = new Int32Array(w * h);

  for (let start = 0; start < black.length; start++) {
    if (!black[start] || seen[start]) continue;

    let head = 0;
    let tail = 0;

    queue[tail++] = start;
    seen[start] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;

    while (head < tail) {
      const n = queue[head++];
      const x = n % w;
      const y = (n / w) | 0;

      area++;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);

      const neighbors = [
        n - 1,
        n + 1,
        n - w,
        n + w
      ];

      for (const q of neighbors) {
        if (q < 0 || q >= black.length) continue;

        if (
          (q === n - 1 && x === 0) ||
          (q === n + 1 && x === w - 1)
        ) {
          continue;
        }

        if (black[q] && !seen[q]) {
          seen[q] = 1;
          queue[tail++] = q;
        }
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;

    if (
      area > 500 &&
      bw > 55 &&
      bh > 35 &&
      bw / bh > 0.45 &&
      bw / bh < 2.8
    ) {
      components.push({
        x: minX * scale,
        y: minY * scale,
        width: bw * scale,
        height: bh * scale,
        area
      });
    }
  }

  components.sort((a, b) => b.area - a.area);

  let slots = components
    .slice(0, count)
    .sort((a, b) => a.y - b.y);

  // Backup slot positions for 600 x 1800 frame templates.
  if (slots.length !== count) {
    slots = count === 3
      ? [
          { x: 60, y: 240, width: 480, height: 460 },
          { x: 60, y: 720, width: 480, height: 472 },
          { x: 64, y: 1210, width: 480, height: 458 }
        ]
      : [
          { x: 36, y: 342, width: 528, height: 296 },
          { x: 36, y: 664, width: 528, height: 296 },
          { x: 36, y: 984, width: 528, height: 296 },
          { x: 36, y: 1305, width: 528, height: 294 }
        ];
  }

  // Slight inset to preserve black outlines around the windows.
  slots = slots.map(slot => ({
    x: slot.x + 2,
    y: slot.y + 2,
    width: slot.width - 4,
    height: slot.height - 4
  }));

  detectedSlotsCache[framePath] = slots;

  return slots;
}

// Crop image to fill its photo opening.
function drawImageCover(ctx, image, x, y, width, height) {
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;

  const scale = Math.max(
    width / iw,
    height / ih
  );

  const sw = width / scale;
  const sh = height / scale;

  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;

  ctx.drawImage(
    image,
    sx, sy,
    sw, sh,
    x, y,
    width, height
  );
}

// Load and cache images.
function loadImage(src) {
  if (frameCache[src]) {
    return Promise.resolve(frameCache[src]);
  }

  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => {
      frameCache[src] = image;
      resolve(image);
    };

    image.onerror = () => {
      reject(new Error(`Image not found: ${src}`));
    };

    image.src = src;
  });
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}