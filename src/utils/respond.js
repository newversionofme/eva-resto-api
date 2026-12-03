/**
 * Pembentuk response sukses yang seragam sesuai kontrak API:
 *   { success: true, data: ..., meta: { ...opsional } }
 */

/**
 * @param {import('express').Response} res
 * @param {object} input
 * @param {number} [input.status=200]
 * @param {unknown} input.data
 * @param {object} [input.meta]
 */
export function sendSuccess(res, { status = 200, data = null, meta = undefined } = {}) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}

/**
 * Helper controller: sukses 200.
 */
export function ok(res, data, meta) {
  return sendSuccess(res, { status: 200, data, meta });
}

/** Helper controller: dibuat 201. */
export function created(res, data, meta) {
  return sendSuccess(res, { status: 201, data, meta });
}

/** Helper controller: tidak ada isi (204). */
export function noContent(res) {
  return res.status(204).send();
}

export default { sendSuccess, ok, created, noContent };
