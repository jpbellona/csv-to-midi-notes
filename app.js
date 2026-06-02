/* ======================================================
   CSV to MIDI Notes Generator — app.js
   All processing in-browser. No server.
   ====================================================== */

(function () {
  'use strict';

  // === DOM REFS ===
  const uploadZone     = document.getElementById('upload-zone');
  const fileInput      = document.getElementById('file-input');
  const fileInfo       = document.getElementById('file-info');
  const fileName       = document.getElementById('file-name');
  const fileRows       = document.getElementById('file-rows');
  const clearFileBtn   = document.getElementById('clear-file');
  const uploadError    = document.getElementById('upload-error');

  const mappingSection = document.getElementById('mapping-section');
  const pitchCol       = document.getElementById('pitch-col');
  const velocityCol    = document.getElementById('velocity-col');
  const dataPreview    = document.getElementById('data-preview');
  const previewTable   = document.getElementById('preview-table');

  const musicSection   = document.getElementById('music-section');
  const keySelect      = document.getElementById('key-select');
  const scaleSelect    = document.getElementById('scale-select');
  const rangeLow       = document.getElementById('range-low');
  const rangeHigh      = document.getElementById('range-high');
  const rangeLowLabel  = document.getElementById('range-low-label');
  const rangeHighLabel = document.getElementById('range-high-label');
  const divisionSelect = document.getElementById('division-select');
  const tempoInput     = document.getElementById('tempo-input');
  const durationPreview = document.getElementById('duration-preview');
  const scalePreview   = document.getElementById('scale-preview');

  const generateSection = document.getElementById('generate-section');
  const generateInfo   = document.getElementById('generate-info');
  const generateBtn    = document.getElementById('generate-btn');
  const generateError  = document.getElementById('generate-error');
  const generateSuccess = document.getElementById('generate-success');

  // === STATE ===
  let csvData = null;      // { headers: [], rows: [[]], numericCols: [] }
  let inputFileName = '';

  // === CONSTANTS ===
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
  const PREVIEW_ROWS = 8;

  // Scale intervals (semitones from root)
  const SCALES = {
    'major':            [0, 2, 4, 5, 7, 9, 11],
    'minor':            [0, 2, 3, 5, 7, 8, 10],
    'pentatonic':       [0, 2, 4, 7, 9],
    'minor-pentatonic': [0, 3, 5, 7, 10],
    'chromatic':        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    'dorian':           [0, 2, 3, 5, 7, 9, 10],
    'mixolydian':       [0, 2, 4, 5, 7, 9, 10],
    'phrygian':         [0, 1, 3, 5, 7, 8, 10],      // 1 b2 b3 4 5 b6 b7
    'lydian':           [0, 2, 4, 6, 7, 9, 11],      // 1 2 3 #4 5 6 7
    'locrian':          [0, 1, 3, 5, 6, 8, 10],      // 1 b2 b3 4 b5 b6 b7
    'hirajoshi':        [0, 2, 3, 7, 8],             // 1 2 b3 5 b6, semitones 2-1-4-1-4
    'blues-minor':      [0, 3, 5, 6, 7, 10],         // 1 b3 4 b5 5 b7
    'blues-major':      [0, 2, 3, 4, 7, 9],          // 1 2 b3 3 5 6
    'harmonic-minor':   [0, 2, 3, 5, 7, 8, 11],      // 1 2 b3 4 5 b6 7, 2-1-2-2-1-3-1
    'melodic-minor':    [0, 2, 3, 5, 7, 9, 11],      // 1 2 b3 4 5 6 7, 2-1-2-2-2-2-1
    'whole-tone':       [0, 2, 4, 6, 8, 10],
    'octatonic-half-whole': [0, 1, 3, 4, 6, 7, 9, 10], // 1 b2 b3 3 #4 5 6 b7
    'octatonic-whole-half': [0, 2, 3, 5, 6, 8, 9, 11], // 1 2 b3 4 b5 b6 6 7
    'neapolitan-minor': [0, 1, 3, 5, 7, 8, 11],      // 1 b2 b3 4 5 b6 7
    'hungarian-minor':  [0, 2, 3, 6, 7, 8, 11],      // 1 2 b3 #4 5 b6 7, 2-1-3-1-1-3-1

  };

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const KEY_OFFSETS = {
    'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5,
    'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11,
  };

  // Division string values for midi-writer-js duration param
  const DIVISION_MAP = {
    '4':  '4',   // quarter
    '8':  '8',   // eighth
    '16': '16',  // sixteenth
  };

  const DIVISION_LABELS = {
    '4':  'quarter',
    '8':  'eighth',
    '16': 'sixteenth',
  };

  // === UTILS ===

  function midiToNoteName(midi) {
    if (midi < 0 || midi > 127) return '?';
    const note = NOTE_NAMES[midi % 12];
    const octave = Math.floor(midi / 12) - 1;
    return note + octave;
  }

  function isNumeric(val) {
    if (val === null || val === undefined || val === '') return false;
    return !isNaN(Number(val));
  }

  function showError(el, msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideError(el) {
    el.textContent = '';
    el.classList.add('hidden');
  }

  function enableSection(el) { el.classList.remove('disabled'); }
  function disableSection(el) { el.classList.add('disabled'); }

  /**
   * Build array of MIDI note numbers in the given key/scale within [low, high].
   */
  function buildScaleNotes(key, scale, low, high) {
    const intervals = SCALES[scale];
    const root = KEY_OFFSETS[key];
    const notes = [];
    for (let midi = low; midi <= high; midi++) {
      const pc = ((midi % 12) - root + 12) % 12;
      if (intervals.includes(pc)) {
        notes.push(midi);
      }
    }
    return notes;
  }

  /**
   * Given a normalized value [0..1], map to the closest note in allowedNotes.
   */
  function mapToScale(normValue, allowedNotes) {
    if (allowedNotes.length === 0) return 60;
    if (allowedNotes.length === 1) return allowedNotes[0];
    const idx = Math.round(normValue * (allowedNotes.length - 1));
    return allowedNotes[Math.max(0, Math.min(idx, allowedNotes.length - 1))];
  }

  /**
   * Compute estimated duration in seconds for the given rows + division + tempo.
   */
  function computeDuration(rowCount, division, bpm) {
    // division '4' = 1 beat, '8' = 0.5 beats, '16' = 0.25 beats
    const beatsPerNote = { '4': 1, '8': 0.5, '16': 0.25 };
    const totalBeats = rowCount * beatsPerNote[division];
    const secondsPerBeat = 60 / bpm;
    return totalBeats * secondsPerBeat;
  }

  function formatDuration(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    if (m === 0) return s + 's';
    return m + 'm ' + s + 's';
  }


  // === FILE HANDLING ===

  function handleFile(file) {
    hideError(uploadError);
    hideError(generateError);
    generateSuccess.classList.add('hidden');

    // Validate type
    if (!file.name.toLowerCase().endsWith('.csv')) {
      showError(uploadError, 'Unsupported file type. Please upload a .csv file.');
      return;
    }

    // Validate size
    if (file.size > MAX_FILE_SIZE) {
      showError(uploadError, 'File exceeds 10 MB limit. Please use a smaller CSV.');
      return;
    }

    inputFileName = file.name;

    Papa.parse(file, {
      header: false,
      skipEmptyLines: true,
      complete: function (results) {
        if (results.errors.length > 0 && results.data.length === 0) {
          showError(uploadError, 'Could not parse the CSV file. Check formatting.');
          return;
        }

        const allRows = results.data;
        if (allRows.length < 2) {
          showError(uploadError, 'CSV must have at least a header row and one data row.');
          return;
        }

        const headers = allRows[0].map(h => h.trim());
        const dataRows = allRows.slice(1);

        // Detect numeric columns (check first 50 data rows)
        const sampleSize = Math.min(dataRows.length, 50);
        const numericCols = [];
        for (let c = 0; c < headers.length; c++) {
          let numCount = 0;
          for (let r = 0; r < sampleSize; r++) {
            if (isNumeric(dataRows[r][c])) numCount++;
          }
          // At least 50% numeric
          if (numCount > sampleSize * 0.5) {
            numericCols.push(headers[c]);
          }
        }

        if (numericCols.length === 0) {
          showError(uploadError, 'No numeric columns found; cannot map pitch.');
          return;
        }

        csvData = { headers, rows: dataRows, numericCols };

        // Update UI
        uploadZone.classList.add('hidden');
        fileInfo.classList.remove('hidden');
        fileName.textContent = file.name;
        fileRows.textContent = dataRows.length + ' rows';

        populateColumnDropdowns();
        enableSection(mappingSection);
        enableSection(musicSection);
        updateDurationPreview();
        updateScalePreview();
        updateGenerateState();
      },
      error: function () {
        showError(uploadError, 'Error reading file. Please try again.');
      },
    });
  }

  function clearFile() {
    csvData = null;
    inputFileName = '';
    fileInput.value = '';
    uploadZone.classList.remove('hidden');
    fileInfo.classList.add('hidden');
    dataPreview.classList.add('hidden');
    hideError(uploadError);
    hideError(generateError);
    generateSuccess.classList.add('hidden');

    disableSection(mappingSection);
    disableSection(musicSection);
    disableSection(generateSection);

    pitchCol.innerHTML = '<option value="">Select column...</option>';
    velocityCol.innerHTML = '<option value="">None (default: 80)</option>';
    pitchCol.disabled = true;
    velocityCol.disabled = true;
  }


  // === COLUMN MAPPING ===

  function populateColumnDropdowns() {
    const numCols = csvData.numericCols;

    pitchCol.innerHTML = '<option value="">Select column...</option>';
    velocityCol.innerHTML = '<option value="">None (default: 80)</option>';

    numCols.forEach(col => {
      pitchCol.innerHTML += '<option value="' + col + '">' + col + '</option>';
      velocityCol.innerHTML += '<option value="' + col + '">' + col + '</option>';
    });

    pitchCol.disabled = false;
    velocityCol.disabled = false;

    // Auto-select if only one numeric column
    if (numCols.length === 1) {
      pitchCol.value = numCols[0];
      onPitchColumnChange();
    }
  }

  function onPitchColumnChange() {
    updatePreviewTable();
    updateGenerateState();
  }

  function updatePreviewTable() {
    if (!csvData || !pitchCol.value) {
      dataPreview.classList.add('hidden');
      return;
    }

    dataPreview.classList.remove('hidden');

    const pCol = pitchCol.value;
    const vCol = velocityCol.value;
    const headers = csvData.headers;
    const pIdx = headers.indexOf(pCol);
    const vIdx = vCol ? headers.indexOf(vCol) : -1;

    // Build table with only first N rows
    let html = '<thead><tr>';
    headers.forEach((h, i) => {
      let cls = '';
      if (i === pIdx) cls = ' class="col-pitch"';
      else if (i === vIdx) cls = ' class="col-velocity"';
      html += '<th' + cls + '>' + escapeHTML(h) + '</th>';
    });
    html += '</tr></thead><tbody>';

    const rows = csvData.rows.slice(0, PREVIEW_ROWS);
    rows.forEach(row => {
      html += '<tr>';
      headers.forEach((_, i) => {
        let cls = '';
        if (i === pIdx) cls = ' class="col-pitch"';
        else if (i === vIdx) cls = ' class="col-velocity"';
        const val = row[i] !== undefined ? row[i] : '';
        html += '<td' + cls + '>' + escapeHTML(val) + '</td>';
      });
      html += '</tr>';
    });

    if (csvData.rows.length > PREVIEW_ROWS) {
      html += '<tr><td colspan="' + headers.length + '" style="text-align:center; color:var(--color-text-faint);">... ' + (csvData.rows.length - PREVIEW_ROWS) + ' more rows</td></tr>';
    }

    html += '</tbody>';
    previewTable.innerHTML = html;
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }


  // === MUSICAL SETTINGS ===

  function updateNoteLabelFromInput(input, label) {
    const val = parseInt(input.value, 10);
    if (!isNaN(val) && val >= 0 && val <= 127) {
      label.textContent = midiToNoteName(val);
    } else {
      label.textContent = '?';
    }
  }

  function updateDurationPreview() {
    if (!csvData) {
      durationPreview.innerHTML = '';
      return;
    }

    const rowCount = csvData.rows.length;
    const division = divisionSelect.value;
    const bpm = parseInt(tempoInput.value, 10) || 120;
    const duration = computeDuration(rowCount, division, bpm);

    durationPreview.innerHTML =
      '<strong>' + rowCount + '</strong> notes at <strong>' +
      DIVISION_LABELS[division] + '</strong> note divisions, <strong>' +
      bpm + ' BPM</strong> = approximately <strong>' +
      formatDuration(duration) + '</strong>';
  }

  function updateScalePreview() {
    const key = keySelect.value;
    const scale = scaleSelect.value;
    const low = parseInt(rangeLow.value, 10) || 48;
    const high = parseInt(rangeHigh.value, 10) || 84;

    const notes = buildScaleNotes(key, scale, low, high);

    if (notes.length === 0) {
      scalePreview.innerHTML = '<strong>Warning:</strong> No notes in range. Widen the range or change the key/scale.';
      return;
    }

    let html = '<strong>' + notes.length + '</strong> available notes in ' +
      '<strong>' + key + ' ' + scaleSelect.options[scaleSelect.selectedIndex].text + '</strong> ' +
      '(MIDI ' + low + '–' + high + ')';

    html += '<div class="scale-notes">';
    // Show first 24 notes max
    const showNotes = notes.slice(0, 24);
    showNotes.forEach(n => {
      html += '<span class="scale-note">' + midiToNoteName(n) + '</span>';
    });
    if (notes.length > 24) {
      html += '<span class="scale-note">...</span>';
    }
    html += '</div>';

    scalePreview.innerHTML = html;
  }


  // === GENERATE STATE ===

  function updateGenerateState() {
    hideError(generateError);
    generateSuccess.classList.add('hidden');

    if (!csvData || !pitchCol.value) {
      disableSection(generateSection);
      generateBtn.disabled = true;
      return;
    }

    enableSection(generateSection);

    const key = keySelect.value;
    const scale = scaleSelect.value;
    const low = parseInt(rangeLow.value, 10) || 48;
    const high = parseInt(rangeHigh.value, 10) || 84;
    const notes = buildScaleNotes(key, scale, low, high);

    if (notes.length === 0) {
      generateBtn.disabled = true;
      showError(generateError, 'No notes in selected range/key. Adjust musical settings.');
      return;
    }

    if (low >= high) {
      generateBtn.disabled = true;
      showError(generateError, 'Note range low must be less than high.');
      return;
    }

    generateBtn.disabled = false;

    const vColName = velocityCol.value || 'fixed at 80';
    generateInfo.innerHTML =
      'Pitch: <strong>' + escapeHTML(pitchCol.value) + '</strong> mapped to ' +
      '<strong>' + notes.length + '</strong> notes in <strong>' + key + ' ' +
      scaleSelect.options[scaleSelect.selectedIndex].text + '</strong><br>' +
      'Velocity: <strong>' + escapeHTML(vColName) + '</strong><br>' +
      'Output: <strong>' + csvData.rows.length + '</strong> MIDI note events';
  }


  // === MIDI GENERATION ===

  function generateMIDI() {
    hideError(generateError);
    generateSuccess.classList.add('hidden');

    const pColName = pitchCol.value;
    const vColName = velocityCol.value;
    const key = keySelect.value;
    const scale = scaleSelect.value;
    const scaleName = scaleSelect.options[scaleSelect.selectedIndex].text;
    const low = parseInt(rangeLow.value, 10) || 48;
    const high = parseInt(rangeHigh.value, 10) || 84;
    const division = divisionSelect.value;
    const bpm = parseInt(tempoInput.value, 10) || 120;

    const headers = csvData.headers;
    const rows = csvData.rows;
    const pIdx = headers.indexOf(pColName);
    const vIdx = vColName ? headers.indexOf(vColName) : -1;

    // Build allowed note array
    const allowedNotes = buildScaleNotes(key, scale, low, high);
    if (allowedNotes.length === 0) {
      showError(generateError, 'No notes available in selected range/key.');
      return;
    }

    // Collect pitch values
    const pitchValues = rows.map(r => {
      const val = r[pIdx];
      return isNumeric(val) ? Number(val) : null;
    });

    // Collect velocity values
    let velocityValues = null;
    if (vIdx >= 0) {
      velocityValues = rows.map(r => {
        const val = r[vIdx];
        return isNumeric(val) ? Number(val) : null;
      });
    }

    // Find min/max for pitch normalization (ignoring nulls)
    const validPitch = pitchValues.filter(v => v !== null);
    if (validPitch.length === 0) {
      showError(generateError, 'Pitch column contains no valid numeric values.');
      return;
    }

    const pMin = Math.min(...validPitch);
    const pMax = Math.max(...validPitch);
    const pRange = pMax - pMin;

    // Find min/max for velocity normalization
    let velMin = 0, velMax = 0, velRange = 0;
    if (velocityValues) {
      const validVel = velocityValues.filter(v => v !== null);
      if (validVel.length > 0) {
        velMin = Math.min(...validVel);
        velMax = Math.max(...validVel);
        velRange = velMax - velMin;
      }
    }

    // Build MIDI using midi-writer-js
    const track = new MidiWriter.Track();
    track.setTempo(bpm);
    track.addTrackName(pColName + ' - ' + key + ' ' + scaleName);

    const durationStr = DIVISION_MAP[division];

    for (let i = 0; i < rows.length; i++) {
      const pVal = pitchValues[i];

      if (pVal === null) {
        // Non-numeric cell: generate note at velocity 0 to preserve timing
        const silentNote = new MidiWriter.NoteEvent({
          pitch: [allowedNotes[0]],
          duration: durationStr,
          velocity: 0,
          channel: 1,
        });
        track.addEvent(silentNote);
        continue;
      }

      // Normalize pitch [0..1]
      const normPitch = pRange === 0 ? 0.5 : (pVal - pMin) / pRange;
      const midiNote = mapToScale(normPitch, allowedNotes);

      // Compute velocity (1-100 for midi-writer-js)
      let velocity = 63; // default 80 on 0-127 scale ≈ 63 on 1-100 scale
      if (velocityValues) {
        const vVal = velocityValues[i];
        if (vVal !== null && velRange > 0) {
          // Map to 40-120 on 0-127 scale → ~31-94 on 1-100 scale
          const normVel = (vVal - velMin) / velRange;
          velocity = Math.round(31 + normVel * 63);
        } else if (vVal !== null) {
          velocity = 63;
        } else {
          velocity = 0; // Non-numeric velocity → silent
        }
      }

      // Convert midiNote number to note name string for midi-writer-js
      const noteName = midiToNoteName(midiNote);

      const noteEvent = new MidiWriter.NoteEvent({
        pitch: [noteName],
        duration: durationStr,
        velocity: velocity,
        channel: 1,
      });
      track.addEvent(noteEvent);
    }

    // Build file
    const writer = new MidiWriter.Writer([track]);

    // Build filename: columnName-key-scale-division.mid
    const safeColName = pColName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeDivision = DIVISION_LABELS[division];

    // Determine scale name for filename
    let scaleFilename = scale;
    if (scale === 'minor-pentatonic') scaleFilename = 'minor-pentatonic';
    else if (scale === 'pentatonic') scaleFilename = 'pentatonic';

    const outName = safeColName + '-' + key + '-' + scaleFilename + '-' + safeDivision + '.mid';

    // Trigger download
    const dataUri = writer.dataUri();
    const link = document.createElement('a');
    link.href = dataUri;
    link.download = outName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    generateSuccess.classList.remove('hidden');
    generateSuccess.textContent = 'Downloaded: ' + outName;
  }


  // === EVENT LISTENERS ===

  // Upload zone click
  uploadZone.addEventListener('click', () => fileInput.click());

  // File input change
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) handleFile(e.target.files[0]);
  });

  // Drag and drop
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
  });

  uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
  });

  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
  });

  // Clear file
  clearFileBtn.addEventListener('click', clearFile);

  // Column selectors
  pitchCol.addEventListener('change', onPitchColumnChange);
  velocityCol.addEventListener('change', () => {
    updatePreviewTable();
    updateGenerateState();
  });

  // Musical settings
  keySelect.addEventListener('change', () => { updateScalePreview(); updateGenerateState(); });
  scaleSelect.addEventListener('change', () => { updateScalePreview(); updateGenerateState(); });

  rangeLow.addEventListener('input', () => {
    updateNoteLabelFromInput(rangeLow, rangeLowLabel);
    updateScalePreview();
    updateGenerateState();
  });

  rangeHigh.addEventListener('input', () => {
    updateNoteLabelFromInput(rangeHigh, rangeHighLabel);
    updateScalePreview();
    updateGenerateState();
  });

  divisionSelect.addEventListener('change', () => {
    updateDurationPreview();
    updateGenerateState();
  });

  tempoInput.addEventListener('input', () => {
    updateDurationPreview();
    updateGenerateState();
  });

  // Generate button
  generateBtn.addEventListener('click', generateMIDI);

  // Init
  updateNoteLabelFromInput(rangeLow, rangeLowLabel);
  updateNoteLabelFromInput(rangeHigh, rangeHighLabel);
  updateScalePreview();

})();
