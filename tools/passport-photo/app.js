// ===== Passport Photo Standards =====
const STANDARDS = [
  { id: 'us',  name: 'US Passport',    w: 50.8, h: 50.8, label: '2 × 2 in (51 × 51 mm)' },
  { id: 'cn1', name: 'China 1-inch',   w: 25,   h: 35,   label: '25 × 35 mm' },
  { id: 'cn2', name: 'China 2-inch',   w: 35,   h: 49,   label: '35 × 49 mm' },
  { id: 'eu',  name: 'EU / UK',        w: 35,   h: 45,   label: '35 × 45 mm' },
  { id: 'jp',  name: 'Japan',          w: 35,   h: 45,   label: '35 × 45 mm' },
  { id: 'au',  name: 'Australia',      w: 35,   h: 45,   label: '35 × 45 mm' },
  { id: 'ca',  name: 'Canada',         w: 50,   h: 70,   label: '50 × 70 mm' },
  { id: 'kr',  name: 'South Korea',    w: 35,   h: 45,   label: '35 × 45 mm' },
  { id: 'in',  name: 'India',          w: 50.8, h: 50.8, label: '2 × 2 in (51 × 51 mm)' },
  { id: 'custom', name: 'Custom Size', w: 35,   h: 45,   label: 'Define width x height', isCustom: true },
];

// Paper sizes in mm
const PAPERS = [
  { id: '4x6',    name: '4 × 6 in',           w: 101.6, h: 152.4 },
  { id: '5x7',    name: '5 × 7 in',           w: 127.0, h: 177.8 },
  { id: '6x8',    name: '6 × 8 in',           w: 152.4, h: 203.2 },
  { id: 'a5',     name: 'A5 (148 × 210 mm)',   w: 148,   h: 210   },
  { id: 'a4',     name: 'A4 (210 × 297 mm)',   w: 210,   h: 297   },
  { id: 'letter', name: 'US Letter (8.5 × 11)', w: 215.9, h: 279.4 },
  { id: '8x10',   name: '8 × 10 in',          w: 203.2, h: 254.0 },
  { id: 'a3',     name: 'A3 (297 × 420 mm)',   w: 297,   h: 420   },
];

// Border / gutter presets
const BORDER_PRESETS = [
  { id: 'compact',  name: 'Compact (Crop marks)', gutterMm: 0, align: 'center', desc: 'Zero gap, small guide marks around boundaries' },
  { id: 'dotted',   name: 'Compact (Dotted borders)', gutterMm: 0, align: 'center', desc: 'Zero gap, full dashed lines directly bordering photos' },
  { id: 'standard', name: 'Spaced (2mm gap)', gutterMm: 2, align: 'center', desc: 'Centered layout with 2mm cutting space' },
];

const DPI = 300;
const MAX_QUANTITY = 1500;

// ===== State =====
let state = {
  standard: STANDARDS[0],
  cropper: null,
  // IDs are allocated only by saveCurrentCrop, for manual and automatic crops alike.
  photos: [],
  nextPhotoId: 1,
  currentPhotoId: null,
  currentPhotoRemoved: false,
  currentImageURL: null,
  cropReady: false,
  paper: PAPERS[0],
  borderPreset: BORDER_PRESETS[0],
  orientation: 'landscape',
  step: 1,
  isAddingAnother: false,
  addingFromStep: 2,
  printPage: 0,
  pageCount: 0,
  downloading: false,
};

// ===== DOM References =====
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ===== Initialize =====
function init() {
  renderStandards();
  renderPapers();
  renderBorderPresets();
  bindEvents();
  const url = new URL(window.location);
  if (url.searchParams.has('step')) url.searchParams.set('step', 1);
  if (url.protocol !== 'file:') window.history.replaceState({ step: 1 }, '', url);
}

// ===== Render =====
function renderStandards() {
  const grid = $('#standard-grid');
  grid.innerHTML = STANDARDS.map((s, i) => `
    <button type="button" class="standard-option${i === 0 ? ' selected' : ''}" data-id="${s.id}" aria-pressed="${i === 0}">
      <span class="std-name">${s.name}</span>
      <span class="std-size">${s.label}</span>
    </button>
  `).join('');
}

function renderPapers() {
  $('#paper-select').innerHTML = PAPERS.map(p =>
    `<option value="${p.id}">${p.name}</option>`
  ).join('');
}

function renderBorderPresets() {
  const container = $('#border-presets');
  container.innerHTML = BORDER_PRESETS.map((b, i) => `
    <button type="button" class="border-option${i === 0 ? ' selected' : ''}" data-id="${b.id}" aria-pressed="${i === 0}">
      <span class="border-name">${b.name}</span>
      <span class="border-desc">${b.desc}</span>
    </button>
  `).join('');
}

function renderPhotoBank() {
  const bank = $('#photo-bank');
  bank.hidden = !state.photos.length;
  $('#photo-bank-empty').hidden = Boolean(state.photos.length);
  bank.replaceChildren(...state.photos.map(photo => {
    const row = document.createElement('div');
    row.className = 'photo-bank-item';
    row.dataset.id = photo.id;
    row.innerHTML = `
      <img alt="">
      <div class="photo-bank-info">
        <input type="text" class="photo-label-input" placeholder="Name" maxlength="60">
      </div>
      <button type="button" class="photo-bank-remove">×</button>
    `;
    row.querySelector('img').src = photo.thumbnail;
    const label = row.querySelector('input');
    label.value = photo.label;
    label.setAttribute('aria-label', `Name for photo ${photo.id}`);
    const remove = row.querySelector('button');
    remove.setAttribute('aria-label', `Remove ${photo.label}`);
    label.addEventListener('change', () => {
      photo.label = label.value.trim() || `Person ${photo.id}`;
      label.value = photo.label;
      remove.setAttribute('aria-label', `Remove ${photo.label}`);
    });
    remove.addEventListener('click', () => {
      state.photos = state.photos.filter(p => p.id !== photo.id);
      if (state.currentPhotoId === photo.id) {
        state.currentPhotoId = null;
        state.currentPhotoRemoved = true;
      }
      setStatus(`${photo.label} removed from the print list.`);
      renderPhotoBank();
      updateCropStepButtons();
      ($('#photo-bank .photo-bank-remove') || $('#btn-add-photo')).focus();
    });
    return row;
  }));
}

function renderQuantityControls() {
  const container = $('#qty-controls');
  container.replaceChildren(...state.photos.map(photo => {
    const row = document.createElement('div');
    row.className = 'qty-row';
    row.dataset.id = photo.id;
    row.innerHTML = `
      <img alt="" class="qty-thumb">
      <span class="qty-label"></span>
      <div class="qty-spinner">
        <button type="button" class="qty-btn qty-minus">−</button>
        <span class="qty-value" aria-live="polite"></span>
        <button type="button" class="qty-btn qty-plus">+</button>
      </div>
    `;
    row.querySelector('img').src = photo.thumbnail;
    row.querySelector('.qty-label').textContent = photo.label;
    const minus = row.querySelector('.qty-minus');
    const plus = row.querySelector('.qty-plus');
    minus.setAttribute('aria-label', `Fewer copies of ${photo.label}`);
    plus.setAttribute('aria-label', `More copies of ${photo.label}`);
    const value = row.querySelector('.qty-value');
    const update = () => {
      value.textContent = photo.qty;
      minus.disabled = photo.qty === 0;
      plus.disabled = photo.qty === MAX_QUANTITY;
    };
    const change = delta => {
      photo.qty = Math.max(0, Math.min(MAX_QUANTITY, photo.qty + delta));
      photo.autoFill = false;
      update();
      renderPrintPreview();
    };
    minus.addEventListener('click', () => change(-1));
    plus.addEventListener('click', () => change(1));
    update();
    return row;
  }));
}

// ===== Event Binding =====
function bindEvents() {
  // File upload
  $('#file-input').addEventListener('change', handleFileSelect);

  const uploadArea = $('#upload-area');
  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });
  uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  });

  // One set of physical dimensions per print job.
  const custom = $('#custom-size-inputs');
  const applyStandard = (next) => {
    const dimensionsChanged = state.standard.w !== next.w || state.standard.h !== next.h;
    if (dimensionsChanged && state.photos.length &&
        (state.isAddingAnother || !confirm('Changing the photo size clears the photos already added. Continue?'))) return false;
    state.standard = next;
    if (dimensionsChanged) {
      state.photos = [];
      state.currentPhotoId = null;
      state.currentPhotoRemoved = false;
      renderPhotoBank();
      if (state.cropper) initCropper();
    }
    return true;
  };
  const getCustom = () => {
    const w = $('#custom-w').valueAsNumber;
    const h = $('#custom-h').valueAsNumber;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 10 || h < 10 || w > 420 || h > 420) return null;
    return { ...STANDARDS.find(s => s.id === 'custom'), w, h };
  };
  $('#standard-grid').addEventListener('click', (e) => {
    const option = e.target.closest('.standard-option');
    if (!option || state.isAddingAnother) return;
    const next = STANDARDS.find(s => s.id === option.dataset.id);
    if (!applyStandard(next.isCustom ? getCustom() || next : next)) return;
    $$('.standard-option').forEach(el => {
      el.classList.toggle('selected', el === option);
      el.setAttribute('aria-pressed', el === option);
    });
    custom.style.display = next.isCustom ? 'flex' : 'none';
    if (next.isCustom) {
      $('#custom-w').value = state.standard.w;
      $('#custom-h').value = state.standard.h;
    }
    updateUploadButton();
  });

  function updateCustomSize() {
    if (!state.standard.isCustom) return;
    const next = getCustom();
    if (!next) {
      setStatus('Enter a width and height from 10 to 420 mm.', true);
      updateUploadButton();
      return;
    }
    if (!applyStandard(next)) {
      $('#custom-w').value = state.standard.w;
      $('#custom-h').value = state.standard.h;
    }
    setStatus('');
    updateUploadButton();
  }
  ['#custom-w', '#custom-h'].forEach(id => {
    $(id).addEventListener('input', updateUploadButton);
    $(id).addEventListener('change', updateCustomSize);
  });

  // Navigation
  $('#nav-back-link').addEventListener('click', (e) => {
    if (state.currentImageURL || state.photos.length > 0) {
      if (!confirm('You will lose your current progress. Are you sure you want to leave?')) {
        e.preventDefault();
      }
    }
  });
  $('#nav-title-link').addEventListener('click', () => {
    if (state.currentImageURL || state.photos.length > 0) {
      if (confirm('You will lose your current progress. Are you sure you want to start over?')) {
        window.location.reload();
      }
    } else {
      window.location.reload();
    }
  });

  $('#btn-to-crop').addEventListener('click', () => goToStep(2));
  $('#btn-back-upload').addEventListener('click', () => goToStep(1));
  $('#btn-add-photo').addEventListener('click', addCurrentCrop);
  $('#btn-add-another').addEventListener('click', resetForAnotherPhoto);
  $('#btn-to-print').addEventListener('click', goToPrint);
  $('#btn-back-crop').addEventListener('click', () => goToStep(2));
  $('#btn-add-from-print').addEventListener('click', resetForAnotherPhoto);
  $('#btn-cancel-add').addEventListener('click', () => {
    state.isAddingAnother = false;
    goToStep(state.addingFromStep);
  });

  window.addEventListener('popstate', (e) => {
    const step = e.state?.step || 1;
    goToStep(step, false);
  });

  function layoutChanged() {
    state.printPage = 0;
    refreshAutoQuantity();
    renderQuantityControls();
    renderPrintPreview();
  }

  $('#paper-select').addEventListener('change', (e) => {
    state.paper = PAPERS.find(p => p.id === e.target.value);
    layoutChanged();
  });
  $('#orientation-select').addEventListener('change', (e) => {
    state.orientation = e.target.value;
    layoutChanged();
  });
  $('#border-presets').addEventListener('click', (e) => {
    const option = e.target.closest('.border-option');
    if (!option) return;
    $$('.border-option').forEach(el => {
      el.classList.toggle('selected', el === option);
      el.setAttribute('aria-pressed', el === option);
    });
    state.borderPreset = BORDER_PRESETS.find(b => b.id === option.dataset.id);
    layoutChanged();
  });
  $('#btn-prev-page').addEventListener('click', () => {
    state.printPage--;
    renderPrintPreview();
  });
  $('#btn-next-page').addEventListener('click', () => {
    state.printPage++;
    renderPrintPreview();
  });

  // Download
  $('#btn-download').addEventListener('click', downloadPrint);
}

// ===== File Handling =====
function setStatus(message, error = false) {
  const status = $('#tool-status');
  status.textContent = message;
  status.classList.toggle('error', error);
  status.hidden = !message;
}

function updateUploadButton() {
  const invalidSize = state.standard.isCustom &&
    (!$('#custom-w').validity.valid || !$('#custom-h').validity.valid);
  $('#btn-to-crop').disabled = state.isAddingAnother || !state.currentImageURL || invalidSize;
}

function handleFileSelect(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) loadFile(file);
}

let selectedFileVersion = 0;
async function loadFile(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    setStatus('Choose a JPG, PNG or WebP photo.', true);
    return;
  }
  const version = ++selectedFileVersion;
  const candidate = URL.createObjectURL(file);
  const image = new Image();
  image.src = candidate;
  try {
    await image.decode();
    if (version !== selectedFileVersion || state.step !== 1) {
      URL.revokeObjectURL(candidate);
      return;
    }
  } catch {
    URL.revokeObjectURL(candidate);
    if (version === selectedFileVersion && state.step === 1) {
      setStatus('This file could not be opened as an image. Try another JPG, PNG or WebP.', true);
    }
    return;
  }

  destroyCropper();
  if (state.currentImageURL) URL.revokeObjectURL(state.currentImageURL);
  state.currentImageURL = candidate;
  state.currentPhotoId = null;
  state.isAddingAnother = false;
  $('#preview-img').src = candidate;
  const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
  $('#file-info').textContent = file.name + ' · ' + image.naturalWidth + ' × ' + image.naturalHeight + ' px · ' + sizeMB + ' MB';
  refreshUploadState();
  setStatus('');
}

function refreshUploadState() {
  const adding = state.isAddingAnother;
  const loaded = Boolean(state.currentImageURL) && !adding;
  $('#cancel-add-container').style.display = adding ? 'block' : 'none';
  $('#upload-title').textContent = adding ? "Upload the next person’s photo" : loaded ? 'Photo loaded' : 'Drop your photo here';
  $('#upload-subtitle').textContent = loaded ? 'Drop or browse to replace this photo' : 'or click to browse · JPG, PNG or WebP';
  $('#image-preview').classList.toggle('visible', loaded);
  $$('.standard-option').forEach(el => el.disabled = adding);
  $('#custom-w').disabled = adding;
  $('#custom-h').disabled = adding;
  $('#size-note').hidden = !adding;
  updateUploadButton();
}

// ===== Step Navigation =====
function goToStep(n, pushHistory = true) {
  if (n === 2 && !state.currentImageURL && !state.photos.length) n = 1;
  if (n === 3 && !state.photos.length) n = state.currentImageURL ? 2 : 1;
  if (n !== 1) {
    selectedFileVersion++;
    state.isAddingAnother = false;
  }
  if (n !== 2) destroyCropper();

  const changed = state.step !== n;
  state.step = n;
  $$('.step-panel').forEach(p => p.classList.remove('active'));
  $(`#step-${n}`).classList.add('active');

  $$('.stepper-step').forEach(s => {
    const stepNum = Number(s.dataset.step);
    s.classList.toggle('active', stepNum === n);
    s.classList.toggle('done', stepNum < n);
    if (stepNum === n) s.setAttribute('aria-current', 'step');
    else s.removeAttribute('aria-current');
  });

  if (pushHistory && changed && window.location.protocol !== 'file:') {
    const url = new URL(window.location);
    url.searchParams.set('step', n);
    window.history.pushState({ step: n }, '', url);
  }

  setStatus('');
  if (n === 1) {
    refreshUploadState();
  } else if (n === 2) {
    renderPhotoBank();
    if (state.currentImageURL && !state.cropper) initCropper();
    updateCropStepButtons();
  } else {
    refreshAutoQuantity();
    renderQuantityControls();
    renderPrintPreview();
  }
}

function destroyCropper() {
  state.cropReady = false;
  if (state.cropper) state.cropper.destroy();
  state.cropper = null;
}

function initCropper() {
  destroyCropper();
  const cropImage = $('#crop-image');
  const source = state.currentImageURL;
  const saved = state.photos.find(p => p.id === state.currentPhotoId);
  cropImage.src = source;
  if (typeof Cropper !== 'function') {
    setStatus('The crop editor could not load. Reload and try again.', true);
    updateCropStepButtons();
    return;
  }
  const { w, h } = state.standard;
  state.cropper = new Cropper(cropImage, {
    aspectRatio: w / h,
    viewMode: 1,
    dragMode: 'move',
    autoCropArea: 0.85,
    responsive: true,
    guides: true,
    center: true,
    highlight: false,
    background: false,
    cropBoxResizable: true,
    cropBoxMovable: true,
    toggleDragModeOnDblclick: false,
    ...(saved?.cropData ? { data: saved.cropData } : {}),
    ready: () => {
      if (state.currentImageURL !== source || state.step !== 2) return;
      state.cropReady = true;
      updateCropStepButtons();
    },
  });
}

function saveCurrentCrop() {
  if (!state.cropReady || !state.cropper) return false;
  state.currentPhotoRemoved = false;
  const { w, h } = state.standard;
  const croppedCanvas = state.cropper.getCroppedCanvas({
    width: mmToPx(w),
    height: mmToPx(h),
    fillColor: '#fff',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  });
  if (!croppedCanvas?.width || !croppedCanvas?.height) {
    setStatus('This crop is empty. Move the photo into the frame and try again.', true);
    return false;
  }
  const thumb = document.createElement('canvas');
  const scale = Math.min(80 / croppedCanvas.width, 80 / croppedCanvas.height, 1);
  thumb.width = Math.max(1, Math.round(croppedCanvas.width * scale));
  thumb.height = Math.max(1, Math.round(croppedCanvas.height * scale));
  thumb.getContext('2d').drawImage(croppedCanvas, 0, 0, thumb.width, thumb.height);
  const imageData = {
    croppedCanvas,
    cropData: state.cropper.getData(),
    thumbnail: thumb.toDataURL('image/jpeg', 0.8),
  };
  const existing = state.photos.find(p => p.id === state.currentPhotoId);
  if (existing) {
    Object.assign(existing, imageData);
  } else {
    // Unedited auto-fill is a single-person convenience. Never inflate Person 1
    // when a second person joins, or reset someone's explicitly chosen copies.
    state.photos.forEach(photo => {
      if (photo.autoFill) {
        photo.qty = 1;
        photo.autoFill = false;
      }
    });
    const id = state.nextPhotoId++;
    state.currentPhotoId = id;
    state.photos.push({ id, label: `Person ${id}`, qty: 1, autoFill: state.photos.length === 0, ...imageData });
  }
  return true;
}

function addCurrentCrop() {
  const wasSaved = state.photos.some(p => p.id === state.currentPhotoId);
  if (!saveCurrentCrop()) return;
  renderPhotoBank();
  updateCropStepButtons();
  setStatus(wasSaved ? 'Crop updated. Copies stay the same.' : 'Photo added to the print list.');
}

function resetForAnotherPhoto() {
  state.addingFromStep = state.step;
  state.isAddingAnother = true;
  goToStep(1);
  $('#file-input').focus();
}

function updateCropStepButtons() {
  const hasPhotos = state.photos.length > 0;
  const hasCurrent = state.photos.some(p => p.id === state.currentPhotoId);
  const add = $('#btn-add-photo');
  add.textContent = hasCurrent ? 'Update Crop' : 'Add to Print';
  add.disabled = !state.cropReady;
  $('#btn-to-print').disabled = state.currentPhotoRemoved ? !hasPhotos
    : state.currentImageURL && !hasCurrent ? !state.cropReady : !hasPhotos;
  $('#btn-add-another').style.display = hasPhotos ? 'inline-flex' : 'none';
}

// ===== Step 3: Print Layout =====
function goToPrint() {
  if (state.cropReady && !state.currentPhotoRemoved && !saveCurrentCrop()) return;
  if (!state.photos.length) return;
  goToStep(3);
}

function getPaperDimensions() {
  const paper = state.paper;
  if (state.orientation === 'landscape') {
    return { w: Math.max(paper.w, paper.h), h: Math.min(paper.w, paper.h), name: paper.name, id: paper.id };
  }
  return { w: Math.min(paper.w, paper.h), h: Math.max(paper.w, paper.h), name: paper.name, id: paper.id };
}

function mmToPx(mm) {
  return Math.round(mm * DPI / 25.4);
}

function getGrid() {
  const paper = getPaperDimensions();
  const paperPxW = mmToPx(paper.w);
  const paperPxH = mmToPx(paper.h);
  const photoPxW = mmToPx(state.standard.w);
  const photoPxH = mmToPx(state.standard.h);
  const gutterPx = mmToPx(state.borderPreset.gutterMm);
  const cols = Math.floor((paperPxW + gutterPx) / (photoPxW + gutterPx));
  const rows = Math.floor((paperPxH + gutterPx) / (photoPxH + gutterPx));
  return { paper, paperPxW, paperPxH, photoPxW, photoPxH, gutterPx, cols, rows, slots: cols * rows };
}

function refreshAutoQuantity() {
  const photo = state.photos[0];
  if (state.photos.length === 1 && photo.autoFill) {
    photo.qty = Math.max(1, Math.min(MAX_QUANTITY, getGrid().slots));
  }
}

function renderPrintPreview() {
  const { paper, paperPxW, paperPxH, photoPxW, photoPxH, gutterPx, cols, rows, slots } = getGrid();
  const preset = state.borderPreset;
  const quantity = state.photos.reduce((sum, photo) => sum + photo.qty, 0);
  state.pageCount = slots ? Math.ceil(quantity / slots) : 0;
  state.printPage = Math.max(0, Math.min(state.printPage, state.pageCount - 1));
  const start = state.printPage * slots;
  const end = start + slots;
  const photoList = [];
  let cursor = 0;
  for (const p of state.photos) {
    for (let i = Math.max(cursor, start); i < Math.min(cursor + p.qty, end); i++) {
      photoList.push(p);
    }
    cursor += p.qty;
    if (cursor >= end) break;
  }
  const stateOfPage = state.pageCount > 1 ? `Sheet ${state.printPage + 1} of ${state.pageCount}` : 'Print sheet';
  $('#page-controls').hidden = state.pageCount < 2;
  $('#page-number').textContent = stateOfPage;
  $('#btn-prev-page').disabled = state.printPage <= 0;
  $('#btn-next-page').disabled = state.printPage + 1 >= state.pageCount;
  $('#btn-download').disabled = !state.pageCount || state.downloading;
  $('#btn-download').textContent = state.pageCount > 1 ? `Download Sheet ${state.printPage + 1}` : 'Download Print File';
  $('#layout-info').textContent = !slots
    ? 'This photo size does not fit the selected paper. Choose larger paper or a different orientation.'
    : !quantity ? 'No copies selected. Use + next to a photo to add it.'
    : `${photoList.length} of ${slots} slots used · ${paper.name} · ${DPI} DPI`;
  $('#layout-hint').textContent = !state.pageCount ? '' : state.pageCount > 1
    ? `${quantity} copies across ${state.pageCount} sheets. Preview and download each sheet separately. Print at Actual Size (100%).`
    : 'Print at Actual Size (100%), not Fit to Page.';
  const canvas = $('#print-canvas');
  canvas.hidden = !state.pageCount;
  if (!state.pageCount) return;
  canvas.setAttribute('aria-label', `${stateOfPage}: ${photoList.length} photos on ${paper.name}`);
  const totalPhotos = photoList.length;

  // Calculate offsets based on alignment
  let offsetX, offsetY;
  if (preset.align === 'corner') {
    offsetX = 0;
    offsetY = 0;
  } else {
    // Center
    const gridW = cols * photoPxW + (cols - 1) * gutterPx;
    const gridH = rows * photoPxH + (rows - 1) * gutterPx;
    offsetX = Math.round((paperPxW - gridW) / 2);
    offsetY = Math.round((paperPxH - gridH) / 2);
  }

  // Draw on canvas
  canvas.width = paperPxW;
  canvas.height = paperPxH;
  const ctx = canvas.getContext('2d');

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, paperPxW, paperPxH);

  // Draw photos
  let photoIdx = 0;
  for (let r = 0; r < rows && photoIdx < totalPhotos; r++) {
    for (let c = 0; c < cols && photoIdx < totalPhotos; c++) {
      const x = offsetX + c * (photoPxW + gutterPx);
      const y = offsetY + r * (photoPxH + gutterPx);
      ctx.drawImage(photoList[photoIdx].croppedCanvas, x, y, photoPxW, photoPxH);
      photoIdx++;
    }
  }

  // Draw cutting guides
  if (preset.id === 'dotted' || gutterPx > 0) {
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 6]);

    const lineExtend = gutterPx > 0 ? gutterPx / 2 : 0;
    const drawGridW = cols * photoPxW + (cols > 0 ? (cols - 1) * gutterPx : 0);
    const drawGridH = rows * photoPxH + (rows > 0 ? (rows - 1) * gutterPx : 0);

    // Vertical cut lines
    for (let c = 0; c <= cols; c++) {
      const x = offsetX + c * (photoPxW + gutterPx) - lineExtend;
      // Do not stroke dashed line exactly on the physical edge
      if (Math.abs(x) < 2 || Math.abs(x - paperPxW) < 2) continue;

      ctx.beginPath();
      ctx.moveTo(x, offsetY - lineExtend);
      ctx.lineTo(x, offsetY + drawGridH + lineExtend);
      ctx.stroke();
    }

    // Horizontal cut lines
    for (let r = 0; r <= rows; r++) {
      const y = offsetY + r * (photoPxH + gutterPx) - lineExtend;
      // Do not stroke dashed line exactly on the physical edge
      if (Math.abs(y) < 2 || Math.abs(y - paperPxH) < 2) continue;

      ctx.beginPath();
      ctx.moveTo(offsetX - lineExtend, y);
      ctx.lineTo(offsetX + drawGridW + lineExtend, y);
      ctx.stroke();
    }

    ctx.setLineDash([]);
  }

  // Corner crop marks for compact mode
  if (preset.id === 'compact') {
    ctx.strokeStyle = '#bbb';
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    const markLen = Math.round(3 / 25.4 * DPI); // 3mm marks

    const gridW = cols * photoPxW;
    const gridH = rows * photoPxH;

    // Outer edge boundary marks pointing outward from the grid bounds
    for (let r = 0; r <= rows; r++) {
      const y = offsetY + r * photoPxH;
      // Left side tick
      ctx.beginPath(); ctx.moveTo(offsetX - markLen, y); ctx.lineTo(offsetX, y); ctx.stroke();
      // Right side tick
      ctx.beginPath(); ctx.moveTo(offsetX + gridW, y); ctx.lineTo(offsetX + gridW + markLen, y); ctx.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      const x = offsetX + c * photoPxW;
      // Top side tick
      ctx.beginPath(); ctx.moveTo(x, offsetY - markLen); ctx.lineTo(x, offsetY); ctx.stroke();
      // Bottom side tick
      ctx.beginPath(); ctx.moveTo(x, offsetY + gridH); ctx.lineTo(x, offsetY + gridH + markLen); ctx.stroke();
    }

    // Internal intersection crosses
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = offsetX + c * photoPxW;
        const y = offsetY + r * photoPxH;
        ctx.beginPath();
        ctx.moveTo(x - markLen, y);
        ctx.lineTo(x + markLen, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y - markLen);
        ctx.lineTo(x, y + markLen);
        ctx.stroke();
      }
    }
  }

}

// ===== Download =====
function encodeCanvas(canvas, mimeType) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode image')), mimeType, 0.95);
  });
}

async function downloadPrint() {
  if (!state.pageCount || state.downloading) return;
  const format = $('#format-select').value;
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const sheetSuffix = state.pageCount > 1 ? `-sheet-${state.printPage + 1}` : '';
  const filename = `passport-photo-${state.standard.id}-${state.paper.id}-${state.orientation}${sheetSuffix}.${ext}`;
  const btn = $('#btn-download');
  state.downloading = btn.disabled = true;
  let a;
  let url;
  try {
    setStatus('');
    const blob = await encodeCanvas($('#print-canvas'), mimeType);
    const densityBlob = await withPrintDensity(blob, DPI);
    url = URL.createObjectURL(densityBlob);
    a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
  } catch {
    if (state.step === 3) setStatus('Could not create the print file. Try again or switch formats.', true);
  } finally {
    a?.remove();
    // Let browsers begin reading the new object URL before we release it.
    if (url) setTimeout(() => URL.revokeObjectURL(url), 30000);
    state.downloading = false;
    btn.disabled = !state.pageCount;
  }
}

async function withPrintDensity(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG');
    // Replace JFIF density in-place or insert a minimal JFIF segment after SOI.
    const jfif = [0x4a, 0x46, 0x49, 0x46, 0x00];
    const found = bytes.length >= 20 && bytes[2] === 0xff && bytes[3] === 0xe0 &&
      (bytes[4] * 256 + bytes[5]) >= 16 && jfif.every((byte, i) => bytes[i + 6] === byte);
    if (found) {
      bytes[13] = 1; // dots per inch
      const view = new DataView(bytes.buffer);
      view.setUint16(14, dpi);
      view.setUint16(16, dpi);
      return new Blob([bytes], { type: blob.type });
    }
    const density = [dpi >> 8, dpi & 255];
    const segment = new Uint8Array([0xff, 0xe0, 0x00, 0x10, ...jfif, 1, 1, 1, ...density, ...density, 0, 0]);
    return new Blob([bytes.subarray(0, 2), segment, bytes.subarray(2)], { type: blob.type });
  }
  const view = new DataView(bytes.buffer);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452) throw new Error('Not a PNG');
  const phys = 0x70485973;
  const chunk = new Uint8Array(21);
  const densityView = new DataView(chunk.buffer);
  densityView.setUint32(0, 9);
  densityView.setUint32(4, phys);
  densityView.setUint32(8, Math.round(dpi / 0.0254));
  densityView.setUint32(12, Math.round(dpi / 0.0254));
  chunk[16] = 1; // pixels per meter
  let crc = 0xffffffff;
  for (const value of chunk.subarray(4, 17)) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  densityView.setUint32(17, crc ^ 0xffffffff);
  const firstChunkEnd = 8 + 12 + view.getUint32(8);
  const parts = [bytes.subarray(0, firstChunkEnd), chunk];
  for (let at = firstChunkEnd; at + 12 <= bytes.length;) {
    const next = at + view.getUint32(at) + 12;
    if (next > bytes.length) throw new Error('Truncated PNG');
    if (view.getUint32(at + 4) !== phys) parts.push(bytes.subarray(at, next));
    at = next;
  }
  return new Blob(parts, { type: blob.type });
}

// ===== Start =====
init();
