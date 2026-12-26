/* R1: retiro individual de Viajes por asignar.
 * Complemento del modulo Control Salidas; no reemplaza salidas.js.
 * Usa el RPC de archivo y el permiso de eliminacion de la pestaña existente.
 * Ninguna accion de borrado en origen se invoca desde este complemento. */
(function () {
  'use strict';
  const root = document.getElementById('cross-asignar');
  if (!root || root.dataset.ctEliminarIndividualR1 === '1') return;
  root.dataset.ctEliminarIndividualR1 = '1';

  function autorizado() {
    try {
      return typeof archive !== 'undefined' &&
        typeof archive.can === 'function' &&
        typeof archive.archive === 'function' &&
        typeof allowed === 'function' &&
        typeof crossFiltered === 'function' &&
        typeof crossKey === 'function' &&
        allowed('asignar','view') &&
        archive.can('asignar') &&
        crossReady === true && !crossError &&
        document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab === 'asignar';
    } catch (_) { return false; } // Version no compatible o sesión no lista: no mostrar.
  }

  function datosVisibles() {
    try { return crossFiltered('asignar'); }
    catch (_) { return []; }
  }
  function unico(dt) {
    if (!/^\d{10}$/.test(dt)) return null;
    const matches = datosVisibles().filter(r =>
      String(r.transporte) === dt && !r.hora_salidas);
    return matches.length === 1 ? matches[0] : null;
  }

  function limpiar() {
    root.querySelectorAll('[data-ct-eliminar-individual]').forEach(e => e.remove());
  }

  function aplicar() {
    if (!autorizado()) { limpiar(); return; }
    const table = root.querySelector('table');
    if (!table || !table.tHead || !table.tBodies.length) return;
    const header = table.tHead.rows[0];
    // Compatible con la tabla de cruce existente. Nunca vincular por índice ambiguo.
    if (!header || header.cells[0]?.textContent.trim().toLowerCase() !== 'transporte') return;
    if (!header.querySelector('[data-ct-eliminar-individual]')) {
      const th = document.createElement('th');
      th.dataset.ctEliminarIndividual = '1';
      th.textContent = 'Acción';
      header.appendChild(th);
    }
    for (const tbody of table.tBodies) for (const tr of tbody.rows) {
      const dt = (tr.cells[0]?.textContent || '').trim();
      const r = unico(dt);
      const prev = tr.querySelector('[data-ct-eliminar-individual]');
      if (!r) { if (prev) prev.remove(); continue; }
      if (prev && prev.dataset.dt === dt) continue;
      if (prev) prev.remove();

      const td = document.createElement('td');
      td.dataset.ctEliminarIndividual = '1';
      td.dataset.dt = dt;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'danger ctArchiveButton';
      b.textContent = 'Eliminar';
      b.title = 'Retirar únicamente el DT ' + dt + ' de Viajes por asignar';
      b.setAttribute('aria-label','Eliminar DT ' + dt);
      b.onclick = async () => {
        // Revalida al hacer clic. El RPC vuelve a validar el permiso y la fila.
        if (!autorizado()) return;
        const current = unico(dt);
        if (!current) return;
        b.disabled = true;
        try {
          // false: retiro de la vista; NO acciona delete_source.
          await archive.archive('asignar',[crossKey(current)],false);
        } finally {
          b.disabled = false;
          aplicar();
        }
      };
      td.appendChild(b);
      tr.appendChild(td);
    }
  }

  // La tabla principal se reconstruye al actualizar, filtrar o cambiar de pestaña.
  // Se añade una sola columna y no se toca el exportador Excel ni la tabla de otras vistas.
  const obs = new MutationObserver(aplicar);
  obs.observe(root,{childList:true,subtree:true});
  aplicar();
})();
