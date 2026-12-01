/**
 * Maqui – disparador desde el Sheet "Maqui – Estado de piezas".
 *
 * Cuando alguien pone una pieza en "Maquetar":
 *   1. valida que el cambio sea permitido (Pendiente / Error / Escalado -> Maquetar),
 *   2. pasa la pieza a "En cola",
 *   3. dispara la rutina de Claude por su API trigger,
 *   4. guarda el ID de la sesión en "ID de ejecución" y deja una línea en Registro.
 * Si algo falla, la pieza pasa a "Error" con la nota.
 *
 * INSTALACIÓN (una vez):
 *   a) Extensiones > Apps Script: pega este archivo.
 *   b) Configuración del proyecto > Propiedades del script, crea:
 *        ROUTINE_ID    = trig_...            (ID de la rutina)
 *        ROUTINE_TOKEN = sk-ant-oat01-...    (token del API trigger; se genera en claude.ai/code/routines)
 *      El token NUNCA va en el Sheet, en el código ni en el chat.
 *   c) Ejecuta una vez la función crearDisparador() y acepta los permisos.
 *      (Un disparador instalable es necesario: onEdit simple no puede llamar a servicios externos.)
 *
 * Nota: la API de rutinas es una research preview y no tiene clave de idempotencia:
 * cada llamada crea una sesión nueva. Por eso el script usa un bloqueo y solo dispara
 * cuando la celda realmente acaba de pasar a "Maquetar".
 */

var CFG = {
  HOJA: 'Piezas',
  REGISTRO: 'Registro',
  COL_ID: 1,        // A
  COL_ESTADO: 8,    // H
  COL_EJEC: 10,     // J
  COL_ACTUALIZADO: 14, // N
  COL_NOTA: 15,     // O
  ORIGENES_VALIDOS: ['Pendiente', 'Error', 'Escalado'],
  URL_BASE: 'https://api.anthropic.com/v1/claude_code/routines/',
  VERSION_API: '2023-06-01',
  BETA: 'experimental-cc-routine-2026-04-01',
  TZ: 'America/Bogota'
};

function crearDisparador() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'alEditar') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('alEditar')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onEdit()
    .create();
}

function alEditar(e) {
  if (!e || !e.range) return;
  var r = e.range, hoja = r.getSheet();
  if (hoja.getName() !== CFG.HOJA) return;
  if (r.getNumRows() !== 1 || r.getNumColumns() !== 1) return;   // ediciones múltiples (pegados) no disparan
  if (r.getColumn() !== CFG.COL_ESTADO || r.getRow() < 2) return;
  if (String(e.value) !== 'Maquetar') return;

  var fila = r.getRow();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { return; }
  try {
    var id = String(hoja.getRange(fila, CFG.COL_ID).getValue()).trim();
    var origen = e.oldValue || '';

    if (!/^EM-\d{4}$/.test(id)) {
      return marcarError_(hoja, fila, id, 'ID de pieza inválido: ' + id);
    }
    if (CFG.ORIGENES_VALIDOS.indexOf(origen) === -1) {
      // transición no permitida según la pestaña Estados: se revierte
      r.setValue(origen || 'Pendiente');
      return registrar_(id, '', 'Rechazado', 'Cambio a Maquetar desde "' + origen + '" no permitido');
    }
    if (String(hoja.getRange(fila, CFG.COL_ESTADO).getValue()) !== 'Maquetar') return; // ya cambió

    hoja.getRange(fila, CFG.COL_ESTADO).setValue('En cola');
    hoja.getRange(fila, CFG.COL_NOTA).setValue('');
    sello_(hoja, fila);

    var res = dispararRutina_(id);
    if (!res.ok) {
      return marcarError_(hoja, fila, id, 'No se pudo avisar a la rutina: ' + res.detalle);
    }
    hoja.getRange(fila, CFG.COL_EJEC).setValue(res.sesion);
    registrar_(id, res.sesion, 'En cola', 'Rutina disparada. Sesión: ' + res.url);
  } catch (err) {
    var idx = String(hoja.getRange(fila, CFG.COL_ID).getValue());
    marcarError_(hoja, fila, idx, 'Excepción del script: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function dispararRutina_(idPieza) {
  var props = PropertiesService.getScriptProperties();
  var rutina = props.getProperty('ROUTINE_ID');
  var token = props.getProperty('ROUTINE_TOKEN');
  if (!rutina || !token) return { ok: false, detalle: 'Faltan ROUTINE_ID o ROUTINE_TOKEN en las propiedades del script' };

  var resp = UrlFetchApp.fetch(CFG.URL_BASE + rutina + '/fire', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      'Authorization': 'Bearer ' + token,
      'anthropic-version': CFG.VERSION_API,
      'anthropic-beta': CFG.BETA
    },
    payload: JSON.stringify({ text: JSON.stringify({ id_pieza: idPieza }) })
  });
  var code = resp.getResponseCode(), body = resp.getContentText();
  if (code !== 200) {
    // el cuerpo de error no contiene el token; se recorta por si acaso
    return { ok: false, detalle: 'HTTP ' + code + ' ' + body.substring(0, 200) };
  }
  var j = JSON.parse(body);
  return { ok: true, sesion: j.claude_code_session_id, url: j.claude_code_session_url };
}

function marcarError_(hoja, fila, id, motivo) {
  hoja.getRange(fila, CFG.COL_ESTADO).setValue('Error');
  hoja.getRange(fila, CFG.COL_NOTA).setValue(motivo);
  sello_(hoja, fila);
  registrar_(id, '', 'Error', motivo);
}

function sello_(hoja, fila) {
  hoja.getRange(fila, CFG.COL_ACTUALIZADO).setValue(Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd HH:mm:ss'));
}

function registrar_(id, ejec, evento, detalle) {
  var reg = SpreadsheetApp.getActive().getSheetByName(CFG.REGISTRO);
  reg.appendRow([Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd HH:mm:ss'), id, ejec, evento, detalle]);
}
