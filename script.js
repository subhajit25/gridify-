const fileInput = document.getElementById("fileInput");
const dropzone = document.getElementById("dropzone");
const editorWrapper = document.getElementById("editorWrapper");
const canvas = document.getElementById("cropCanvas");
const ctx = canvas.getContext("2d");

const gridButtons = document.getElementById("gridButtons");
const ratioButtons = document.getElementById("ratioButtons");
const zoomSlider = document.getElementById("zoomSlider");
const zoomValue = document.getElementById("zoomValue");
const resetBtn = document.getElementById("resetBtn");
const splitBtn = document.getElementById("splitBtn");
const tilesContainer = document.getElementById("tilesContainer");
const downloadZipBtn = document.getElementById("downloadZipBtn");

// App State
const state = {
  image: null,
  cols: 3,
  rows: 2,
  tileRatio: 1, // 1 = 1:1 square, 0.8 = 4:5 portrait (width / height)
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  isDragging: false,
  startX: 0,
  startY: 0,
  tiles: [] // Stores generated { order, dataUrl, filename }
};

// --- Image Upload & Drag/Drop ---
dropzone.addEventListener("click", () => fileInput.click());

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file) loadImage(file);
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) loadImage(file);
});

function loadImage(file) {
  if (!file.type.startsWith("image/")) {
    alert("Please select a valid image file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      state.image = img;
      dropzone.classList.add("hidden");
      editorWrapper.classList.remove("hidden");
      resetTransform();
      setupCanvas();
      renderPreview();
      splitImage(); // Automatically generate initial tiles
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
}

// --- Canvas Setup & Rendering ---
function setupCanvas() {
  const maxWidth = 540;
  const maxHeight = 440;
  const totalAspect = (state.cols * state.tileRatio) / state.rows;

  let width = maxWidth;
  let height = width / totalAspect;

  if (height > maxHeight) {
    height = maxHeight;
    width = height * totalAspect;
  }

  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
}

function getBaseCoverSize() {
  const imgAspect = state.image.width / state.image.height;
  const canvasAspect = canvas.width / canvas.height;

  let drawW, drawH;
  if (imgAspect > canvasAspect) {
    drawH = canvas.height;
    drawW = drawH * imgAspect;
  } else {
    drawW = canvas.width;
    drawH = drawW / imgAspect;
  }
  return { drawW, drawH };
}

function clampOffsets() {
  const { drawW, drawH } = getBaseCoverSize();
  const scaledW = drawW * state.zoom;
  const scaledH = drawH * state.zoom;

  const maxOffsetX = Math.max(0, (scaledW - canvas.width) / 2);
  const maxOffsetY = Math.max(0, (scaledH - canvas.height) / 2);

  state.offsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, state.offsetX));
  state.offsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, state.offsetY));
}

function renderPreview() {
  if (!state.image) return;

  clampOffsets();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const { drawW, drawH } = getBaseCoverSize();
  const scaledW = drawW * state.zoom;
  const scaledH = drawH * state.zoom;

  const x = (canvas.width - scaledW) / 2 + state.offsetX;
  const y = (canvas.height - scaledH) / 2 + state.offsetY;

  ctx.drawImage(state.image, x, y, scaledW, scaledH);

  // Draw Grid Lines Overlay
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 2;

  const tileW = canvas.width / state.cols;
  const tileH = canvas.height / state.rows;

  for (let c = 1; c < state.cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * tileW, 0);
    ctx.lineTo(c * tileW, canvas.height);
    ctx.stroke();
  }

  for (let r = 1; r < state.rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * tileH);
    ctx.lineTo(canvas.width, r * tileH);
    ctx.stroke();
  }
}

// --- Pan & Zoom Interactions ---
canvas.addEventListener("pointerdown", (e) => {
  state.isDragging = true;
  state.startX = e.clientX - state.offsetX;
  state.startY = e.clientY - state.offsetY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener("pointermove", (e) => {
  if (!state.isDragging) return;
  state.offsetX = e.clientX - state.startX;
  state.offsetY = e.clientY - state.startY;
  renderPreview();
});

canvas.addEventListener("pointerup", () => {
  state.isDragging = false;
});

zoomSlider.addEventListener("input", () => {
  state.zoom = parseFloat(zoomSlider.value);
  zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
  renderPreview();
});

function resetTransform() {
  state.zoom = 1;
  state.offsetX = 0;
  state.offsetY = 0;
  zoomSlider.value = "1";
  zoomValue.textContent = "100%";
}

resetBtn.addEventListener("click", () => {
  resetTransform();
  renderPreview();
});

// --- Grid & Ratio Selectors ---
gridButtons.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;

  gridButtons.querySelectorAll(".chip").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  state.rows = parseInt(btn.dataset.rows, 10);

  setupCanvas();
  renderPreview();
  splitImage();
});

ratioButtons.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;

  ratioButtons.querySelectorAll(".chip").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  state.tileRatio = parseFloat(btn.dataset.ratio);

  setupCanvas();
  renderPreview();
  splitImage();
});

// --- High-Resolution Slicing ---
splitBtn.addEventListener("click", splitImage);

function splitImage() {
  if (!state.image) return;

  const { drawW, drawH } = getBaseCoverSize();
  const scaledW = drawW * state.zoom;
  const scaledH = drawH * state.zoom;

  // Position of image relative to preview canvas
  const imgX = (canvas.width - scaledW) / 2 + state.offsetX;
  const imgY = (canvas.height - scaledH) / 2 + state.offsetY;

  // Scale factor from preview canvas pixels -> original image pixels
  const scaleToSourceX = state.image.width / scaledW;
  const scaleToSourceY = state.image.height / scaledH;

  const previewTileW = canvas.width / state.cols;
  const previewTileH = canvas.height / state.rows;

  // Instagram recommended high-res dimensions
  const outWidth = 1080;
  const outHeight = Math.round(outWidth / state.tileRatio);

  const offscreen = document.createElement("canvas");
  offscreen.width = outWidth;
  offscreen.height = outHeight;
  const offCtx = offscreen.getContext("2d");

  state.tiles = [];
  tilesContainer.innerHTML = "";
  tilesContainer.classList.remove("empty-state");

  const totalTiles = state.cols * state.rows;

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const index = r * state.cols + c;
      const postOrder = totalTiles - index; // Bottom-right is #1

      // Source crop box on original image
      const sx = (c * previewTileW - imgX) * scaleToSourceX;
      const sy = (r * previewTileH - imgY) * scaleToSourceY;
      const sw = previewTileW * scaleToSourceX;
      const sh = previewTileH * scaleToSourceY;

      offCtx.clearRect(0, 0, outWidth, outHeight);
      offCtx.drawImage(state.image, sx, sy, sw, sh, 0, 0, outWidth, outHeight);

      const dataUrl = offscreen.toDataURL("image/jpeg", 0.95);
      const filename = `grid-post-${String(postOrder).padStart(2, "0")}.jpg`;

      state.tiles.push({ order: postOrder, dataUrl, filename });

      // Render Tile Preview Card
      const card = document.createElement("div");
      card.className = "tile-card";
      card.innerHTML = `
        <img src="${dataUrl}" alt="Tile ${postOrder}" />
        <span class="tile-badge">#${postOrder}</span>
        <a class="tile-download" href="${dataUrl}" download="${filename}">Download</a>
      `;
      tilesContainer.appendChild(card);
    }
  }

  downloadZipBtn.disabled = false;
}

// --- Batch Download as ZIP ---
downloadZipBtn.addEventListener("click", async () => {
  if (!state.tiles.length || typeof JSZip === "undefined") return;

  downloadZipBtn.disabled = true;
  downloadZipBtn.textContent = "Zipping...";

  const zip = new JSZip();
  state.tiles.forEach((tile) => {
    const base64Data = tile.dataUrl.split(",")[1];
    zip.file(tile.filename, base64Data, { base64: true });
  });

  const blob = await zip.generateAsync({ type: "blob" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `instagram-grid-${state.cols}x${state.rows}.zip`;
  link.click();
  URL.revokeObjectURL(link.href);

  downloadZipBtn.disabled = false;
  downloadZipBtn.textContent = "Download All (ZIP)";
});