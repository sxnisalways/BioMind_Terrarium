/**
 * BioMind Terrarium — Google Sheets Apps Script 2-Way Sync Template
 * -----------------------------------------------------------------
 * Tabs expected in your Google Sheet:
 *   1. Knowledge_Seeds
 *      Header Row 1: id | label | category | weight | color | traits
 *      - id:       alphanumeric topic key (e.g. "solar_mesh")
 *      - label:    display name (e.g. "Solar Mesh")
 *      - category: environment | structure | cognition | adaptation (or short label)
 *      - weight:   number from 0.1 to 1.0
 *      - color:    optional hex color (e.g. "#78d5c2")
 *      - traits:   optional comma-separated traits (e.g. "glow,sensor")
 *
 *   2. Terrarium_Log
 *      Header Row 1: timestamp | generation | activeBots | structuresCount | discoveredRecipes | discoveredSeedsCount | customSeedsCount | bestFitness | waterLevel
 *
 * Setup Instructions:
 *   1. Open your Google Sheet -> Extensions -> Apps Script.
 *   2. Paste this script and save.
 *   3. Click Deploy -> New deployment -> Select type: Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   4. Copy the Web App URL into BioMind Terrarium -> Knowledge Almanac -> Import & Sync.
 *      (NEVER commit your personal Web App URL into Git!)
 *
 * CORS Notes (iOS Safari / PWA safe):
 *   - GET ?action=pullSeeds returns biomind_seed_pack_v1 JSON with no custom headers.
 *   - POST receives Content-Type: text/plain;charset=utf-8 JSON string to avoid OPTIONS preflight.
 */

var SEEDS_SHEET_NAME = 'Knowledge_Seeds';
var LOG_SHEET_NAME = 'Terrarium_Log';
var MAX_SEEDS = 50;

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
  }
  return sheet;
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'pullSeeds';

  if (action !== 'pullSeeds') {
    return jsonResponse({
      ok: false,
      error: 'Unsupported action. Use ?action=pullSeeds',
    });
  }

  var sheet = getOrCreateSheet(SEEDS_SHEET_NAME, [
    'id',
    'label',
    'category',
    'weight',
    'color',
    'traits',
  ]);

  var rows = sheet.getDataRange().getValues();
  var seeds = [];

  for (var i = 1; i < rows.length && seeds.length < MAX_SEEDS; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var label = String(r[1] || '').trim();
    var category = String(r[2] || '').trim() || 'cognition';
    var rawWeight = Number(r[3]);
    var weight = isFinite(rawWeight) ? Math.max(0.1, Math.min(1.0, rawWeight)) : 0.5;
    var color = String(r[4] || '').trim();
    var rawTraits = String(r[5] || '').trim();

    if (!id || !label) continue;

    var item = {
      id: id,
      label: label,
      category: category,
      weight: Number(weight.toFixed(4)),
    };
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) {
      item.color = color;
    }
    if (rawTraits) {
      item.traits = rawTraits
        .split(',')
        .map(function (t) { return t.trim(); })
        .filter(function (t) { return t.length > 0; })
        .slice(0, 12);
    }
    seeds.push(item);
  }

  return jsonResponse({
    schema: 'biomind_seed_pack_v1',
    schemaVersion: '1.0',
    source: 'sheets_sync',
    generatedAt: new Date().toISOString(),
    seeds: seeds,
  });
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(rawBody);

    var sheet = getOrCreateSheet(LOG_SHEET_NAME, [
      'timestamp',
      'generation',
      'activeBots',
      'structuresCount',
      'discoveredRecipes',
      'discoveredSeedsCount',
      'customSeedsCount',
      'bestFitness',
      'waterLevel',
    ]);

    var recipes = Array.isArray(data.discoveredRecipes)
      ? data.discoveredRecipes.map(function (x) { return String(x); }).join(', ')
      : '';

    sheet.appendRow([
      String(data.timestamp || new Date().toISOString()),
      Number(data.generation || 0),
      Number(data.activeBots || 0),
      Number(data.structuresCount || 0),
      recipes,
      Number(data.discoveredSeedsCount || 0),
      Number(data.customSeedsCount || 0),
      Number(data.bestFitness || 0),
      Number(data.waterLevel || 0),
    ]);

    return jsonResponse({
      ok: true,
      appendedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: String(err),
    });
  }
}
